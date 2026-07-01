from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.core.internal_db import internal_engine, InternalBase, SessionLocalInternal
from app.models import ConnectionSetting
from app.core.connection_manager import manager
from app.services import postgres_service
from app.schemas import DBConnectionRequest
from app.services.alert_engine import start_engine, stop_engine
from app.routes.connection import router as connection_router
from app.routes.metrics import router as metrics_router
from app.routes.test_panel import router as test_router
from app.routes.admin_panel import router as admin_router
import logging

logger = logging.getLogger("main")

@asynccontextmanager # Runs code when the application starts and when it shuts down
async def lifespan(app: FastAPI):
    # 1. Create SQLite tables for internal storage on startup if they don't exist
    InternalBase.metadata.create_all(bind=internal_engine)
    
    # 2. Auto-connect to PostgreSQL if active credentials exist
    db = SessionLocalInternal()
    try:
        setting = db.query(ConnectionSetting).filter(ConnectionSetting.is_active == True).first()
        if setting:
            req = DBConnectionRequest(
                host=setting.host,
                port=setting.port,
                database=setting.database,
                username=setting.username,
                password=setting.password
            )
            url = postgres_service.build_connection_url(req)  
            manager.connect(url, setting.database) # creates SQLAlchemy engine
            logger.info(f"Auto-connected to target PostgreSQL database: {setting.database}")
    except Exception as e:
        logger.error(f"Failed to auto-connect to database on startup: {str(e)}")
    finally:
        db.close()

    # 3. Start the alert polling background thread
    start_engine()
    yield # separates startup and shutdown
    # 4. Stop the background thread cleanly on shutdown
    stop_engine()

app = FastAPI(
    title="Postgres Alert System API",
    description="Dynamic database monitoring and alert system backend.",
    version="1.0.0",
    lifespan=lifespan # Run the lifespan function during startup and shutdown
)

# Enable CORS for local frontend communication
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Include routes
app.include_router(connection_router)
app.include_router(metrics_router)
app.include_router(test_router)
app.include_router(admin_router)

@app.get("/")
def read_root():
    return {"message": "Welcome to the Postgres Alert System Backend. Go to /docs for the Swagger UI."}

# Trigger reload comment
