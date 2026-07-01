from fastapi import APIRouter, HTTPException
from sqlalchemy import text
from app.core.connection_manager import manager
from app.schemas import TestDBUpdateRequest
from app.services import postgres_service

router = APIRouter()

@router.put("/test-db/update")
def update_test_data(req: TestDBUpdateRequest):
    """
    Safely updates a row in the target PostgreSQL database to test alert triggering.
    Validates table and column names to prevent SQL injection.
    """
    if not manager.is_connected():
        raise HTTPException(
            status_code=400, 
            detail="No target PostgreSQL database connected. Connect via /connect-db first."
        )

    try:
        # 1. Validate that the target table exists
        tables = postgres_service.fetch_tables()
        if req.table_name not in tables:
            raise HTTPException(
                status_code=400,
                detail=f"Table '{req.table_name}' does not exist in the public schema."
            )

        # 2. Fetch columns to validate column_name and primary_key_column
        columns_meta = postgres_service.fetch_columns(req.table_name)
        valid_columns = [col["column_name"] for col in columns_meta]

        if req.column_name not in valid_columns:
            raise HTTPException(
                status_code=400, 
                detail=f"Column '{req.column_name}' does not exist in table '{req.table_name}'."
            )

        if req.primary_key_column not in valid_columns:
            raise HTTPException(
                status_code=400, 
                detail=f"Primary key column '{req.primary_key_column}' does not exist in table '{req.table_name}'."
            )

        # 3. Construct and run the query (only table/col name interpolation is used after verification)
        engine = manager.get_engine()
        with engine.connect() as conn:
            # Check if row exists first
            check_query = text(f"SELECT COUNT(*) FROM {req.table_name} WHERE {req.primary_key_column} = :pk_val")
            row_exists = conn.execute(check_query, {"pk_val": req.primary_key_value}).scalar()
            
            if row_exists == 0:
                raise HTTPException(
                    status_code=404,
                    detail=f"No row found in '{req.table_name}' with {req.primary_key_column} = {req.primary_key_value}"
                )

            # Perform the update
            update_query = text(
                f"UPDATE {req.table_name} "
                f"SET {req.column_name} = :new_val "
                f"WHERE {req.primary_key_column} = :pk_val"
            )
            conn.execute(update_query, {
                "new_val": req.new_value,
                "pk_val": req.primary_key_value
            })
            conn.commit()

        return {
            "success": True,
            "message": f"Successfully updated row in table '{req.table_name}' where {req.primary_key_column} = {req.primary_key_value}",
            "updated_column": req.column_name,
            "new_value": req.new_value
        }

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"An error occurred while updating the PostgreSQL database: {str(e)}"
        )
