"""Build the Streamlit cockpit from the same SGP4 results as the analysis view."""
from datetime import datetime, timedelta, timezone
from pathlib import Path
from math import hypot
from collections import Counter

from src.data.tle_downloader import download_satellites
from src.orbit.propagation import get_satellite_position
from src.risk.conjunction import screen_all_pairs, calculate_distance
from src.risk.intelligence import analyze_conjunction
from src.risk.indian_assets import is_indian_asset
from src.risk.tle_health import build_satellite_health

ROOT = Path(__file__).resolve().parents[1]


def snapshot(refresh=False):
    records = download_satellites(refresh=refresh)
    epoch = datetime.now(timezone.utc)
    usable, sats, tracks, missing = [], [], {}, []
    for record in records:
        name = record["name"]
        if record.get("tle_source_status") == "UNAVAILABLE":
            missing.append(name)
            continue
        try:
            track = [get_satellite_position(name, record["line1"], record["line2"],
                     epoch + timedelta(minutes=m)) for m in range(181)]
        except (RuntimeError, ValueError, KeyError):
            missing.append(name)
            continue
        health = build_satellite_health(record, True, epoch)
        points = [[p["x_km"], p["z_km"], -p["y_km"]] for p in track]
        alt = hypot(*points[0]) - 6371
        sats.append(dict(name=name, noradId=str(record["norad_id"]), points=points,
                         alt=alt, regime="GEO" if alt > 30000 else "LEO",
                         indian=is_indian_asset(record), isDebris=" DEB" in name,
                         tleAgeHours=health["tle_age_hours"], tleStatus=health["tle_status"],
                         operator=record.get("tle_source_status", "Unknown"), mission=name))
        tracks[name] = track
        usable.append(record)
    if len(usable) < 2:
        raise ValueError("At least two usable satellites are required.")
    pairs = []
    for result in screen_all_pairs(usable, start_time=epoch, tracks=tracks):
        r = analyze_conjunction(result)
        a, b = r["satellite_a"], r["satellite_b"]
        pairs.append(dict(id=f"pair-{len(pairs)+1}", satA=a, satB=b,
                     minSep=r["minimum_distance_km"], relVel=r["relative_velocity_km_s"],
                     tcaMin=r["time_to_tca_minutes"], risk=r["risk_level"],
                     scoreValue=r["screening_score"], scoreLabel=r["attention_band"],
                     indian=r["indian_asset_involved"], explanation=r["mission_context_explanation"],
                     factors=[dict(tone="primary", text=t) for t in r["explanation_reasons"]],
                     curve=[calculate_distance(x, y) for x, y in zip(tracks[a], tracks[b])]))
    counts = Counter(p["risk"].lower() for p in pairs)
    sources = Counter(r["tle_source_status"] for r in records)
    return dict(records=records, epoch=epoch.isoformat(), sats=sats, pairs=pairs, missing=missing,
                downloaded=sources["FRESH"], cached=sources["CACHED"], refreshed=refresh,
                distribution=dict(totalPairs=len(pairs), **{k: counts[k] for k in
                                  ("critical", "elevated", "watch", "nominal")}))


def show_cockpit():
    import streamlit as st
    from streamlit.components.v1 import declare_component

    st.markdown("<style>.block-container{padding:3.6rem 1rem 0;max-width:none}</style>",
                unsafe_allow_html=True)
    component = declare_component("orbitguard", path=str(ROOT / "cockpit/dist"))
    state = st.session_state
    if "orbital_snapshot" not in state:
        try:
            with st.spinner("Propagating the catalogue and screening pairs…"):
                state.orbital_snapshot = snapshot(state.pop("refresh_catalogue", False))
        except Exception as exc:
            st.error(f"Screening unavailable: {exc}")
            if st.button("Retry with refreshed elements"):
                state.refresh_catalogue = True
                st.rerun()
            return
    data = state.orbital_snapshot
    if data["missing"]:
        st.warning("Unavailable: " + ", ".join(data["missing"]))
    ages = [s["tleAgeHours"] for s in data["sats"] if s["tleAgeHours"] is not None]
    oldest = max(ages, default=0)
    age = f"{oldest:.1f} hours" if oldest < 48 else f"{oldest / 24:.1f} days"
    if len(ages) != len(data["sats"]):
        age = "unknown"
    if data["refreshed"] and data["cached"]:
        st.warning(f"Refresh kept {data['cached']} cached records because newer data was unavailable.")
    if oldest >= 168 or age == "unknown":
        st.warning("Some orbital elements are old or undated. Refresh TLE before interpreting the replay.")
    st.caption(f"SGP4 replay · {data['epoch'][:19].replace('T', ' ')} UTC · "
               f"{data['downloaded']} downloaded · {data['cached']} cached · oldest elements {age} · "
               "illustrative Earth orientation and compressed radii · 60-second samples · educational use only")
    action = component(payload={k: v for k, v in data.items() if k != "records"}, key="screen-" + data["epoch"], default=None)
    if action in ("refresh", "screen"):
        state.refresh_catalogue = action == "refresh"
        del state.orbital_snapshot
        st.rerun()
