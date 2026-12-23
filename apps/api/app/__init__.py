"""apps/api — Docite FastAPI application.

This package is the sole HTTP boundary of the Docite backend.
"""

from dotenv import load_dotenv

# Settings reads .env by itself, but docite_ai and the Groq client read only the process
# environment, some of it at import; so this runs before any other app module.
load_dotenv(".env")
