"""Expose a running Chandra demo from a Linux host that permits public serving."""

import json
import os
import platform
import re
import subprocess
import time
from pathlib import Path
from urllib.error import URLError
from urllib.request import Request, urlopen


DOWNLOAD = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64"
ORIGIN = "http://127.0.0.1:8000"
PUBLIC_URL = re.compile(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com\b")


def model_is_ready(base_url):
    request = Request(base_url + "/v1/models", headers={
        "Authorization": "Bearer " + os.environ.get("CHANDRA_API_KEY", "EMPTY"),
    })
    try:
        with urlopen(request, timeout=5) as response:
            return response.status == 200 and any(row["id"] == "chandra" for row in json.load(response)["data"])
    except (URLError, TimeoutError, ValueError, KeyError):
        return False


def main():
    if platform.system() != "Linux" or platform.machine() != "x86_64":
        raise SystemExit("The cloudflared binary in this script requires Linux x86-64.")
    if not model_is_ready(ORIGIN):
        raise SystemExit("Start the Chandra vLLM API on port 8000 first and check your API key.")

    binary = Path("cloudflared").resolve()
    subprocess.run(["curl", "--fail", "--location", "--silent", "--show-error", "--retry", "2",
                    "--max-time", "180", "--output", str(binary), DOWNLOAD], check=True)
    binary.chmod(0o755)
    log_path = Path("cf.log")
    with log_path.open("wb") as log:
        tunnel = subprocess.Popen([str(binary), "tunnel", "--no-autoupdate", "--url", ORIGIN],
                                  stdout=log, stderr=subprocess.STDOUT)
    try:
        deadline = time.monotonic() + 120
        while time.monotonic() < deadline and tunnel.poll() is None:
            match = PUBLIC_URL.search(log_path.read_text(encoding="utf-8", errors="replace"))
            if match and model_is_ready(match[0]):
                print(f"PUBLIC API BASE URL: {match[0]}/v1", flush=True)
                print("Verified /v1/models. Keep this process running. Press Ctrl+C to stop it.", flush=True)
                tunnel.wait()
                return
            time.sleep(3)
        raise SystemExit("The Quick Tunnel did not become ready. Check cf.log.")
    except KeyboardInterrupt:
        pass
    finally:
        if tunnel.poll() is None:
            tunnel.terminate()
            try:
                tunnel.wait(timeout=10)
            except subprocess.TimeoutExpired:
                tunnel.kill()
                tunnel.wait()


if __name__ == "__main__":
    main()
