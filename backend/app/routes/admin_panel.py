from fastapi import APIRouter, HTTPException
from sqlalchemy import text, inspect
from app.core.connection_manager import manager
from app.services import postgres_service
from pydantic import BaseModel
from typing import Any, List, Dict, Optional
from app.schemas import CreateTableRequest, AddRowRequest, DeleteRowRequest
import re

router = APIRouter(prefix="/admin", tags=["Admin Panel"])


class AdminCellUpdateRequest(BaseModel):
    """Request body for updating a single cell in a table row."""
    primary_key_column: str
    primary_key_value: Any
    column_name: str
    new_value: Any


def is_safe_identifier(name: str) -> bool:
    """Checks if a string is a valid SQL/Python identifier to prevent SQL injection."""
    return name.isidentifier() and not name.startswith('_')


ALLOWED_DATA_TYPES = {
    "SERIAL", "INTEGER", "BIGINT", "SMALLINT", 
    "FLOAT", "REAL", "DOUBLE PRECISION", "NUMERIC",
    "VARCHAR", "TEXT", "BOOLEAN", "DATE", "TIMESTAMP", "TIMESTAMPTZ"
}


def is_safe_data_type(dt: str) -> bool:
    """Validates that the provided PostgreSQL data type is simple and safe."""
    clean = dt.upper().strip()
    if clean in ALLOWED_DATA_TYPES:
        return True
    match = re.match(r"^VARCHAR\(\s*\d+\s*\)$", clean)
    if match:
        return True
    return False


@router.post("/table")
def create_table(req: CreateTableRequest):
    """Dynamically creates a new table in the connected PostgreSQL database."""
    if not manager.is_connected():
        raise HTTPException(
            status_code=400,
            detail="No target PostgreSQL database connected."
        )

    table_name = req.table_name.strip()
    if not is_safe_identifier(table_name):
        raise HTTPException(
            status_code=400,
            detail="Invalid table name. Only alphanumeric characters and underscores are allowed."
        )

    # Check if table already exists
    tables = postgres_service.fetch_tables()
    if table_name in tables:
        raise HTTPException(
            status_code=400,
            detail=f"Table '{table_name}' already exists in public schema."
        )

    if not req.columns:
        raise HTTPException(
            status_code=400,
            detail="A table must have at least one column."
        )

    col_defs = []
    for col in req.columns:
        col_name = col.column_name.strip()
        if not is_safe_identifier(col_name):
            raise HTTPException(
                status_code=400,
                detail=f"Invalid column name: '{col_name}'. Only alphanumeric characters and underscores are allowed."
            )
        if not is_safe_data_type(col.data_type):
            raise HTTPException(
                status_code=400,
                detail=f"Unsupported or unsafe data type: '{col.data_type}'."
            )
        
        line = f'"{col_name}" {col.data_type.upper()}'
        if col.is_primary_key:
            line += " PRIMARY KEY"
        if not col.is_nullable:
            line += " NOT NULL"
        col_defs.append(line)

    sql = f'CREATE TABLE "{table_name}" (\n    ' + ",\n    ".join(col_defs) + "\n)"
    
    engine = manager.get_engine()
    try:
        with engine.connect() as conn:
            conn.execute(text(sql))
            conn.commit()
        return {"success": True, "message": f"Table '{table_name}' created successfully."}
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to create table: {str(e)}"
        )


@router.delete("/table/{table_name}")
def delete_table(table_name: str):
    """Drops the specified table from the database public schema."""
    if not manager.is_connected():
        raise HTTPException(
            status_code=400,
            detail="No target PostgreSQL database connected."
        )

    if not is_safe_identifier(table_name):
        raise HTTPException(
            status_code=400,
            detail="Invalid table name."
        )

    tables = postgres_service.fetch_tables()
    if table_name not in tables:
        raise HTTPException(
            status_code=404,
            detail=f"Table '{table_name}' does not exist in the public schema."
        )

    engine = manager.get_engine()
    try:
        with engine.connect() as conn:
            conn.execute(text(f'DROP TABLE "{table_name}" CASCADE'))
            conn.commit()
        return {"success": True, "message": f"Table '{table_name}' dropped successfully."}
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to delete table: {str(e)}"
        )


