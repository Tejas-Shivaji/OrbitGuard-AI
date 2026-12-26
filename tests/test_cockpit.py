import pytest

from src.cockpit import snapshot


def test_replay_matches_screening():
    data = snapshot()
    n = len(data["sats"])
    assert data["distribution"]["totalPairs"] == len(data["pairs"]) == n * (n-1) // 2
    assert all(len(s["points"]) == 181 for s in data["sats"])
    for pair in data["pairs"]:
        assert len(pair["curve"]) == 181
        assert min(pair["curve"]) == pytest.approx(pair["minSep"])
        assert pair["curve"][int(pair["tcaMin"])] == pytest.approx(pair["minSep"])
