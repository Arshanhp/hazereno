"""Deployment checks for the active recognition model and optional integrity pin."""
import hashlib
import re
from pathlib import Path

import config
from services.face_models import model_contract


def active_asset() -> Path:
    return Path(config.FACE_MODEL_DIR) / model_contract(config.FACE_MODEL_ID)["file"]


def verify_model_pin() -> None:
    model_contract(config.FACE_MODEL_ID)
    pin = config.FACE_MODEL_SHA256
    if not pin:
        return
    if not re.fullmatch(r"[0-9a-f]{64}", pin):
        raise ValueError("FACE_MODEL_SHA256 must be a SHA-256 hex digest")
    digest = hashlib.sha256()
    with active_asset().open("rb") as asset:
        for block in iter(lambda: asset.read(1024 * 1024), b""):
            digest.update(block)
    if digest.hexdigest() != pin:
        raise ValueError("Active face model SHA-256 does not match FACE_MODEL_SHA256")
