"""Validate the input and output contract of a locally installed ONNX model."""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from services.face_models import MODELS


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", choices=MODELS)
    parser.add_argument("file", type=Path)
    args = parser.parse_args()
    import numpy as np
    import onnxruntime as ort

    session = ort.InferenceSession(str(args.file), providers=["CPUExecutionProvider"])
    inp = session.get_inputs()[0]
    if inp.type != "tensor(float)":
        raise ValueError(f"Expected float32 input, got {inp.type}")
    output = session.run(None, {inp.name: np.zeros((1, 3, 112, 112), dtype=np.float32)})[0]
    if output.size != MODELS[args.model]["dimensions"] or not np.isfinite(output).all():
        raise ValueError(f"Invalid embedding output: {output.shape}")
    print(f"Contract OK for {args.model}: {output.shape}")


if __name__ == "__main__":
    main()
