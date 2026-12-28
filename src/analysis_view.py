"""Detailed analysis keeps a single, consistent epoch across report views."""
from collections import Counter, deque
from datetime import datetime, timedelta, timezone
from math import hypot
from pathlib import Path
import json
import time

import streamlit as st

from src.data.tle_downloader import download_satellites
from src.orbit.propagation import get_satellite_position
from src.risk.conjunction import calculate_distance, screen_all_pairs
from src.risk.indian_assets import is_indian_asset
from src.risk.mission_priority import get_mission_context
from src.risk.intelligence import analyze_conjunction
from src.risk.tle_health import build_satellite_health

AUDIT = Path(__file__).resolve().parents[1] / "data" / "screening_audit.jsonl"


def scan(records, epoch, minutes, step):
    start = time.perf_counter()
    times = [epoch + timedelta(seconds=i) for i in range(0, minutes * 60 + 1, step)]
    usable, tracks, failures = [], {}, {}
    for sat in records:
        name = sat["name"]
        try:
            if not sat.get("line1") or not sat.get("line2"):
                raise ValueError("Missing orbital elements")
            tracks[name] = [get_satellite_position(name, sat["line1"], sat["line2"], t)
                            for t in times]
        except (RuntimeError, ValueError, KeyError, OverflowError) as error:
            failures[name] = str(error)
            continue
        usable.append(sat)
    results = screen_all_pairs(usable, epoch, minutes, step, tracks=tracks)
    pairs = [analyze_conjunction(r) for r in results]
    n = len(usable)
    audit = dict(screening_start_utc=epoch.isoformat(), screening_window_minutes=minutes,
                 propagation_step_seconds=step, selected_satellites=[s["name"] for s in records],
                 propagated_count=n, expected_pairs=n*(n-1)//2, returned_pairs=len(pairs),
                 screening_integrity="PARTIAL" if failures else "COMPLETE" if pairs else "INSUFFICIENT",
                 screening_runtime_seconds=round(time.perf_counter()-start, 4),
                 non_nominal_events=sum(r["risk_level"] != "NOMINAL" for r in pairs),
                 closest_separation_km=pairs[0]["minimum_distance_km"] if pairs else None,
                 failures=failures)
    return dict(epoch=epoch, usable=usable, tracks=tracks, pairs=pairs, audit=audit)


def metrics(items):
    for col, (title, value) in zip(st.columns(len(items)), items):
        col.metric(title, value)


@st.fragment
def inspect_pair(run):
    import plotly.graph_objects as go

    events = run["pairs"]
    labels = [f"{p['satellite_a']} ↔ {p['satellite_b']}" for p in events]
    remembered = st.session_state.get("last_pair")
    if st.session_state.get("pair_select") not in labels:
        st.session_state.pair_select = remembered if remembered in labels else labels[0]
    selected = st.selectbox("Inspect a pair · nearest first", labels, key="pair_select")
    st.session_state.last_pair = selected
    pair = events[labels.index(selected)]
    tracks = run["tracks"]
    curve = [calculate_distance(a, b) for a, b in
             zip(tracks[pair["satellite_a"]], tracks[pair["satellite_b"]])]
    minutes = [i * run["audit"]["propagation_step_seconds"] / 60 for i in range(len(curve))]
    tca = pair["time_to_tca_minutes"]
    distance = pair["minimum_distance_km"]
    metrics([("Minimum separation", f"{distance:,.3f} km"),
             ("Relative speed", f"{pair['relative_velocity_km_s']:.3f} km/s"),
             ("Closest approach · UTC", pair["tca_time"].strftime("%H:%M:%S")),
             ("Screening level", pair["risk_level"])])
    fig = go.Figure(go.Scatter(x=minutes, y=curve, mode="lines", fill="tozeroy",
                    fillcolor="rgba(47,174,202,.09)", line=dict(color="#319cbd", width=2.5),
                    hovertemplate="%{x:g} min · %{y:,.3f} km<extra></extra>"))
    fig.add_scatter(x=[tca], y=[distance], mode="markers",
                    marker=dict(size=11, color="#eb9937"),
                    hovertemplate="Minimum · %{y:,.3f} km<extra></extra>")
    fig.update_layout(height=290, showlegend=False, margin=dict(l=4,r=14,t=16,b=4),
                      xaxis_title="Minutes from start", yaxis_title="Separation (km)")
    st.plotly_chart(fig, width="stretch", config={"displayModeBar": False})
    st.caption(f"Minimum at +{tca:g} min · {pair['tca_time']:%d %b %Y, %H:%M:%S UTC}")
    if tca in (0, minutes[-1]):
        st.info("The minimum falls at a window boundary. A closer pass may lie outside this scan.")
    with st.expander(f"Attention score {pair['screening_score']:.1f}/100 · {pair['attention_band']}"):
        for reason in pair["explanation_reasons"]:
            st.write("•", reason)
        st.write(pair["mission_context_explanation"])
        st.caption(f"{pair['mission_category']} · {pair['protection_watch']}")


