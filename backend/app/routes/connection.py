from fastapi import APIRouter, HTTPException, Depends
from sqlalchemy.orm import Session
from app.core.internal_db import get_internal_db
from app.models import ConnectionSetting
from app.schemas import (
    DBConnectionRequest, DBConnectionResponse, 
    TablesResponse, ColumnsResponse
)
from app.core.connection_manager import manager
from app.services import postgres_service

router = APIRouter()

@router.post("/connect-db", response_model=DBConnectionResponse)
def connect_db(req: DBConnectionRequest, db: Session = Depends(get_internal_db)):
    """Dynamically connects to a target PostgreSQL database."""
    try:
        url = postgres_service.build_connection_url(req)
        manager.connect(url, req.database)
        
        # Deactivate any previous connection settings
        db.query(ConnectionSetting).update({ConnectionSetting.is_active: False})
        
        # Save new active connection settings
        new_setting = ConnectionSetting(
            host=req.host,
            port=req.port,
            database=req.database,
            username=req.username,
            password=req.password,
            is_active=True
        )
        db.add(new_setting)
        db.commit()
        
        return DBConnectionResponse(
            success=True,
            message="Connected to PostgreSQL database successfully",
            database=req.database
        )
    except Exception as e:
        manager.disconnect()
        # Deactivate saved connection settings on failure
        db.query(ConnectionSetting).update({ConnectionSetting.is_active: False})
        db.commit()
        raise HTTPException(
            status_code=400, 
            detail=f"Connection failed: Verify your credentials and database name. Error: {str(e)}"
        )

@router.get("/tables", response_model=TablesResponse)
def get_tables():
    """Returns all public tables from the dynamically connected database."""
    if not manager.is_connected():
        raise HTTPException(status_code=400, detail="Not connected to any database. Please call /connect-db first.")
    
    try:
        tables = postgres_service.fetch_tables()
        return TablesResponse(tables=tables)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/tables/{table_name}/columns", response_model=ColumnsResponse)
def get_columns(table_name: str):
    """Returns column metadata for a specified table."""
    if not manager.is_connected():
        raise HTTPException(status_code=400, detail="Not connected to any database. Please call /connect-db first.")
    
    try:
        columns = postgres_service.fetch_columns(table_name)
        return ColumnsResponse(table_name=table_name, columns=columns)
    except ValueError as ve:
        raise HTTPException(status_code=404, detail=str(ve))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/disconnect-db")
def disconnect_db(db: Session = Depends(get_internal_db)):
    """Disconnects from the currently connected PostgreSQL database and clears all session data."""
    if not manager.is_connected():
        raise HTTPException(status_code=400, detail="No database is currently connected.")
    
    try:
        db_name = manager.get_active_db()
        manager.disconnect()
        
        # Deactivate saved credentials
        db.query(ConnectionSetting).update({ConnectionSetting.is_active: False})
        db.commit()
        
        return {"success": True, "message": f"Disconnected from '{db_name}' successfully."}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error during disconnect: {str(e)}")

