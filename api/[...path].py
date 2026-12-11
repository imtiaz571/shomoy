from urllib.parse import parse_qsl, urlencode

from backend.app.main import app as backend_app


async def app(scope, receive, send):
    # Vercel's Python function matches a single /api segment. Its rewrite
    # forwards nested routes here with their original path in the query.
    if scope["type"] == "http" and scope["path"] == "/api/backend":
        query = parse_qsl(scope["query_string"].decode("ascii"), keep_blank_values=True)
        path = next((value for key, value in query if key == "__somoy_api_path"), "")
        if path in {"account", "profiles", "medicine-summary"} or path.startswith(("auth/", "profiles/", "reminders/")):
            scope = {
                **scope,
                "path": f"/api/{path}",
                "raw_path": f"/api/{path}".encode("utf-8"),
                "query_string": urlencode(
                    [(key, value) for key, value in query if key != "__somoy_api_path"]
                ).encode("ascii"),
            }
    await backend_app(scope, receive, send)
