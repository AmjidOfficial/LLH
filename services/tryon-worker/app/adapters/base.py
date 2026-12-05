from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol

from PIL import Image


@dataclass(frozen=True)
class TryonMeta:
    job_id: str
    product: str
    size: str | None = None
    colour: str | None = None

    def as_dict(self) -> dict[str, str]:
        data = {'job_id': self.job_id, 'product': self.product}
        if self.size:
            data['size'] = self.size
        if self.colour:
            data['colour'] = self.colour
        return data


class TryonAdapter(Protocol):
    name: str

    def load(self) -> None: ...

    def ready(self) -> bool: ...

    def detail(self) -> str: ...

    def run(self, person: Image.Image, garment: Image.Image, meta: TryonMeta) -> Image.Image: ...


class UnavailableAdapter:
    """Used when no model has been wired up — the worker never invents a result."""

    def __init__(self, reason: str) -> None:
        self.name = 'none'
        self._reason = reason

    def load(self) -> None:
        return None

    def ready(self) -> bool:
        return False

    def detail(self) -> str:
        return self._reason

    def run(self, person: Image.Image, garment: Image.Image, meta: TryonMeta) -> Image.Image:
        raise RuntimeError(self._reason)
