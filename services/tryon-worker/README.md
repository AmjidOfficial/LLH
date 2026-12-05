# LLH try-on worker

A separately deployable FastAPI service that runs a virtual try-on model on GPU
compute. It is called by the LLH API only when `TRYON_PROVIDER=http`; the API
keeps the job queue, consent record, retention clock and private storage.

This service ships **no model weights**. It is a real pipeline whose model must
be supplied by the operator, with a licence that permits commercial use.

## Contract

### `GET /health`

```json
{ "status": "ok" | "unconfigured", "model": "name", "detail": "...", "license_confirmed": true }
```

The API treats `status == "ok"` as healthy and checks this endpoint before accepting a new job. The worker token is mandatory for inference. `unconfigured` is a legitimate,
honest state and the storefront will say the engine is awaiting a GPU worker.

### `POST /v1/tryon`

Multipart fields:

| field      | type   | notes                                      |
| ---------- | ------ | ------------------------------------------ |
| `person`   | file   | JPEG / PNG / WebP, at least 480 × 640 px   |
| `garment`  | file   | real garment photograph                    |
| `job_id`   | string | API job id                                 |
| `product`  | string | product title for model conditioning       |
| `size`     | string | optional                                   |
| `colour`   | string | optional                                   |

Requires `Authorization: Bearer $WORKER_TOKEN`. Inference returns `503` when no worker token is configured.

Returns `image/jpeg` bytes on success, with `X-Tryon-Model` and `X-Tryon-Job`
headers. Errors: `401` unauthorised, `413` too large, `422` invalid image,
`502` model failure, `503` no model configured.

## Wiring a model

`MODEL_ADAPTER=entrypoint` loads `MODEL_ENTRYPOINT="module:function"`. The
function receives keyword arguments and returns a `PIL.Image`:

```python
# llh_models/inference.py (operator-provided, not part of this repo)
from PIL import Image

_STATE = {}

def apply(person: Image.Image, garment: Image.Image, meta: dict[str, str]) -> Image.Image:
    if 'pipeline' not in _STATE:
        _STATE['pipeline'] = load_my_licensed_model()  # your checkpoint
    return _STATE['pipeline'](person, garment, prompt=meta.get('product', ''))
```

Before deployment, confirm in writing that the checkpoint and every dependency
allow commercial use, then set `MODEL_LICENSE_CONFIRMED=true`. The worker
refuses to load a model without that flag.

The image should be built from a CUDA base (for example
`nvidia/cuda:12.4.1-runtime-ubuntu22.04`) instead of the default slim image, and
`requirements-models.txt` should pin the exact `torch` / `diffusers` versions for
the chosen checkpoint.

## Privacy

The worker is stateless: it holds uploads only in memory for the duration of a
request and writes nothing to disk. Retention, signed URLs and deletion are
enforced by the API's private storage. The worker must not log image bytes or
customer metadata beyond the job id and product title.

## Local development

```bash
cd services/tryon-worker
python -m venv .venv
. .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt -r requirements-dev.txt
pytest
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Then point the API at it:

```env
TRYON_PROVIDER=http
TRYON_WORKER_URL=http://127.0.0.1:8000
TRYON_WORKER_TOKEN=the-same-secret
```
