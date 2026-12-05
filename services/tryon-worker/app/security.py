from __future__ import annotations

import secrets

from fastapi import HTTPException, Request

from .config import Settings


def require_token(request: Request, settings: Settings) -> None:
    """Compare the bearer token in constant time when one is configured."""
    if not settings.token:
        return
    header = request.headers.get('authorization', '')
    scheme, _, presented = header.partition(' ')
    if scheme.lower() != 'bearer' or not secrets.compare_digest(presented.strip(), settings.token):
        raise HTTPException(status_code=401, detail='Unauthorized')
