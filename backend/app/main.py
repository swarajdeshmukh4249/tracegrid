import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .api import router
from .config import settings
from .db import ensure_indexes
from .services.daily_case_service import daily_service
from .services.graph_store import graph_store

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(_: FastAPI):
    ensure_indexes()
    graph_store.connect()
    if settings.ENABLE_DAEMON:
        daily_service.start()
    yield
    daily_service.stop()
    graph_store.close()


app = FastAPI(
    title="TraceGrid AML API",
    version="1.0.0",
    description="Financial fraud detection & investigation platform (MongoDB + Neo4j).",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(router)


@app.get("/")
def root():
    return {"service": "TraceGrid AML API", "docs": "/docs"}
