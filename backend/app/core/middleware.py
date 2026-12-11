from starlette.datastructures import MutableHeaders
from time import perf_counter

from ..core.database import request_db_time


class PrivateAPIResponses:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or not scope["path"].startswith("/api/"):
            await self.app(scope, receive, send)
            return

        started = perf_counter()
        totals = [0, 0.0]
        token = request_db_time.set(totals)

        async def send_private(message):
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers["Cache-Control"] = "private, no-store"
                headers["Server-Timing"] = (f'db;dur={totals[1]:.1f};desc="{totals[0]} queries", '
                                            f"total;dur={(perf_counter() - started) * 1000:.1f}")
            await send(message)

        try:
            await self.app(scope, receive, send_private)
        finally:
            request_db_time.reset(token)
