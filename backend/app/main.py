import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .core import config  # noqa: F401  (loads backend/.env)
from .core.database import ensure_indexes, lifespan
from .core.middleware import PrivateAPIResponses
from .routers import account, assistant, auth, calendar, documents, medicines, profiles, reminders

__all__ = ["app", "ensure_indexes"]

app = FastAPI(lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin for value in os.getenv("SOMOY_FRONTEND_ORIGINS", "").split(",")
                   if (origin := value.strip().rstrip("/"))],
    allow_origin_regex=r"http://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)
app.add_middleware(PrivateAPIResponses)


@app.get("/health", include_in_schema=False)
def health():
    return {"status": "ok"}


app.include_router(auth.router)
app.include_router(account.router)
app.include_router(profiles.router)
app.include_router(assistant.router)
app.include_router(documents.router)
app.include_router(medicines.router)
app.include_router(calendar.router)
app.include_router(reminders.router)