@router.post("/table/{table_name}/row")
def add_table_row(table_name: str, req: AddRowRequest):
    """Inserts a new row of data into the specified table."""
    if not manager.is_connected():
        raise HTTPException(
            status_code=400,
            detail="No target PostgreSQL database connected."
        )

    if not is_safe_identifier(table_name):
        raise HTTPException(status_code=400, detail="Invalid table name.")

    tables = postgres_service.fetch_tables()
    if table_name not in tables:
        raise HTTPException(status_code=404, detail=f"Table '{table_name}' does not exist.")

    columns_meta = postgres_service.fetch_columns(table_name)
    valid_columns = {col["column_name"]: col for col in columns_meta}

    insert_cols = []
    insert_vals = {}
    for col_name, value in req.row_data.items():
        if col_name not in valid_columns:
            raise HTTPException(
                status_code=400,
                detail=f"Column '{col_name}' does not exist in table '{table_name}'."
            )

        col_type = valid_columns[col_name]["data_type"].upper()
        # Skip serial/generated primary keys if they are null or empty
        if value is None or str(value).strip() == "":
            if "SERIAL" in col_type or valid_columns[col_name]["is_nullable"] == "NO":
                continue
            insert_vals[col_name] = None
            insert_cols.append(col_name)
        else:
            insert_cols.append(col_name)
            if "INT" in col_type:
                try:
                    insert_vals[col_name] = int(value)
                except ValueError:
                    raise HTTPException(status_code=400, detail=f"Column '{col_name}' expects an integer.")
            elif any(t in col_type for t in ("FLOAT", "NUMERIC", "DOUBLE", "REAL")):
                try:
                    insert_vals[col_name] = float(value)
                except ValueError:
                    raise HTTPException(status_code=400, detail=f"Column '{col_name}' expects a float.")
            elif "BOOL" in col_type:
                insert_vals[col_name] = str(value).lower() in ("true", "1", "yes", "t", "y")
            else:
                insert_vals[col_name] = value

    if not insert_cols:
        query = text(f'INSERT INTO "{table_name}" DEFAULT VALUES')
        params = {}
    else:
        cols_str = ", ".join([f'"{c}"' for c in insert_cols])
        vals_str = ", ".join([f":{c}" for c in insert_cols])
        query = text(f'INSERT INTO "{table_name}" ({cols_str}) VALUES ({vals_str})')
        params = insert_vals

    engine = manager.get_engine()
    try:
        with engine.connect() as conn:
            conn.execute(query, params)
            conn.commit()
        return {"success": True, "message": f"Row inserted successfully into '{table_name}'."}
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to insert row: {str(e)}"
        )


@router.delete("/table/{table_name}/row")
def delete_table_row(table_name: str, req: DeleteRowRequest):
    """Deletes a row from the specified table based on primary key."""
    if not manager.is_connected():
        raise HTTPException(
            status_code=400,
            detail="No target PostgreSQL database connected."
        )

    if not is_safe_identifier(table_name):
        raise HTTPException(status_code=400, detail="Invalid table name.")

    tables = postgres_service.fetch_tables()
    if table_name not in tables:
        raise HTTPException(status_code=404, detail=f"Table '{table_name}' does not exist.")

    columns_meta = postgres_service.fetch_columns(table_name)
    valid_columns = [col["column_name"] for col in columns_meta]

    if req.primary_key_column not in valid_columns:
        raise HTTPException(
            status_code=400,
            detail=f"Primary key column '{req.primary_key_column}' does not exist in table '{table_name}'."
        )

    engine = manager.get_engine()
    try:
        with engine.connect() as conn:
            query = text(f'DELETE FROM "{table_name}" WHERE "{req.primary_key_column}" = :pk_val')
            conn.execute(query, {"pk_val": req.primary_key_value})
            conn.commit()
        return {"success": True, "message": f"Row deleted successfully from '{table_name}'."}
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to delete row: {str(e)}"
        )


