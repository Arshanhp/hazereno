"""Export a locally obtained, trusted EdgeFace checkpoint to a checked ONNX file."""
import argparse
import sys
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True, help="Local checkout of otroshi/edgeface")
    parser.add_argument("--checkpoint", type=Path, required=True)
    parser.add_argument("--variant", choices=["edgeface_xs_gamma_06", "edgeface_xxs"], required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()

    if args.output.exists():
        parser.error("Output already exists. Choose a new path.")
    sys.path.insert(0, str(args.source.resolve()))
    import torch
    import onnx
    import onnxruntime as ort
    import numpy as np
    from backbones import get_model

    model = get_model(args.variant)
    model.load_state_dict(torch.load(args.checkpoint, map_location="cpu", weights_only=True))
    model.eval()
    sample = torch.linspace(-1, 1, 3 * 112 * 112).reshape(1, 3, 112, 112)
    with torch.no_grad():
        expected = model(sample).numpy()
        if expected.shape != (1, 512):
            raise ValueError(f"Unexpected output shape {expected.shape}")
        args.output.parent.mkdir(parents=True, exist_ok=True)
        torch.onnx.export(model, sample, str(args.output), input_names=["input"],
                          output_names=["embedding"], opset_version=17, dynamo=False)
    onnx.checker.check_model(str(args.output))
    session = ort.InferenceSession(str(args.output), providers=["CPUExecutionProvider"])
    actual = session.run(None, {"input": sample.numpy()})[0]
    np.testing.assert_allclose(actual, expected, rtol=1e-3, atol=1e-4)
    print(f"Verified ONNX export: {args.output}")


if __name__ == "__main__":
    main()
