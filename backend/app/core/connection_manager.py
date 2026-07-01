from sqlalchemy import create_engine
from sqlalchemy.engine import Engine
from typing import Optional

class ConnectionManager:
    """
    Manages the dynamic PostgreSQL connection to the target database.
    """
    def __init__(self):
        self._engine: Optional[Engine] = None
        self._active_db: Optional[str] = None

    def connect(self, db_url: str, db_name: str):
        """
        Creates a new SQLAlchemy engine and tests the connection.
        Replaces the existing connection if one exists.
        """
        # Create a new engine
        new_engine = create_engine(db_url)
        
        # Test the connection to ensure credentials/host are correct
        with new_engine.connect() as conn:
            pass 
        
        # If successful, close old connection and store the new one
        self.disconnect()
        self._engine = new_engine
        self._active_db = db_name

    def disconnect(self):
        """Closes the current database connection."""
        if self._engine:
            self._engine.dispose()
            self._engine = None
            self._active_db = None

    def is_connected(self) -> bool:
        """Returns True if a connection is currently active."""
        return self._engine is not None

    def get_engine(self) -> Engine:
        """Returns the active SQLAlchemy engine. Raises an error if disconnected."""
        if not self._engine:
            raise Exception("Database not connected. Please call /connect-db first.")
        return self._engine

    def get_active_db(self) -> Optional[str]:
        """Returns the name of the currently connected database."""
        return self._active_db

# Create a singleton instance to be shared across the application
manager = ConnectionManager()
