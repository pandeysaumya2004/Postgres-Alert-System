from sqlalchemy import text
from app.core.connection_manager import manager
from app.schemas import DBConnectionRequest

def build_connection_url(req: DBConnectionRequest) -> str:
    """Builds a dynamic PostgreSQL connection URL from request data."""
    return f"postgresql://{req.username}:{req.password}@{req.host}:{req.port}/{req.database}"

def fetch_tables() -> list[str]:
    """Fetches all table names from the public schema of the connected DB."""
    engine = manager.get_engine()
    with engine.connect() as conn:
        query = text("""
            SELECT table_name 
            FROM information_schema.tables 
            WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
            ORDER BY table_name;
        """)
        result = conn.execute(query)
        return [row[0] for row in result]

def fetch_columns(table_name: str) -> list[dict]:
    """Fetches column metadata for a specific table."""
    engine = manager.get_engine()
    with engine.connect() as conn:
        # First, validate that the table actually exists
        check_query = text("""
            SELECT count(*) 
            FROM information_schema.tables 
            WHERE table_schema = 'public' AND table_name = :table_name
        """)
        exists = conn.execute(check_query, {"table_name": table_name}).scalar()
        if exists == 0:
            raise ValueError(f"Table '{table_name}' does not exist in the database.")

        # Fetch the column data
        query = text("""
            SELECT column_name, data_type, is_nullable
            FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = :table_name
            ORDER BY ordinal_position;
        """)
        result = conn.execute(query, {"table_name": table_name})
        
        return [
            {
                "column_name": row[0],
                "data_type": row[1],
                "is_nullable": row[2]
            } for row in result
        ]
