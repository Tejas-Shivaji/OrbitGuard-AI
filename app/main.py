"""OrbitGuard Streamlit entry point."""
import sys
from pathlib import Path
import streamlit as st

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

st.set_page_config(page_title="OrbitGuard AI", layout="wide", initial_sidebar_state="collapsed")
st.markdown("""<style>
.block-container {padding:3.8rem clamp(1rem,3vw,3rem) 2rem;max-width:1600px}
[data-testid="stMetricValue"] {font-variant-numeric:tabular-nums;font-size:clamp(1.1rem,2vw,1.65rem)}
[data-testid="stMetric"] {border-top:2px solid #419cbb;padding:.65rem .8rem;
background:rgba(73,151,191,.07);border-radius:5px}
</style>""", unsafe_allow_html=True)

view = st.radio("Workspace", ["3D cockpit", "Detailed analysis"], horizontal=True,
                label_visibility="collapsed")
if view == "3D cockpit":
    from src.cockpit import show_cockpit
    show_cockpit()
else:
    from src.analysis_view import render
    render()
