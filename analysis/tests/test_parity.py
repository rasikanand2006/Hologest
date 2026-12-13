"""Python and JavaScript must compute the same filter output, features and rule labels."""
import json
from pathlib import Path

import numpy as np
import pytest

from common import FILTER_DEFAULTS, classify_rules, one_euro, sequence_features, to_vector

FIX = Path(__file__).parent / "fixtures" / "js_reference.json"
pytestmark = pytest.mark.skipif(not FIX.exists(), reason="run `npm test` in web/ first to create the JS fixture")


@pytest.fixture(scope="module")
def ref():
    return json.loads(FIX.read_text())


def test_one_euro_matches_js(ref):
    r = ref["one_euro"]
    p = r["params"]
    y = one_euro(np.array(r["x"]), np.array(r["t"]), p["minCutoff"], p["beta"], p["dCutoff"])
    assert np.max(np.abs(y - np.array(r["y"]))) < 1e-12


@pytest.mark.parametrize("i", range(5))
def test_features_and_rules_match_js(ref, i):
    c = ref["cases"][i]
    feats = sequence_features(np.array(c["t"]), np.array(c["lms"]), c["aspect"], FILTER_DEFAULTS)
    py_vec = np.array([to_vector(f) for f in feats])
    assert np.max(np.abs(py_vec - np.array(c["vectors"]))) < 1e-9, c["name"]
    assert [classify_rules(f) for f in feats] == c["labels"], c["name"]
