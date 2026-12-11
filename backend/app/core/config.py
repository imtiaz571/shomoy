from dotenv import load_dotenv
from pathlib import Path


load_dotenv(Path(__file__).resolve().parents[2] / ".env")  # backend/.env


DOCUMENT_BLOCK_BYTES = 4 * 1024 * 1024
