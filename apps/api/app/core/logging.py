"""Standard-library logging setup for the API process."""

import logging

logger = logging.getLogger("docite")


def configure_logging() -> None:
    """Configure logging once without changing handlers supplied by a host."""
    if not logging.getLogger().handlers:
        logging.basicConfig(
            level=logging.INFO,
            format="%(levelname)s %(name)s %(message)s",
        )
    logger.setLevel(logging.INFO)