def results(run):
    pairs = run["pairs"]
    if not pairs:
        st.info("Select at least two usable satellites in Scan settings to compare orbits.")
        return
    counts = Counter(p["risk_level"] for p in pairs)
    st.caption("   ·   ".join(f"{counts[k]} {k.lower()}" for k in
                              ("CRITICAL", "ELEVATED", "WATCH", "NOMINAL"))
               + "   |   Critical < 1 km · Elevated < 5 km · Watch < 25 km")
    inspect_pair(run)
    st.subheader("Screening queue")
    st.dataframe([{"Object A": p["satellite_a"], "Object B": p["satellite_b"],
                   "Minimum (km)": round(p["minimum_distance_km"], 3),
                   "TCA (min)": p["time_to_tca_minutes"], "Level": p["risk_level"],
                   "Speed (km/s)": round(p["relative_velocity_km_s"], 3),
                   "Score": round(p["screening_score"], 1), "Band": p["attention_band"],
                   "Indian asset": p["indian_asset_involved"], "Mission": p["mission_category"],
                   "Protection": p["protection_watch"]} for p in pairs],
                 hide_index=True, width="stretch")


def catalogue(run, records):
    st.subheader("Positions at screening epoch")
    rows = []
    for sat in run["usable"]:
        p = run["tracks"][sat["name"]][0]
        xyz = [p[f"{axis}_km"] for axis in "xyz"]
        rows.append({"Satellite": sat["name"], "NORAD": str(sat["norad_id"]),
                     "Altitude (km)": round(hypot(*xyz)-6371, 2),
                     **{f"{axis} (km)": round(v, 2) for axis, v in zip("XYZ", xyz)},
                     "Mission": get_mission_context(sat)})
    if rows:
        st.dataframe(rows, hide_index=True, width="stretch")
    st.subheader("Indian asset watchlist")
    assets = [s for s in records if is_indian_asset(s)]
    st.caption(f"{len(assets)} catalogued · {sum(p['indian_asset_involved'] for p in run['pairs'])} screened pairs involving an Indian asset")
    if assets:
        st.dataframe([{"Satellite": s["name"], "NORAD": str(s["norad_id"]),
                       "Mission": get_mission_context(s), "In scan": s in run["usable"]}
                      for s in assets], hide_index=True, width="stretch")


def history(run):
    st.subheader("Recent scans")
    try:
        with AUDIT.open(encoding="utf8") as fh:
            lines = deque(fh, maxlen=20)
    except OSError:
        lines = []
    rows = []
    for line in reversed(lines):
        try:
            r = json.loads(line)
        except ValueError:
            continue
        if isinstance(r, dict):
            rows.append({k:r.get(k) for k in ("screening_start_utc", "screening_window_minutes",
                        "propagation_step_seconds", "returned_pairs", "screening_integrity",
                        "screening_runtime_seconds", "closest_separation_km")})
    if rows:
        st.dataframe(rows, hide_index=True, width="stretch")
    st.caption("History is local to this server and may reset on redeployment.")
    with st.expander("Current scan record"):
        st.json(run["audit"])


