import pytest

from services.face_models import MODELS, model_contract


@pytest.mark.parametrize("name", list(MODELS))
def test_model_contract(name):
    from services.face_recognition import dimensions_for, compare_samples
    contract = model_contract(name)
    assert dimensions_for(name) == contract["dimensions"]
    vector = [1.0] + [0.0] * (contract["dimensions"] - 1)
    score, _ = compare_samples(name, len(vector), [vector], name, vector)
    assert score == pytest.approx(1.0)


def test_models_cannot_be_mixed():
    from services.face_recognition import compare_samples, FaceModelMismatch
    names = list(MODELS)
    with pytest.raises(FaceModelMismatch):
        compare_samples(names[0], 512, [[1.0] * 512], names[2], [1.0] * 512)
    with pytest.raises(ValueError):
        model_contract("unknown")
