from pathlib import Path

import src.data.tle_downloader as downloader
import pytest


PROJECT_ROOT = Path(__file__).resolve().parents[1]


@pytest.mark.parametrize("failure", ["offline", "older", "invalid"])
def test_refresh_keeps_better_cache(tmp_path, monkeypatch, failure):
    path = tmp_path / "cache.txt"
    path.write_bytes((PROJECT_ROOT / "data/tle_cache.txt").read_bytes())
    before = path.read_bytes()
    original = downloader._load_cache(path)[25544]
    candidate = dict(original)
    epoch = "20001.00000000" if failure == "older" else "invalid       "
    line = candidate["line1"]
    candidate["line1"] = line[:18] + epoch + line[32:]
    monkeypatch.setattr(downloader, "_retrieve_tle",
                        lambda _: None if failure == "offline" else candidate)
    result, = downloader.download_satellites([25544], cache_path=path, refresh=True)
    assert result["tle_source_status"] == "CACHED"
    assert result["line1"] == original["line1"]
    assert path.read_bytes() == before


def test_cached_startup_does_not_make_network_requests(tmp_path, monkeypatch):
    source_cache = PROJECT_ROOT / "data" / "tle_cache.txt"
    test_cache = tmp_path / "tle_cache.txt"
    test_cache.write_text(source_cache.read_text(encoding="utf-8"), encoding="utf-8")

    def unexpected_network_call(_norad_id):
        raise AssertionError("Cached startup should not request network TLEs")

    monkeypatch.setattr(downloader, "_retrieve_tle", unexpected_network_call)

    satellites = downloader.download_satellites(
        target_ids=[25544],
        cache_path=str(test_cache),
        refresh=False,
    )

    assert len(satellites) == 1
    assert satellites[0]["norad_id"] == 25544
    assert satellites[0]["tle_source_status"] == "CACHED"


def test_tle_parser_rejects_wrong_norad_id():
    cache_lines = (PROJECT_ROOT / "data" / "tle_cache.txt").read_text(encoding="utf-8").splitlines()
    line1 = cache_lines[2]
    line2 = cache_lines[3]

    assert downloader._parse_tle_text(
        f"ISS (ZARYA)\n{line1}\n{line2}",
        expected_norad_id=99999,
    ) is None


def test_refresh_preserves_order_and_unrelated_records(tmp_path, monkeypatch):
    path = tmp_path / "cache.txt"
    path.write_bytes((PROJECT_ROOT / "data/tle_cache.txt").read_bytes())
    records = downloader._load_cache(path)
    ids = list(reversed(sorted(records)))[:4]

    def fetch(key):
        return downloader._fresh_record(records[key], "fixture", "ok", "now")

    monkeypatch.setattr(downloader, "_retrieve_tle", fetch)
    result = downloader.download_satellites(ids, cache_path=path, refresh=True)
    assert [r["norad_id"] for r in result] == ids
    assert downloader._load_cache(path) == records
    assert list(tmp_path.iterdir()) == [path]
