"""Optional trajectory inspector. Loaded only for the Orbits view."""
import os
import math
from datetime import timedelta
import numpy as np
import plotly.graph_objects as go
import streamlit as st
from PIL import Image
from src.orbit.propagation import get_satellite_position

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

EARTH_RADIUS_KM = 6371.0
TEXTURE_PATH = os.path.join(PROJECT_ROOT, "data", "earth_texture.jpg")


@st.cache_data
def load_earth_texture(texture_path, width=300, height=150):
    image = Image.open(texture_path).convert("RGB")
    image = image.resize((width, height), Image.Resampling.LANCZOS)

    quantized = image.quantize(
        colors=256,
        method=Image.Quantize.MEDIANCUT,
    )

    color_indices = np.array(quantized, dtype=np.uint8)
    palette = quantized.getpalette()

    colorscale = []
    for i in range(256):
        r = palette[i * 3]
        g = palette[i * 3 + 1]
        b = palette[i * 3 + 2]
        colorscale.append([i / 255, f"rgb({r},{g},{b})"])

    return color_indices, colorscale


def calculate_altitude(position):
    radius = math.sqrt(
        position["x_km"] ** 2
        + position["y_km"] ** 2
        + position["z_km"] ** 2
    )
    return radius - EARTH_RADIUS_KM


def calculate_trajectory(satellite, start_time, duration_hours, points=120):
    times = np.linspace(0, duration_hours * 3600, points)

    x, y, z = [], [], []

    for seconds in times:
        current_time = start_time + timedelta(seconds=float(seconds))

        position = get_satellite_position(
            satellite["name"],
            satellite["line1"],
            satellite["line2"],
            current_time,
        )

        x.append(position["x_km"])
        y.append(position["y_km"])
        z.append(position["z_km"])

    return np.array(x), np.array(y), np.array(z)


def create_earth(rotation_degrees=0.0):
    """Create a textured Earth with a controllable visual rotation."""

    rotation = np.deg2rad(rotation_degrees)

    def rotate_xy(x_values, y_values):
        rotated_x = (
            x_values * np.cos(rotation)
            - y_values * np.sin(rotation)
        )
        rotated_y = (
            x_values * np.sin(rotation)
            + y_values * np.cos(rotation)
        )
        return rotated_x, rotated_y

    if not os.path.exists(TEXTURE_PATH):
        latitude = np.linspace(-np.pi / 2, np.pi / 2, 60)
        longitude = np.linspace(-np.pi, np.pi, 120)
        x = (
            EARTH_RADIUS_KM
            * np.cos(latitude)[:, None]
            * np.cos(longitude)[None, :]
        )
        y = (
            EARTH_RADIUS_KM
            * np.cos(latitude)[:, None]
            * np.sin(longitude)[None, :]
        )
        z = (
            EARTH_RADIUS_KM
            * np.sin(latitude)[:, None]
            * np.ones((1, len(longitude)))
        )
        x, y = rotate_xy(x, y)

        return go.Surface(
            x=x, y=y, z=z,
            colorscale="Earth",
            showscale=False,
            hoverinfo="skip",
            name="Earth",
            lighting=dict(
                ambient=0.42,
                diffuse=0.85,
                specular=0.28,
                roughness=0.62,
            ),
            lightposition=dict(x=10000, y=5000, z=10000),
        )

    try:
        texture, colorscale = load_earth_texture(
            TEXTURE_PATH,
            width=112,
            height=56,
        )
    except Exception:
        latitude = np.linspace(-np.pi / 2, np.pi / 2, 60)
        longitude = np.linspace(-np.pi, np.pi, 120)
        x = (
            EARTH_RADIUS_KM
            * np.cos(latitude)[:, None]
            * np.cos(longitude)[None, :]
        )
        y = (
            EARTH_RADIUS_KM
            * np.cos(latitude)[:, None]
            * np.sin(longitude)[None, :]
        )
        z = (
            EARTH_RADIUS_KM
            * np.sin(latitude)[:, None]
            * np.ones((1, len(longitude)))
        )
        x, y = rotate_xy(x, y)

        return go.Surface(
            x=x, y=y, z=z,
            colorscale="Earth",
            showscale=False,
            hoverinfo="skip",
            name="Earth",
            lighting=dict(
                ambient=0.42,
                diffuse=0.85,
                specular=0.28,
                roughness=0.62,
            ),
            lightposition=dict(x=10000, y=5000, z=10000),
        )

    height, width = texture.shape
    latitude = np.linspace(np.pi / 2, -np.pi / 2, height)
    longitude = np.linspace(-np.pi, np.pi, width)

    x = (
        EARTH_RADIUS_KM
        * np.cos(latitude)[:, None]
        * np.cos(longitude)[None, :]
    )
    y = (
        EARTH_RADIUS_KM
        * np.cos(latitude)[:, None]
        * np.sin(longitude)[None, :]
    )
    z = (
        EARTH_RADIUS_KM
        * np.sin(latitude)[:, None]
        * np.ones((1, width))
    )
    x, y = rotate_xy(x, y)

    return go.Surface(
        x=x,
        y=y,
        z=z,
        surfacecolor=texture,
        colorscale=colorscale,
        cmin=0,
        cmax=255,
        showscale=False,
        hoverinfo="skip",
        name="Earth",
        lighting=dict(
            ambient=0.40,
            diffuse=0.86,
            specular=0.30,
            roughness=0.60,
        ),
        lightposition=dict(x=10000, y=5000, z=10000),
    )


