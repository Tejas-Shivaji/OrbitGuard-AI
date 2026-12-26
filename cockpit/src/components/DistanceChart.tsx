import { useState, type MouseEvent } from 'react';
import {
  sampleSeparationAtMinute,
  SCREENING_THRESHOLDS,
  type ConjunctionEvent,
} from '../data/orbitalData';

interface DistanceChartProps {
  pair: ConjunctionEvent;
  currentMinute: number;
  onScrubMinute: (minute: number) => void;
}

const CHART_W = 460;
const CHART_H = 240;
const PAD_X = 6;
const PAD_Y = 14;


function toX(minute: number): number {
  return PAD_X + (minute / 180) * (CHART_W - PAD_X * 2);
}

export function DistanceChart({ pair, currentMinute, onScrubMinute }: DistanceChartProps) {
  const [hoverMin, setHoverMin] = useState<number | null>(null);

  const MAX_DIST = Math.max(145, ...pair.curve) * 1.05;
  function toY(distKm: number): number {
  const clamped = Math.max(0, Math.min(MAX_DIST, distKm));
  return CHART_H - PAD_Y - (clamped / MAX_DIST) * (CHART_H - PAD_Y * 2);
}

  const samplePoints = pair.curve.map((dist, idx) => {
    const minute = (idx / (pair.curve.length - 1)) * 180;
    return { x: toX(minute), y: toY(dist), minute, dist };
  });

  const polylineStr = samplePoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaStr = `${samplePoints[0].x.toFixed(1)},${(CHART_H - PAD_Y).toFixed(1)} ${polylineStr} ${samplePoints[samplePoints.length - 1].x.toFixed(1)},${(CHART_H - PAD_Y).toFixed(1)}`;

  const minVal = Math.min(...pair.curve);
  const minIdx = pair.curve.indexOf(minVal);
  const tcaPoint = samplePoints[minIdx];

  const yWatch = toY(SCREENING_THRESHOLDS.watch);
  const yElev = toY(SCREENING_THRESHOLDS.elevated);
  const yCrit = toY(SCREENING_THRESHOLDS.critical);

  const activeMin = hoverMin !== null ? hoverMin : currentMinute;
  const activeDist = sampleSeparationAtMinute(pair.curve, activeMin);
  const cursorX = toX(activeMin);
  const cursorY = toY(activeDist);

  const computeMinuteFromEvent = (e: MouseEvent<SVGSVGElement>): number => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * CHART_W;
    const ratio = (relX - PAD_X) / (CHART_W - PAD_X * 2);
    return Math.max(0, Math.min(180, ratio * 180));
  };

  return (
    <div className="bg-surface-dim border border-outline-variant rounded-[8px] p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
        <span className="text-on-surface-variant">
          T+{activeMin.toFixed(1)} min
        </span>
        <span className="text-secondary">
          Sep: <strong className="text-on-surface font-semibold">{activeDist.toFixed(2)} km</strong>
        </span>
      </div>

      <svg
        viewBox={`0 0 ${CHART_W} ${CHART_H}`}
        className="w-full h-56 overflow-visible cursor-crosshair select-none"
        role="img"
        aria-label={`Separation distance versus time chart for ${pair.satA} and ${pair.satB}`}
        onMouseMove={(e) => setHoverMin(computeMinuteFromEvent(e))}
        onMouseLeave={() => setHoverMin(null)}
        onClick={(e) => onScrubMinute(computeMinuteFromEvent(e))}
      >
        <defs>
          <linearGradient id="sepAreaFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#7BD0FF" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#7BD0FF" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Subtle vertical grid guides */}
        {[0, 60, 120, 180].map((m) => (
          <line
            key={m}
            x1={toX(m)}
            y1={PAD_Y}
            x2={toX(m)}
            y2={CHART_H - PAD_Y}
            stroke="#2C3446"
            strokeWidth="1"
            strokeOpacity="0.55"
          />
        ))}

        {MAX_DIST < 200 && <>
        <line
          x1={PAD_X}
          y1={yWatch}
          x2={CHART_W - PAD_X}
          y2={yWatch}
          stroke="#38BDF8"
          strokeDasharray="4 4"
          strokeWidth="1"
        />
        <text
          x={PAD_X + 4}
          y={yWatch - 5}
          fill="#38BDF8"
          fontFamily="Geist Mono, monospace"
          fontSize="10"
        >
          WATCH 25 km
        </text>

        <line
          x1={PAD_X}
          y1={yElev}
          x2={CHART_W - PAD_X}
          y2={yElev}
          stroke="#FBBF24"
          strokeDasharray="4 4"
          strokeWidth="1"
        />
        <text
          x={PAD_X + 4}
          y={yElev - 5}
          fill="#FBBF24"
          fontFamily="Geist Mono, monospace"
          fontSize="10"
        >
          ELEVATED 5 km
        </text>

        <line
          x1={PAD_X}
          y1={yCrit}
          x2={CHART_W - PAD_X}
          y2={yCrit}
          stroke="#F87171"
          strokeDasharray="3 4"
          strokeWidth="1"
          strokeOpacity="0.7"
        />
        <text
          x={CHART_W - PAD_X - 78}
          y={yCrit - 4}
          fill="#F87171"
          fontFamily="Geist Mono, monospace"
          fontSize="9"
          opacity="0.85"
        >
          CRIT 1 km
        </text></>}

        {/* Area & Separation Curve */}
        <polygon points={areaStr} fill="url(#sepAreaFill)" />
        <polyline fill="none" stroke="#7BD0FF" strokeWidth="2.5" points={polylineStr} />

        {/* Live/Hover Scrubber Hairline */}
        <line
          x1={cursorX}
          y1={PAD_Y}
          x2={cursorX}
          y2={CHART_H - PAD_Y}
          stroke="#FFC174"
          strokeWidth="1"
          strokeOpacity="0.65"
          strokeDasharray="2 3"
        />
        <circle cx={cursorX} cy={cursorY} r="4" fill="#070A10" stroke="#7BD0FF" strokeWidth="2" />

        {/* TCA Closest Approach Diamond */}
        <polygon
          points={`${tcaPoint.x},${tcaPoint.y - 7} ${tcaPoint.x + 7},${tcaPoint.y} ${tcaPoint.x},${tcaPoint.y + 7} ${tcaPoint.x - 7},${tcaPoint.y}`}
          fill="#FFC174"
          stroke="#070A10"
          strokeWidth="1.5"
        />
        <text
          x={Math.min(CHART_W - 88, Math.max(8, tcaPoint.x - 32))}
          y={Math.min(CHART_H - 18, tcaPoint.y + 18)}
          fill="#FFC174"
          fontFamily="Geist Mono, monospace"
          fontSize="10"
          fontWeight="600"
        >
          TCA {pair.minSep.toFixed(1)} km
        </text>
      </svg>

      <div className="flex items-center justify-between font-mono text-[11px] leading-[14px] text-on-surface-variant tabular-nums">
        <span>0 min</span>
        <span>60 min</span>
        <span>120 min</span>
        <span>180 min</span>
      </div>
    </div>
  );
}
