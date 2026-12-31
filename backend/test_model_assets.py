import hashlib

import pytest

def test_model_pin(monkeypatch, tmp_path):
    import config
    from services.model_assets import active_asset, verify_model_pin
    monkeypatch.setattr(config, "FACE_MODEL_DIR", str(tmp_path))
    monkeypatch.setattr(config, "FACE_MODEL_ID", "sface-2021dec-int8-v1")
    active_asset().write_bytes(b"test model")
    monkeypatch.setattr(config, "FACE_MODEL_SHA256", hashlib.sha256(b"test model").hexdigest())
    verify_model_pin()
    monkeypatch.setattr(config, "FACE_MODEL_SHA256", "0" * 64)
    with pytest.raises(ValueError, match="does not match"):
        verify_model_pin()
    monkeypatch.setattr(config, "FACE_MODEL_SHA256", "invalid")
    with pytest.raises(ValueError, match="hex digest"):
        verify_model_pin()
