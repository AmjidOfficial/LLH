from __future__ import annotations

import importlib
from typing import Any, Callable

from PIL import Image

from .base import TryonAdapter, TryonMeta


class EntrypointAdapter:
    """Loads an operator-supplied try-on callable.

    The worker deliberately ships no model weights. The operator installs a
    commercially licensed model and exposes a function that accepts
    ``person``, ``garment`` and ``meta`` keyword arguments and returns a PIL
    image. ``MODEL_LICENSE_CONFIRMED=true`` is required as an explicit
    acknowledgement that the licence permits commercial use.
    """

    def __init__(self, entrypoint: str, model_name: str, license_confirmed: bool) -> None:
        self.name = model_name or entrypoint
        self._entrypoint = entrypoint
        self._license_confirmed = license_confirmed
        self._callable: Callable[..., Any] | None = None
        self._error: str | None = None

    def load(self) -> None:
        if self._callable is not None:
            return
        if not self._license_confirmed:
            self._error = (
                'Model licence has not been confirmed for commercial use. '
                'Set MODEL_LICENSE_CONFIRMED=true only after checking the model licence.'
            )
            raise RuntimeError(self._error)
        module_name, _, attribute = self._entrypoint.partition(':')
        if not module_name or not attribute:
            self._error = 'MODEL_ENTRYPOINT must look like "package.module:function".'
            raise RuntimeError(self._error)
        try:
            module = importlib.import_module(module_name)
            candidate = getattr(module, attribute)
        except (ImportError, AttributeError) as error:
            self._error = f'Could not load model entrypoint: {error}'
            raise RuntimeError(self._error) from error
        if not callable(candidate):
            self._error = 'MODEL_ENTRYPOINT is not callable.'
            raise RuntimeError(self._error)
        self._callable = candidate

    def ready(self) -> bool:
        return self._callable is not None

    def detail(self) -> str:
        if self._error:
            return self._error
        return 'Model loaded' if self._callable else 'Model not loaded'

    def run(self, person: Image.Image, garment: Image.Image, meta: TryonMeta) -> Image.Image:
        if self._callable is None:
            self.load()
        assert self._callable is not None
        try:
            output = self._callable(person=person, garment=garment, meta=meta.as_dict())
        except Exception as error:  # model errors are reported, not masked
            raise RuntimeError(f'Model failed: {error}') from error
        if isinstance(output, Image.Image):
            return output
        if isinstance(output, (bytes, bytearray)):
            import io

            return Image.open(io.BytesIO(bytes(output))).convert('RGB')
        raise RuntimeError('Model returned an unsupported result type.')
