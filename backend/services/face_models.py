"""Versioned contracts for aligned RGB NCHW ONNX recognition models."""

MODELS = {
    "arcface-mobilefacenet-w600k-v1": {
        "label": "InsightFace Buffalo S/SC · MobileFaceNet", "file": "w600k_mbf.onnx",
        "dimensions": 512, "normalization": "arcface", "threshold": 0.40,
    },
    "sface-2021dec-int8-v1": {
        "label": "SFace 2021dec INT8", "file": "sface_2021dec_int8.onnx",
        "dimensions": 128, "normalization": "rgb255", "threshold": 0.363,
    },
    "edgeface-xs-gamma06-v1": {
        "label": "EdgeFace XS gamma 0.6", "file": "edgeface_xs_gamma_06.onnx",
        "dimensions": 512, "normalization": "arcface", "threshold": 0.40,
    },
    "edgeface-xxs-v1": {
        "label": "EdgeFace XXS", "file": "edgeface_xxs.onnx",
        "dimensions": 512, "normalization": "arcface", "threshold": 0.40,
    },
}


def model_contract(model_name: str) -> dict:
    """Return a copy so callers cannot mutate the registry."""
    try:
        return dict(MODELS[model_name])
    except KeyError as exc:
        raise ValueError("مدل چهره پشتیبانی نمی‌شود.") from exc
