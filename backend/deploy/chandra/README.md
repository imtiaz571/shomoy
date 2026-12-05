# Always-on Chandra OCR service

SOMOY calls the GPU service from FastAPI over HTTPS. The browser sends the selected crop coordinates to SOMOY. FastAPI checks prescription ownership and sends the cropped image to Chandra. Medicine rows still require user confirmation.

## GPU host

Run this stack on an always-on Linux host with a CUDA-compatible NVIDIA GPU, Docker Compose, the NVIDIA Container Toolkit, and persistent disk space for the model and container images. The model ran in FP16 on a Colab T4 with 15,360 MiB available. A 24 GB GPU gives the service more headroom for normal use. The Compose stack itself still needs verification on the target host.

Point a DNS hostname such as `ocr.example.com` at the GPU host. Allow inbound TCP 80 and 443 for Caddy and its certificate renewal. Leave port 8000 inside Docker. Caddy routes only model discovery and inference to vLLM. Both routes require the vLLM API key.

In this directory, create a private `.env` file from these commands and set the hostname to the one assigned to the GPU host.

```sh
umask 077
printf 'CHANDRA_HOSTNAME=ocr.example.com\nSOMOY_CHANDRA_API_KEY=%s\n' "$(openssl rand -hex 32)" > .env
docker compose config --quiet
docker compose up -d
docker compose logs -f vllm
```

Docker restarts the containers after a crash or host reboot when the Docker service starts automatically. The model cache and TLS certificates persist in named volumes. A single GPU host can still go offline. Add an external uptime check against the authenticated models endpoint without uploading any prescription data.

## Verify and connect SOMOY

Load the service variables in a shell on the GPU host. Test that model discovery works with the key and returns `401` without it.

```sh
. ./.env
curl --fail --silent --show-error -H "Authorization: Bearer $SOMOY_CHANDRA_API_KEY" \
  "https://$CHANDRA_HOSTNAME/v1/models"
curl --silent --output /dev/null --write-out '%{http_code}\n' \
  "https://$CHANDRA_HOSTNAME/v1/models"
```

In the SOMOY Vercel project, set these variables for a preview first. Enter the key as a sensitive environment variable.

| Variable | Value |
| --- | --- |
| `SOMOY_PRESCRIPTION_HANDWRITING_MODEL` | `datalab-to/chandra-ocr-2` |
| `SOMOY_CHANDRA_API_BASE` | `https://ocr.example.com/v1` using the GPU host’s actual hostname |
| `SOMOY_CHANDRA_API_KEY` | The same key stored on the GPU host |

Redeploy the preview and use a fictional handwritten JPEG or PNG from **Select the medicine area** through **Read handwriting** and review. Verify the unconfirmed OCR rows do not appear in Medicines until they are checked and saved. Set the same variables in Production and redeploy after the preview passes. Vercel’s function duration must allow the app’s 180-second model timeout. The service key belongs exclusively in backend environment variables and the GPU host configuration.
