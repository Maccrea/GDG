from fastapi import APIRouter

from app.routers import master_catalog, master_org, master_supplier

router = APIRouter(tags=["Master Data & Dashboard"])

router.include_router(master_org.router)
router.include_router(master_catalog.router)
router.include_router(master_supplier.router)
