import os
from dataclasses import dataclass


def _int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, default))
    except ValueError:
        return default


def _bool(name: str, default: bool = False) -> bool:
    return os.environ.get(name, 'true' if default else 'false').strip().lower() in {'1', 'true', 'yes'}


@dataclass(frozen=True)
class Settings:
    token: str
    adapter: str
    entrypoint: str
    model_name: str
    license_confirmed: bool
    max_upload_bytes: int
    min_width: int
    min_height: int

    @classmethod
    def from_env(cls) -> 'Settings':
        return cls(
            token=os.environ.get('WORKER_TOKEN', ''),
            adapter=os.environ.get('MODEL_ADAPTER', 'none').strip().lower(),
            entrypoint=os.environ.get('MODEL_ENTRYPOINT', '').strip(),
            model_name=os.environ.get('MODEL_NAME', '').strip(),
            license_confirmed=_bool('MODEL_LICENSE_CONFIRMED'),
            max_upload_bytes=_int('MAX_UPLOAD_MB', 12) * 1024 * 1024,
            min_width=_int('MIN_WIDTH', 480),
            min_height=_int('MIN_HEIGHT', 640),
        )