@router.get("/table/{table_name}/rows")
def get_table_rows(table_name: str):
    """
    Fetches all rows from a table in the connected PostgreSQL database.
    Returns column metadata and all row data for the Admin Panel table editor.
    """
    if not manager.is_connected():
        raise HTTPException(
            status_code=400,
            detail="No target PostgreSQL database connected."
        )

    try:
        # Validate table exists
        tables = postgres_service.fetch_tables()
        if table_name not in tables:
            raise HTTPException(
                status_code=404,
                detail=f"Table '{table_name}' does not exist in the public schema."
            )

        # Fetch column metadata
        columns_meta = postgres_service.fetch_columns(table_name)

        engine = manager.get_engine()
        with engine.connect() as conn:
            # Detect primary key column(s) using information_schema
            pk_query = text("""
                SELECT kcu.column_name
                FROM information_schema.table_constraints tc
                JOIN information_schema.key_column_usage kcu
                    ON tc.constraint_name = kcu.constraint_name
                    AND tc.table_schema = kcu.table_schema
                WHERE tc.constraint_type = 'PRIMARY KEY'
                    AND tc.table_schema = 'public'
                    AND tc.table_name = :table_name
                ORDER BY kcu.ordinal_position;
            """)
            pk_result = conn.execute(pk_query, {"table_name": table_name}).fetchall()
            primary_key_columns = [row[0] for row in pk_result]

            # Fall back to 'id' or first column if no PK detected
            if not primary_key_columns:
                col_names = [c["column_name"] for c in columns_meta]
                primary_key_columns = ["id"] if "id" in col_names else col_names[:1]

            # Fetch all rows (limit to 500 to avoid huge payloads)
            row_query = text(f'SELECT * FROM "{table_name}" LIMIT 500')
            result = conn.execute(row_query)
            col_keys = list(result.keys())
            rows = []
            for row in result:
                row_dict = {}
                for i, col in enumerate(col_keys):
                    val = row[i]
                    # Convert non-serializable types to string
                    if val is not None and not isinstance(val, (int, float, bool, str)):
                        val = str(val)
                    row_dict[col] = val
                rows.append(row_dict)

        return {
            "table_name": table_name,
            "columns": columns_meta,
            "primary_key_columns": primary_key_columns,
            "rows": rows,
            "total_rows": len(rows)
        }

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to fetch table data: {str(e)}"
        )


@router.put("/table/{table_name}/row")
def update_table_row(table_name: str, req: AdminCellUpdateRequest):
    """
    Updates a single cell in the specified table row.
    Validates table and column names against the schema before executing.
    """
    if not manager.is_connected():
        raise HTTPException(
            status_code=400,
            detail="No target PostgreSQL database connected."
        )

    try:
        # Validate table
        tables = postgres_service.fetch_tables()
        if table_name not in tables:
            raise HTTPException(
                status_code=404,
                detail=f"Table '{table_name}' does not exist."
            )

        # Validate columns
        columns_meta = postgres_service.fetch_columns(table_name)
        valid_columns = [col["column_name"] for col in columns_meta]

        if req.column_name not in valid_columns:
            raise HTTPException(
                status_code=400,
                detail=f"Column '{req.column_name}' does not exist in table '{table_name}'."
            )

        if req.primary_key_column not in valid_columns:
            raise HTTPException(
                status_code=400,
                detail=f"Primary key column '{req.primary_key_column}' does not exist in table '{table_name}'."
            )

        engine = manager.get_engine()
        with engine.connect() as conn:
            # Verify row exists
            check_query = text(
                f'SELECT COUNT(*) FROM "{table_name}" WHERE "{req.primary_key_column}" = :pk_val'
            )
            row_exists = conn.execute(check_query, {"pk_val": req.primary_key_value}).scalar()

            if row_exists == 0:
                raise HTTPException(
                    status_code=404,
                    detail=f"No row found in '{table_name}' with {req.primary_key_column} = {req.primary_key_value}"
                )

            # Perform update
            update_query = text(
                f'UPDATE "{table_name}" '
                f'SET "{req.column_name}" = :new_val '
                f'WHERE "{req.primary_key_column}" = :pk_val'
            )
            conn.execute(update_query, {
                "new_val": req.new_value,
                "pk_val": req.primary_key_value
            })
            conn.commit()

        return {
            "success": True,
            "message": f"Row updated in '{table_name}' where {req.primary_key_column} = {req.primary_key_value}",
            "updated_column": req.column_name,
            "new_value": req.new_value
        }

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to update row: {str(e)}"
        )


@router.get("/alerts/active")
def get_active_alerts_with_table():
    """
    Returns all active (uncleared) alerts enriched with the metric's table_name.
    Used by the Admin Panel to know which table to open when an alert is clicked.
    """
    from app.core.internal_db import SessionLocalInternal
    from app.models import Alert, Metric, AlertRule

    db = SessionLocalInternal()
    try:
        alerts = (
            db.query(Alert, Metric, AlertRule)
            .join(Metric, Alert.metric_id == Metric.id)
            .join(AlertRule, Alert.alert_rule_id == AlertRule.id)
            .filter(Alert.is_cleared == False)
            .all()
        )

        result = []
        for alert, metric, rule in alerts:
            result.append({
                "id": alert.id,
                "message": alert.message,
                "trigger_value": alert.trigger_value,
                "is_cleared": alert.is_cleared,
                "created_at": alert.created_at.isoformat(),
                "metric_id": metric.id,
                "metric_name": metric.name,
                "table_name": metric.table_name,
                "operation": metric.operation,
                "column_name": metric.column_name,
                "condition": metric.condition,
                "rule_type": rule.rule_type,
                "threshold_value": rule.threshold_value,
            })

        return {"active_alerts": result, "count": len(result)}

    finally:
        db.close()
