"""Application composition only: configure the ASGI app and mount domain routers."""
import os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
import config
import db
from services.model_assets import verify_model_pin
from api.routers import student, teacher, courses, sessions, messaging, reports, admin

@asynccontextmanager
async def lifespan(app: FastAPI):
    verify_model_pin()
    db.init_db()
    os.makedirs(config.PHOTO_DIR, exist_ok=True)
    yield

app = FastAPI(title="Attendance API", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
for router_module in (student, teacher, courses, sessions, messaging, reports, admin):
    app.include_router(router_module.router)

if config.FRONTEND_DIR:
    app.mount("/", StaticFiles(directory=config.FRONTEND_DIR, html=True), name="frontend")
