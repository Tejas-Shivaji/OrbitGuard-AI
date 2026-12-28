from datetime import datetime, timezone

from streamlit.testing.v1 import AppTest

from src import analysis_view
from src.data.tle_downloader import download_satellites
from src.risk.conjunction import find_closest_approach


def test_shared_samples_match_independent_pair(monkeypatch):
    records = download_satellites()[:3]
    start = datetime.now(timezone.utc)
    original = analysis_view.get_satellite_position
    calls = []

    def track(*args):
        calls.append(args[0])
        return original(*args)

    monkeypatch.setattr(analysis_view, "get_satellite_position", track)
    run = analysis_view.scan(records, start, 30, 30)
    assert len(calls) == 3 * 61
    pair = find_closest_approach(records[0], records[1], start, 30, 30)
    assert any(all(r[k] == v for k, v in pair.items()) for r in run["pairs"])
    records[2]["line1"] = ""
    partial = analysis_view.scan(records, start, 30, 30)
    assert len(partial["pairs"]) == 1
    assert partial["audit"]["screening_integrity"] == "PARTIAL"


def test_analysis_navigation(tmp_path, monkeypatch):
    monkeypatch.setattr(analysis_view, "AUDIT", tmp_path / "audit.jsonl")
    app = AppTest.from_file("../app/main.py", default_timeout=90).run()
    app.radio[0].set_value("Detailed analysis").run()
    assert not app.exception and not app.error
    stamp = app.session_state["analysis_run"]["epoch"]
    assert stamp.isoformat() == app.session_state["orbital_snapshot"]["epoch"]
    assert len(app.session_state["analysis_run"]["pairs"]) == 28
    pair = app.selectbox[-1].options[1]
    app.selectbox[-1].select(pair).run()
    for view in ["Satellites", "Data quality", "History", "Orbits", "Pairs"]:
        app.segmented_control[0].set_value(view).run()
        assert not app.exception and not app.error, view
        if view == "Orbits":
            app.checkbox[-1].check().run()
            assert not app.exception
        assert stamp == app.session_state["analysis_run"]["epoch"]
    assert app.selectbox[-1].value == pair
    assert len(analysis_view.AUDIT.read_text().splitlines()) == 1
    app.multiselect[0].set_value([])
    app.button[-1].click().run()
    assert not app.exception and not app.session_state["analysis_run"]["pairs"]
    app.radio[0].set_value("3D cockpit").run()
    app.radio[0].set_value("Detailed analysis").run()
    assert not app.multiselect[0].value and not app.exception
