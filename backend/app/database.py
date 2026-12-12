"""SQLite repository facade pointing to `backend/swiftops.db`."""

from __future__ import annotations

from app.db import DEFAULT_DB_PATH, Database

db = Database(DEFAULT_DB_PATH)

__all__ = ["Database", "DEFAULT_DB_PATH", "db"]
