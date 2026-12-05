from dataclasses import replace

import pytest
from fastapi import HTTPException, Request

from app.config import Settings
from app.security import require_token


def request_with_auth(value: str = "") -> Request:
    headers = []
    if value:
        headers.append((b"authorization", value.encode()))
    return Request({"type": "http", "headers": headers})


def settings(token: str) -> Settings:
    return Settings(
        token=token,
        adapter="none",
        entrypoint="",
        model_name="",
        license_confirmed=False,
        max_upload_bytes=12 * 1024 * 1024,
        min_width=480,
        min_height=640,
    )


def test_missing_worker_secret_fails_closed() -> None:
    with pytest.raises(HTTPException) as error:
        require_token(request_with_auth("Bearer anything"), settings(""))
    assert error.value.status_code == 503


def test_missing_or_wrong_bearer_token_is_rejected() -> None:
    with pytest.raises(HTTPException) as missing:
        require_token(request_with_auth(), settings("a-long-shared-secret"))
    assert missing.value.status_code == 401

    with pytest.raises(HTTPException) as wrong:
        require_token(request_with_auth("Bearer wrong-secret"), settings("a-long-shared-secret"))
    assert wrong.value.status_code == 401


def test_correct_bearer_token_is_accepted() -> None:
    require_token(request_with_auth("Bearer a-long-shared-secret"), settings("a-long-shared-secret"))