def create_atmosphere():
    radius = EARTH_RADIUS_KM * 1.028
    latitude = np.linspace(np.pi / 2, -np.pi / 2, 24)
    longitude = np.linspace(-np.pi, np.pi, 48)

    x = (
        radius
        * np.cos(latitude)[:, None]
        * np.cos(longitude)[None, :]
    )
    y = (
        radius
        * np.cos(latitude)[:, None]
        * np.sin(longitude)[None, :]
    )
    z = (
        radius
        * np.sin(latitude)[:, None]
        * np.ones((1, len(longitude)))
    )

    return go.Surface(
        x=x, y=y, z=z,
        colorscale=[
            [0, "rgb(70,150,255)"],
            [1, "rgb(130,210,255)"],
        ],
        opacity=0.09,
        showscale=False,
        hoverinfo="skip",
        name="Atmosphere",
        lighting=dict(
            ambient=0.82,
            diffuse=0.20,
            specular=0.48,
        ),
    )


def propagate_visualization_positions(
    satellites_for_view,
    frame_time,
):
    """Propagate satellites for the animated visualization."""

    frame_positions = []

    for satellite in satellites_for_view:
        try:
            position = get_satellite_position(
                satellite["name"],
                satellite["line1"],
                satellite["line2"],
                frame_time,
            )
            position["altitude_km"] = calculate_altitude(position)
            frame_positions.append(position)
        except Exception:
            continue

    return frame_positions


def create_spacecraft_traces(position, is_focus=False):
    """
    Create an exaggerated spacecraft glyph for visual clarity.

    This is a visualization symbol, not the physical size or attitude
    of the actual spacecraft.
    """

    x = position["x_km"]
    y = position["y_km"]
    z = position["z_km"]

    scale = max(
        250.0,
        min(
            900.0,
            math.sqrt(x * x + y * y + z * z) * 0.025,
        ),
    )

    body = scale * (0.38 if is_focus else 0.28)
    panel = scale * (1.25 if is_focus else 1.0)
    antenna = scale * (0.90 if is_focus else 0.70)

    body_trace = go.Scatter3d(
        x=[x - body, x + body],
        y=[y, y],
        z=[z, z],
        mode="lines+markers",
        line=dict(
            color="#22D3EE" if is_focus else None,
            width=8 if is_focus else 5,
        ),
        marker=dict(
            size=11 if is_focus else 7,
            symbol="diamond",
            color="#E6FCFF" if is_focus else None,
        ),
        name=(
            f" {position['name']} spacecraft"
            if is_focus
            else f"{position['name']} spacecraft"
        ),
        hovertemplate=(
            f"<b>{position['name']}</b>"
            "<br>Spacecraft marker"
            f"<br>Altitude: {position['altitude_km']:,.1f} km"
            "<extra></extra>"
        ),
        showlegend=True,
    )

    panels_trace = go.Scatter3d(
        x=[
            x - panel, x + panel, None,
            x - panel, x + panel,
        ],
        y=[y, y, None, y, y],
        z=[
            z - scale * 0.18,
            z + scale * 0.18,
            None,
            z + scale * 0.18,
            z - scale * 0.18,
        ],
        mode="lines",
        line=dict(
            color="#22D3EE" if is_focus else None,
            width=6 if is_focus else 3,
        ),
        hoverinfo="skip",
        showlegend=False,
    )

    antenna_trace = go.Scatter3d(
        x=[x, x],
        y=[y, y],
        z=[z, z + antenna],
        mode="lines+markers",
        line=dict(
            color="#22D3EE" if is_focus else None,
            width=5 if is_focus else 2,
        ),
        marker=dict(
            size=6 if is_focus else 5,
            symbol="circle",
            color="#E6FCFF" if is_focus else None,
        ),
        hoverinfo="skip",
        showlegend=False,
    )

    return [
        body_trace,
        panels_trace,
        antenna_trace,
    ]



