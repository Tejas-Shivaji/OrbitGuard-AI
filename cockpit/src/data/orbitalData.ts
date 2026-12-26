export type OrbitRegime = 'LEO' | 'GEO';
export type RiskLevel = 'CRITICAL' | 'ELEVATED' | 'WATCH' | 'NOMINAL';
export type ViewMode = 'LEO' | 'FULL' | 'GEO';
export type InspectorTab = 'conjunctions' | 'timeline' | 'health';
export type TleStatus = 'FRESH' | 'AGING' | 'OLD' | 'RECENT' | 'UNKNOWN';

export interface SatelliteRecord {
  name: string;
  noradId: string;
  regime: OrbitRegime;
  alt: number; // km
  points: number[][];
  indian: boolean;
  isDebris: boolean;
  mission: string;
  operator: string;
  tleAgeHours: number;
  tleStatus: TleStatus;
}

export interface ConjunctionFactor {
  tone: 'primary' | 'secondary' | 'nominal' | 'critical';
  text: string;
}

export interface ConjunctionEvent {
  id: string;
  satA: string;
  satB: string;
  minSep: number; // km
  relVel: number; // km/s
  tcaMin: number; // minutes from epoch
  risk: RiskLevel;
  scoreValue: number;
  scoreLabel: 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW';
  indian: boolean;
  explanation: string;
  curve: number[]; // sampled across 0..180 min in one-minute intervals
  factors: ConjunctionFactor[];
}

export interface RiskDistribution {
  totalPairs: number;
  critical: number;
  elevated: number;
  watch: number;
  nominal: number;
}

export const SCREENING_THRESHOLDS = {
  watch: 25,
  elevated: 5,
  critical: 1,
} as const;

export let unavailableCount = 0;
export let BASE_EPOCH_ISO: string;
export let INITIAL_SATELLITES: SatelliteRecord[];
export let CONJUNCTIONS: ConjunctionEvent[];
export let RISK_DISTRIBUTION: RiskDistribution;

export function loadSnapshot(data: {
  missing: string[]; epoch: string; sats: SatelliteRecord[]; pairs: ConjunctionEvent[]; distribution: RiskDistribution;
}) {
  unavailableCount = data.missing.length;
  BASE_EPOCH_ISO = data.epoch;
  INITIAL_SATELLITES = data.sats;
  CONJUNCTIONS = data.pairs;
  RISK_DISTRIBUTION = data.distribution;
}

export const EARTH_RADIUS_SCENE = 1.0;

/**
 * Computes orbital radius in normalized Three.js scene units where Earth radius = 1.0.
 */
export function getOrbitRadius(sat: SatelliteRecord): number {
  if (sat.regime === 'GEO') {
    return EARTH_RADIUS_SCENE * 2.28;
  }
  return EARTH_RADIUS_SCENE * (1.28 + (sat.alt - 400) / 1100);
}

// Interpolate the one-minute TEME samples, compressing radii for the overview.
export function orbitPoint(sat: SatelliteRecord, minute: number, target: {x:number;y:number;z:number}) {
  const t = Math.max(0, Math.min(180, minute));
  const i = Math.floor(t);
  const a = sat.points[i], b = sat.points[Math.min(i + 1, 180)];
  const mix = (k:number) => a[k] + (b[k] - a[k]) * (t - i);
  const x = mix(0), y = mix(1), z = mix(2);
  const scale = getOrbitRadius(sat) / Math.hypot(x, y, z);
  target.x = x * scale;
  target.y = y * scale;
  target.z = z * scale;
  return target;
}

export function sampleSeparationAtMinute(curve: number[], minute: number): number {
  const clamped = Math.max(0, Math.min(180, minute));
  const scaled = (clamped / 180) * (curve.length - 1);
  const idx = Math.floor(scaled);
  const nextIdx = Math.min(curve.length - 1, idx + 1);
  const t = scaled - idx;
  return curve[idx] + (curve[nextIdx] - curve[idx]) * t;
}

export function formatUtcTimestamp(date: Date): string {
  return date.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

export function formatRiskBadgeClasses(risk: RiskLevel): string {
  switch (risk) {
    case 'CRITICAL':
      return 'bg-critical text-on-critical';
    case 'ELEVATED':
      return 'bg-elevated text-on-elevated';
    case 'WATCH':
      return 'bg-watch text-on-watch';
    case 'NOMINAL':
    default:
      return 'bg-nominal text-on-nominal';
  }
}

export function formatRiskTextClass(risk: RiskLevel): string {
  switch (risk) {
    case 'CRITICAL':
      return 'text-critical';
    case 'ELEVATED':
      return 'text-elevated';
    case 'WATCH':
      return 'text-watch';
    case 'NOMINAL':
    default:
      return 'text-nominal';
  }
}
