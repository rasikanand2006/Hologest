import numpy as np

from common import (FEATURE_LENGTH, classify_rules, compute_features, one_euro, to_hand_space, to_vector)
from jitter import jitter_px, lag_ms
from study import sus_score
from tests.synth import hand


def test_one_euro_constant_and_smoothing():
    t = np.arange(200) / 30
    assert np.allclose(one_euro(np.full(200, 0.5), t, 1.0, 1.0), 0.5)
    rng = np.random.default_rng(0)
    x = 0.5 + rng.normal(0, 0.003, 200)
    y = one_euro(x, t, 1.0, 0.0)
    assert np.std(y[30:]) < 0.5 * np.std(x[30:])


def test_jitter_px():
    px = np.zeros((3, 21, 2))
    px[1, :, 0] += 3.0  # every point moves 3 px in x, then back
    assert np.isclose(jitter_px(px), 3.0)


def test_lag_recovers_known_shift():
    t = np.arange(300) / 30
    raw = np.zeros((300, 21, 2))
    raw[..., 0] = np.sin(2 * np.pi * 0.5 * t)[:, None]
    shifted = np.zeros_like(raw)
    shifted[..., 0] = np.sin(2 * np.pi * 0.5 * (t - 0.040))[:, None]
    assert abs(lag_ms(t, raw, shifted) - 40) <= 1


def test_sus_score():
    assert sus_score([5, 1] * 5) == 100
    assert sus_score([3] * 10) == 50


def test_rules_on_python_synthetic_hands():
    feat = lambda **k: compute_features([0.0], [to_hand_space(hand(**k), 4 / 3)])
    assert classify_rules(feat(spread_deg=3)) == "open_palm"
    assert classify_rules(feat(spread_deg=18)) == "spread"
    assert classify_rules(feat(curled=(0, 1, 2, 3))) == "fist"
    assert classify_rules(feat(pinch=True)) == "pinch"
    assert len(to_vector(feat())) == FEATURE_LENGTH
