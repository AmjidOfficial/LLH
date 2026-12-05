from __future__ import annotations

from ..config import Settings
from .base import TryonAdapter, UnavailableAdapter


def build_adapter(settings: Settings) -> TryonAdapter:
    if settings.adapter == 'entrypoint' and settings.entrypoint:
        from .entrypoint import EntrypointAdapter

        return EntrypointAdapter(settings.entrypoint, settings.model_name, settings.license_confirmed)
    if settings.adapter == 'entrypoint':
        return UnavailableAdapter('MODEL_ADAPTER=entrypoint but MODEL_ENTRYPOINT is empty.')
    return UnavailableAdapter(
        'No try-on model configured. Set MODEL_ADAPTER and MODEL_ENTRYPOINT with a commercially licensed model.'
    )
