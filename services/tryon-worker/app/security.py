from __future__ import annotations

import secrets

from fastapi import HTTPException, Request

from .config import Settings


def require_token(request: Request, settings: Settings) -> None:
    """Fail closed: inference is never exposed without a configured shared secret."""
    if not settings.token:
        raise HTTPException(status_code=503, detail='Worker authentication is not configured.')
    header = request.headers.get('authorization', '')
    scheme, _, presented = header.partition(' ')
    if scheme.lower() != 'bearer' or not secrets.compare_digest(presented.strip(), settings.token):
        raise HTTPException(status_code=401, detail='Unauthorized')
