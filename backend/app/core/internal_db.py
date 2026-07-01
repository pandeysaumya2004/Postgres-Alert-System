from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base

# Local SQLite file for storing internal metrics, rules, history, and alerts
SQLALCHEMY_INTERNAL_DATABASE_URL = "sqlite:///./alert_system.db"

internal_engine = create_engine(
    SQLALCHEMY_INTERNAL_DATABASE_URL, connect_args={"check_same_thread": False}
)
SessionLocalInternal = sessionmaker(autocommit=False, autoflush=False, bind=internal_engine)

InternalBase = declarative_base()

def get_internal_db():
    """Dependency to get a local database session for internal application data."""
    db = SessionLocalInternal()
    try:
        yield db
    finally:
        db.close()
        