def render():
    state = st.session_state
    cockpit = state.get("orbital_snapshot") or {}
    if "analysis_records" not in state or cockpit.get("epoch") != state.get("analysis_parent"):
        try:
            state.analysis_records = cockpit.get("records") or download_satellites()
        except OSError as error:
            st.error(f"Catalogue unavailable. {error}")
            if st.button("Retry loading catalogue"):
                st.rerun()
            return
        state.analysis_parent = cockpit.get("epoch")
        state.analysis_epoch = (datetime.fromisoformat(cockpit["epoch"]) if cockpit
                                else datetime.now(timezone.utc))
        state.pop("analysis_run", None)
    records = state.analysis_records
    title, refresh = st.columns([3, 1])
    title.subheader("Conjunction analysis")
    if refresh.button("Refresh TLE", width="stretch"):
        with st.spinner("Updating orbital elements…"):
            try:
                records = download_satellites(refresh=True)
            except OSError:
                st.warning("Refresh failed. Keeping the current catalogue.")
            else:
                state.analysis_records = records
                state.analysis_epoch = datetime.now(timezone.utc)
                state.analysis_parent = None
                state.pop("orbital_snapshot", None)
                state.pop("analysis_run", None)
                cached = sum(s["tle_source_status"] == "CACHED" for s in records)
                if cached:
                    st.warning(f"Kept {cached} cached records. Newer data was unavailable.")
    names = [s["name"] for s in records]
    previous = state.get("analysis_settings_saved", (names, 180, 60, False))
    saved_names, window, interval, only_indian = previous
    with st.expander("Scan settings", expanded=False):
        with st.form("analysis_settings"):
            selected = st.multiselect("Satellites", names, default=[n for n in saved_names if n in names])
            a, b, c = st.columns(3)
            minutes = a.slider("Window (minutes)", 30, 360, window, 30)
            step = b.selectbox("Step (seconds)", [30, 60, 120], index=[30, 60, 120].index(interval))
            indian = c.checkbox("Indian assets only", value=only_indian)
            submit = st.form_submit_button("Run screening now", type="primary")
    if submit:
        state.analysis_settings_saved = selected, minutes, step, indian
    else:
        selected, minutes, step, indian = previous
    chosen = [s for s in records if s["name"] in selected and (not indian or is_indian_asset(s))]
    if submit or "analysis_run" not in state:
        state.pop("last_pair", None)
        state.pop("pair_select", None)
        epoch = datetime.now(timezone.utc) if submit else state.analysis_epoch
        state.analysis_run = scan(chosen, epoch, minutes, step)
        if state.analysis_run["pairs"]:
            try:
                with AUDIT.open("a", encoding="utf8") as fh:
                    fh.write(json.dumps(state.analysis_run["audit"]) + "\n")
            except OSError:
                st.warning("Screening completed. The server could not save its audit log.")
    run = state.analysis_run
    audit = run["audit"]
    st.caption(f"{run['epoch']:%d %b %Y · %H:%M:%S UTC}   /   {audit['screening_window_minutes']} min   /   "
               f"{audit['propagation_step_seconds']} s samples   /   {len(run['usable'])} satellites   /   "
               f"{len(run['pairs'])} pairs   /   {audit['screening_integrity']}")
    health = [build_satellite_health(s, s in run["usable"], run["epoch"]) for s in chosen]
    if any(h["tle_status"] in ("OLD","UNKNOWN") for h in health):
        st.warning("Some orbital elements are old or undated. Refresh TLE before interpreting results.")
    for name, reason in audit["failures"].items():
        st.warning(f"Excluded {name} · {reason}")
    page = st.segmented_control("Report", ["Pairs", "Satellites", "Orbits", "Data quality", "History"],
                                default="Pairs", label_visibility="collapsed")
    if page == "Orbits":
        if run["usable"]:
            from src.orbit_view import render as orbits
            orbits(run["usable"], [t[0] for t in run["tracks"].values()], run["epoch"])
        else:
            st.info("Choose a usable satellite in Scan settings.")
    elif page == "Satellites":
        catalogue(run, records)
    elif page == "Data quality":
        metrics([("Usable", f"{len(run['usable'])} / {len(chosen)}"),
                 ("Expected pairs", audit["expected_pairs"]),
                 ("Scan time", f"{audit['screening_runtime_seconds']:.3f} s")])
        if health:
            st.dataframe([{**h, "source": s.get("tle_source"), "acquisition": s.get("tle_source_status"),
                           "retrieved": s.get("tle_retrieved_at")} for h,s in zip(health, chosen)],
                         hide_index=True, width="stretch")
        else:
            st.info("Select satellites in Scan settings.")
    elif page == "History":
        history(run)
    else:
        results(run)
    st.caption("Sampled geometric screening for education. A closer pass can occur between samples. Levels do not estimate collision probability.")
