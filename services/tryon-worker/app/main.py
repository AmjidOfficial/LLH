from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import Response
from starlette.concurrency import run_in_threadpool

from .adapters import build_adapter
from .adapters.base import TryonMeta
from .config import Settings
from .images import ImageRejected, decode, encode_jpeg
from .security import require_token

logging.basicConfig(level=logging.INFO, format='%(asctime)s %(levelname)s %(name)s %(message)s')
log = logging.getLogger('tryon-worker')

settings = Settings.from_env()
adapter = build_adapter(settings)


@asynccontextmanager
async def lifespan(_: FastAPI):
    try:
        adapter.load()
        log.info('try-on adapter ready: %s', adapter.name)
    except Exception as error:  # readiness is reported through /health
        log.warning('try-on adapter unavailable: %s', error)
    yield


app = FastAPI(title='LLH try-on worker', version='0.1.0', lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


async def _read_limited(upload: UploadFile, limit: int, label: str) -> bytes:
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await upload.read(1024 * 1024)
        if not chunk:
            break
        total += len(chunk)
        if total > limit:
            raise HTTPException(status_code=413, detail=f'{label}: file exceeds {limit // (1024 * 1024)} MB.')
        chunks.append(chunk)
    return b''.join(chunks)


@app.get('/health')
async def health() -> dict[str, object]:
    return {
        'status': 'ok' if adapter.ready() else 'unconfigured',
        'model': adapter.name,
        'detail': adapter.detail(),
        'license_confirmed': settings.license_confirmed,
    }


@app.post('/v1/tryon')
async def tryon(
    request: Request,
    person: UploadFile = File(...),
    garment: UploadFile = File(...),
    job_id: str = Form(...),
    product: str = Form(...),
    size: str | None = Form(None),
    colour: str | None = Form(None),
) -> Response:
    require_token(request, settings)
    if not adapter.ready():
        raise HTTPException(status_code=503, detail=adapter.detail())
    if not job_id.strip() or not product.strip():
        raise HTTPException(status_code=422, detail='job_id and product are required.')

    person_bytes = await _read_limited(person, settings.max_upload_bytes, 'person')
    garment_bytes = await _read_limited(garment, settings.max_upload_bytes, 'garment')

    try:
        person_image = decode(person_bytes, settings, 'person')
        garment_image = decode(garment_bytes, settings, 'garment')
    except ImageRejected as error:
        raise HTTPException(status_code=422, detail=str(error)) from error

    meta = TryonMeta(
        job_id=job_id.strip()[:64],
        product=product.strip()[:200],
        size=(size or '').strip()[:40] or None,
        colour=(colour or '').strip()[:60] or None,
    )

    try:
        result = await run_in_threadpool(adapter.run, person_image, garment_image, meta)
    except RuntimeError as error:
        log.exception('try-on job %s failed', meta.job_id)
        raise HTTPException(status_code=502, detail=str(error)[:500]) from error

    return Response(
        content=encode_jpeg(result),
        media_type='image/jpeg',
        headers={'X-Tryon-Model': adapter.name, 'X-Tryon-Job': meta.job_id},
    )
