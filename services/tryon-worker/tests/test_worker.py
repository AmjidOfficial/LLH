import importlib

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.config import Settings
from app.images import ImageRejected, decode


def test_small_image_rejected():
    settings = Settings(
        token='',
        adapter='none',
        entrypoint='',
        model_name='',
        license_confirmed=False,
        max_upload_bytes=1024 * 1024,
        min_width=480,
        min_height=640,
    )
    image = Image.new('RGB', (100, 100), 'white')
    from io import BytesIO

    buffer = BytesIO()
    image.save(buffer, format='JPEG')
    with pytest.raises(ImageRejected):
        decode(buffer.getvalue(), settings, 'person')


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setenv('MODEL_ADAPTER', 'none')
    monkeypatch.setenv('WORKER_TOKEN', 'test-token')
    monkeypatch.delenv('MODEL_ENTRYPOINT', raising=False)
    import app.main as main

    importlib.reload(main)
    with TestClient(main.app) as test_client:
        yield test_client


def test_health_is_honest_when_unconfigured(client):
    response = client.get('/health')
    assert response.status_code == 200
    body = response.json()
    assert body['status'] == 'unconfigured'
    assert body['model'] == 'none'


def test_tryon_requires_bearer_token(client):
    response = client.post(
        '/v1/tryon',
        data={'job_id': 'job-1', 'product': 'Test piece'},
        files={
            'person': ('person.jpg', b'not-an-image', 'image/jpeg'),
            'garment': ('garment.jpg', b'not-an-image', 'image/jpeg'),
        },
    )
    assert response.status_code == 401


def test_tryon_refuses_without_model(client):
    response = client.post(
        '/v1/tryon',
        headers={'Authorization': 'Bearer test-token'},
        data={'job_id': 'job-1', 'product': 'Test piece'},
        files={
            'person': ('person.jpg', b'not-an-image', 'image/jpeg'),
            'garment': ('garment.jpg', b'not-an-image', 'image/jpeg'),
        },
    )
    assert response.status_code == 503
    assert 'No try-on model configured' in response.json()['detail']
