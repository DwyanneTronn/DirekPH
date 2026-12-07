"""Load worker/.env, then the repo's .env, before direk.ai reads its settings at import time."""
import os
from pathlib import Path


def load():
    for env in (Path(__file__).parent / ".env", Path(__file__).parent.parent / ".env"):
        if not env.exists():
            continue
        for line in env.read_text().splitlines():
            if "=" in line and not line.strip().startswith("#"):
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"'))