def render(selected_objects, positions, calculation_time):
    positions = [dict(p, altitude_km=calculate_altitude(p)) for p in positions]
    view_mode = st.selectbox(
        " 3D View Mode",
        [
            "Earth Focus (LEO)",
            "Full Orbital Context",
            "GEO Focus",
        ],
        index=0,
    )

    trajectory_duration = st.slider(
        " Trajectory Duration (hours)",
        min_value=1,
        max_value=24,
        value=6,
    )
    def matches_view_mode(position):
        altitude = position["altitude_km"]

        if view_mode == "Earth Focus (LEO)":
            return altitude < 2000
        if view_mode == "GEO Focus":
            return altitude > 30000

        # Full Orbital Context
        return True


    display_positions = [
        position
        for position in positions
        if matches_view_mode(position)
    ]

    display_names = [
        position["name"]
        for position in display_positions
    ]

    # The focus selector only offers satellites that are actually visible
    # after the selected-satellite, Indian-watchlist, and view-mode filters.
    focus_options = ["Automatic"] + display_names
    if st.session_state.get("orbitguard_focus_satellite") not in focus_options:
        st.session_state["orbitguard_focus_satellite"] = "Automatic"

    focus_satellite_name = st.selectbox(
        " Focus Satellite",
        focus_options,
        index=0,
        key="orbitguard_focus_satellite",
        help="Select a currently visible satellite to emphasize its orbit and marker.",
    )

    # ============================================================
    # 3D ORBITAL ENVIRONMENT
    # ============================================================


    if not display_positions:
        st.info("No satellites in this view. Try Full Orbital Context.")
        return

    viz1, viz2, viz3 = st.columns(3)

    with viz1:
        animation_enabled = st.checkbox(
            " Enable orbital animation",
            value=False,
            key="orbitguard_animation_enabled",
        )

    with viz2:
        animation_frames = st.slider(
            "Animation Frames",
            min_value=24,
            max_value=60,
            value=36,
            step=12,
            key="orbitguard_animation_frames",
        )

    with viz3:
        simulation_step_seconds = st.slider(
            "Simulation Step",
            min_value=2,
            max_value=30,
            value=5,
            step=1,
            key="orbitguard_simulation_step",
            help="Smaller values produce smoother orbital motion.",
        )

    visible_satellites = [
        satellite
        for satellite in selected_objects
        if satellite["name"] in display_names
    ]

    fig = go.Figure()

    fig.add_trace(create_earth(0.0))
    fig.add_trace(create_atmosphere())

    # Static orbital trails.
    for satellite in visible_satellites:
        try:
            x, y, z = calculate_trajectory(
                satellite,
                calculation_time,
                trajectory_duration,
                points=160,
            )

            is_focus = (
                focus_satellite_name != "Automatic"
                and satellite["name"] == focus_satellite_name
            )

            # Draw a soft halo first so the crisp focus orbit remains visible
            # above it. Both traces use the same cyan hue.
            if is_focus:
                fig.add_trace(
                    go.Scatter3d(
                        x=x,
                        y=y,
                        z=z,
                        mode="lines",
                        line=dict(color="#22D3EE", width=20),
                        opacity=0.16,
                        name=f"{satellite['name']} orbit glow",
                        hoverinfo="skip",
                        showlegend=False,
                    )
                )

            fig.add_trace(
                go.Scatter3d(
                    x=x,
                    y=y,
                    z=z,
                    mode="lines",
                    line=dict(
                        color="#22D3EE" if is_focus else None,
                        width=8 if is_focus else 3,
                    ),
                    opacity=1.0 if is_focus else 0.48,
                    name=(
                        f" {satellite['name']} orbit"
                        if is_focus
                        else f"{satellite['name']} orbit"
                    ),
                    hovertemplate=(
                        "<b>%{fullData.name}</b>"
                        "<br>X: %{x:.1f} km"
                        "<br>Y: %{y:.1f} km"
                        "<br>Z: %{z:.1f} km"
                        "<extra></extra>"
                    ),
                )
            )
        except Exception as error:
            st.warning(
                f"Trajectory failed for {satellite['name']}: {error}"
            )

    # These positions were already propagated above for the position summary.
    # Reuse them for spacecraft markers instead of running SGP4 a second time.
    current_positions = display_positions

    dynamic_trace_indices = []

    for position in current_positions:
        is_focus = (
            focus_satellite_name != "Automatic"
            and position["name"] == focus_satellite_name
        )

        for trace in create_spacecraft_traces(
            position,
            is_focus=is_focus,
        ):
            dynamic_trace_indices.append(len(fig.data))
            fig.add_trace(trace)

    if animation_enabled and visible_satellites:
        frame_list = []

        # Use the visible slider value for the simulation time between frames.
        for frame_index in range(animation_frames):
            frame_seconds = frame_index * simulation_step_seconds
            frame_time = calculation_time + timedelta(
                seconds=frame_seconds
            )

            frame_positions = propagate_visualization_positions(
                visible_satellites,
                frame_time,
            )

            frame_data = []
            frame_spacecraft_count = 0

            for position in frame_positions:
                is_focus = (
                    focus_satellite_name != "Automatic"
                    and position["name"] == focus_satellite_name
                )

                spacecraft = create_spacecraft_traces(
                    position,
                    is_focus=is_focus,
                )

                frame_data.extend(spacecraft)
                frame_spacecraft_count += len(spacecraft)

            if frame_spacecraft_count == len(dynamic_trace_indices):
                frame_list.append(
                    go.Frame(
                        data=frame_data,
                        traces=dynamic_trace_indices,
                        name=f"orbit_frame_{frame_index}",
                    )
                )

        fig.frames = frame_list

        fig.update_layout(
            updatemenus=[
                dict(
                    type="buttons",
                    showactive=False,
                    x=0.015,
                    y=0.02,
                    xanchor="left",
                    yanchor="bottom",
                    buttons=[
                        dict(
                            label=" Play",
                            method="animate",
                            args=[
                                None,
                                {
                                    "frame": {
                                        "duration": 200,
                                        "redraw": True,
                                    },
                                    "transition": {
                                        "duration": 0,
                                    },
                                    "fromcurrent": False,
                                    "mode": "immediate",
                                },
                            ],
                        ),
                        dict(
                            label=" Pause",
                            method="animate",
                            args=[
                                [None],
                                {
                                    "frame": {
                                        "duration": 0,
                                        "redraw": False,
                                    },
                                    "transition": {
                                        "duration": 0,
                                    },
                                    "mode": "immediate",
                                },
                            ],
                        ),
                    ],
                )
            ]
        )

    fig.update_layout(
        height=550,
        margin=dict(l=0, r=0, t=0, b=0),
        paper_bgcolor="#02040a",
        plot_bgcolor="#02040a",
        scene=dict(
            bgcolor="#02040a",
            xaxis=dict(
                title="",
                showbackground=False,
                showgrid=False,
                zeroline=False,
                showticklabels=False,
                showspikes=False,
            ),
            yaxis=dict(
                title="",
                showbackground=False,
                showgrid=False,
                zeroline=False,
                showticklabels=False,
                showspikes=False,
            ),
            zaxis=dict(
                title="",
                showbackground=False,
                showgrid=False,
                zeroline=False,
                showticklabels=False,
                showspikes=False,
            ),
            aspectmode="data",
            camera=dict(
                eye=dict(x=1.55, y=1.55, z=1.15),
                center=dict(x=0, y=0, z=0),
                up=dict(x=0, y=0, z=1),
                projection=dict(type="perspective"),
            ),
            dragmode="orbit",
            uirevision="orbitguard",
        ),
        legend=dict(
            bgcolor="rgba(5,8,15,0.84)",
            bordercolor="rgba(255,255,255,0.12)",
            borderwidth=1,
            font=dict(size=10),
        ),
    )

    st.plotly_chart(
        fig,
        theme=None,
        width="stretch",
        key="orbitguard_3d_environment",
    )

    focus_label = (
        focus_satellite_name
        if focus_satellite_name != "Automatic"
        else "Automatic"
    )

    st.caption(
        f"SGP4 visualization epoch: "
        f"{calculation_time.strftime('%Y-%m-%d %H:%M:%S UTC')} "
        f"• View: {view_mode} "
        f"• Focus: {focus_label} "
        f"• Showing {len(current_positions)} of "
        f"{len(selected_objects)} selected satellites "
        f"• Simulation step: {simulation_step_seconds}s"
    )
