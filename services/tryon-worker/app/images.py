from __future__ import annotations

import io

from PIL import Image, UnidentifiedImageError

from .config import Settings

ALLOWED_FORMATS = {'JPEG', 'PNG', 'WEBP'}


class ImageRejected(ValueError):
    pass


def decode(data: bytes, settings: Settings, label: str) -> Image.Image:
    if not data:
        raise ImageRejected(f'{label}: empty upload.')
    if len(data) > settings.max_upload_bytes:
        raise ImageRejected(f'{label}: file exceeds {settings.max_upload_bytes // (1024 * 1024)} MB.')

    try:
        with Image.open(io.BytesIO(data)) as probe:
            if probe.format not in ALLOWED_FORMATS:
                raise ImageRejected(f'{label}: use JPEG, PNG or WebP.')
            probe.load()
            width, height = probe.size
            image = probe.convert('RGB')
    except UnidentifiedImageError as error:
        raise ImageRejected(f'{label}: not a readable image.') from error
    except OSError as error:
        raise ImageRejected(f'{label}: image could not be decoded.') from error

    if width < settings.min_width or height < settings.min_height:
        raise ImageRejected(
            f'{label}: at least {settings.min_width} × {settings.min_height} px required (got {width} × {height}).'
        )
    return image


def encode_jpeg(image: Image.Image) -> bytes:
    buffer = io.BytesIO()
    image.convert('RGB').save(buffer, format='JPEG', quality=92, optimize=True)
    return buffer.getvalue()
