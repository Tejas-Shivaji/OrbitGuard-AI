import {
  Activity,
  ArrowRight,
  Info,
  Network,
  ShieldCheck,
} from 'lucide-react';
import {
  formatRiskBadgeClasses,
  type ConjunctionEvent,
  type InspectorTab,
  type RiskDistribution,
  type SatelliteRecord,
} from '../data/orbitalData';
import { DistanceChart } from './DistanceChart';

interface TelemetryInspectorProps {
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  riskDistribution: RiskDistribution;
  filteredConjunctions: ConjunctionEvent[];
  activePair: ConjunctionEvent;
  satellites: SatelliteRecord[];
  indianOnly: boolean;
  simMinutes: number;
  lastTleRefreshLabel: string | null;
  onSelectPair: (id: string) => void;
  onFocusSatellite: (name: string) => void;
  onScrubMinute: (minute: number) => void;
}

const FACTOR_TONE_CLASS = {
  primary: 'text-primary',
  secondary: 'text-secondary',
  nominal: 'text-nominal',
  critical: 'text-critical',
} as const;

export function TelemetryInspector({
  activeTab,
  onTabChange,
  riskDistribution,
  filteredConjunctions,
  activePair,
  satellites,
  indianOnly,
  simMinutes,
  lastTleRefreshLabel,
  onSelectPair,
  onFocusSatellite,
  onScrubMinute,
}: TelemetryInspectorProps) {
  const tabs: Array<{ id: InspectorTab; label: string; icon: typeof Network }> = [
    { id: 'conjunctions', label: 'Conjunctions', icon: Network },
    { id: 'timeline', label: 'Distance vs Time', icon: Activity },
    { id: 'health', label: 'TLE & Health', icon: ShieldCheck },
  ];

  const freshCount = satellites.filter((s) => s.tleStatus === 'FRESH').length;
  const agingCount = satellites.filter((s) => s.tleStatus === 'AGING').length;
  const displayedSatellites = indianOnly ? satellites.filter((s) => s.indian) : satellites;

  return (
    <aside
      aria-label="Conjunction & Telemetry Inspector"
      className="lg:col-span-5 flex flex-col gap-3 bg-surface-container-low border border-outline-variant rounded-md p-4"
    >
      {/* Inspector Tab Bar */}
      <div
        role="tablist"
        aria-label="Telemetry inspector views"
        className="flex border-b border-outline-variant gap-5 overflow-x-auto"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onTabChange(tab.id)}
              className={`inline-flex items-center gap-1.5 pb-2.5 border-b-2 font-label text-[13px] leading-[18px] tracking-[0.2px] font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary ${
                active
                  ? 'border-primary text-primary'
                  : 'border-transparent text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* PANEL 1: CONJUNCTIONS QUEUE & SELECTED EVENT */}
      {activeTab === 'conjunctions' && (
        <div role="tabpanel" className="flex flex-col gap-3 flex-1">
          {/* Risk Distribution Summary */}
          <div className="bg-surface-container border border-outline-variant rounded-[8px] p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h2 className="font-title text-[14px] leading-[20px] font-semibold text-on-surface">
                Conjunction Risk Distribution
              </h2>
              <span className="font-mono text-[11px] leading-[14px] tracking-[0.2px] text-on-surface-variant tabular-nums">
                {riskDistribution.totalPairs} PAIRS
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              <div className="px-2 py-1.5 rounded-sm bg-surface-container-low border border-outline-variant flex items-center justify-between">
                <span className="font-mono text-[11px] leading-[14px] text-critical">CRIT</span>
                <span className="font-mono text-[13px] leading-[18px] font-medium text-on-surface tabular-nums">
                  {riskDistribution.critical}
                </span>
              </div>
              <div className="px-2 py-1.5 rounded-sm bg-surface-container-low border border-outline-variant flex items-center justify-between">
                <span className="font-mono text-[11px] leading-[14px] text-elevated">ELEV</span>
                <span className="font-mono text-[13px] leading-[18px] font-medium text-elevated tabular-nums">
                  {riskDistribution.elevated}
                </span>
              </div>
              <div className="px-2 py-1.5 rounded-sm bg-surface-container-low border border-outline-variant flex items-center justify-between">
                <span className="font-mono text-[11px] leading-[14px] text-watch">WTCH</span>
                <span className="font-mono text-[13px] leading-[18px] font-medium text-watch tabular-nums">
                  {riskDistribution.watch}
                </span>
              </div>
              <div className="px-2 py-1.5 rounded-sm bg-surface-container-low border border-outline-variant flex items-center justify-between">
                <span className="font-mono text-[11px] leading-[14px] text-nominal">NOM</span>
                <span className="font-mono text-[13px] leading-[18px] font-medium text-nominal tabular-nums">
                  {riskDistribution.nominal}
                </span>
              </div>
            </div>
          </div>

          {/* Interactive Pair Screening Queue */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h2 className="font-title text-[14px] leading-[20px] font-semibold text-on-surface">
                Active Screening Queue
              </h2>
              <span className="font-body text-[12px] leading-[18px] text-on-surface-variant">
                Click pair to spotlight in 3D
              </span>
            </div>

            <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
              {filteredConjunctions.map((pair) => {
                const isSelected = pair.id === activePair.id;
                return (
                  <button
                    key={pair.id}
                    type="button"
                    onClick={() => onSelectPair(pair.id)}
                    className={`w-full text-left bg-surface-container rounded-[8px] p-3 flex items-center justify-between gap-2 cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary ${
                      isSelected
                        ? 'border border-primary ring-1 ring-primary'
                        : 'border border-outline-variant hover:border-secondary'
                    }`}
                  >
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <span className="font-title text-[14px] leading-[20px] font-semibold text-on-surface truncate">
                        {pair.satA} ↔ {pair.satB}
                      </span>
                      <span className="font-mono text-[11px] leading-[14px] tracking-[0.2px] text-on-surface-variant tabular-nums">
                        Min: {pair.minSep.toFixed(3)} km • TCA: {pair.tcaMin.toFixed(1)} min
                      </span>
                    </div>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full font-mono text-[11px] leading-[14px] tracking-[0.2px] font-medium uppercase whitespace-nowrap shrink-0 ${formatRiskBadgeClasses(pair.risk)}`}
                    >
                      {pair.risk}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Conjunction Event Intelligence */}
          <article className="mt-auto bg-surface-container border border-outline-variant rounded-[8px] p-3.5 flex flex-col gap-3">
            <header className="flex items-start justify-between gap-2">
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="font-label text-[11px] leading-[14px] tracking-[0.5px] font-semibold uppercase text-primary">
                  Selected Event • Mission Intelligence
                </span>
                <h3 className="font-headline text-[18px] leading-[24px] tracking-[-0.1px] font-semibold text-on-surface">
                  {activePair.satA} ↔ {activePair.satB}
                </h3>
              </div>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-mono text-[11px] leading-[14px] tracking-[0.2px] font-medium uppercase whitespace-nowrap shrink-0 ${formatRiskBadgeClasses(activePair.risk)}`}
              >
                {activePair.risk}
              </span>
            </header>

            <div className="grid grid-cols-3 gap-2">
              <div className="p-2 rounded-sm bg-surface-container-low border border-outline-variant">
                <span className="block font-label text-[11px] leading-[14px] tracking-[0.5px] font-semibold uppercase text-on-surface-variant">
                  Min Sep
                </span>
                <span className="font-mono text-[13px] leading-[18px] font-medium text-primary tabular-nums">
                  {activePair.minSep.toFixed(3)} km
                </span>
              </div>
              <div className="p-2 rounded-sm bg-surface-container-low border border-outline-variant">
                <span className="block font-label text-[11px] leading-[14px] tracking-[0.5px] font-semibold uppercase text-on-surface-variant">
                  Rel Velocity
                </span>
                <span className="font-mono text-[13px] leading-[18px] font-medium text-on-surface tabular-nums">
                  {activePair.relVel.toFixed(3)} km/s
                </span>
              </div>
              <div className="p-2 rounded-sm bg-surface-container-low border border-outline-variant">
                <span className="block font-label text-[11px] leading-[14px] tracking-[0.5px] font-semibold uppercase text-on-surface-variant">
                  Time to TCA
                </span>
                <span className="font-mono text-[13px] leading-[18px] font-medium text-secondary tabular-nums">
                  {activePair.tcaMin.toFixed(1)} min
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-[11px] leading-[14px] tracking-[0.5px] font-semibold uppercase text-on-surface-variant">
                  Attention Score
                </span>
                <span className="font-mono text-[13px] leading-[18px] font-medium text-on-surface tabular-nums">
                  {activePair.scoreValue.toFixed(1)} / 100 ({activePair.scoreLabel})
                </span>
              </div>
              <p className="font-body text-[12px] leading-[18px] text-on-surface-variant text-pretty">
                {activePair.explanation}
              </p>
            </div>

            <footer className="flex items-center justify-between gap-2 pt-2 border-t border-outline-variant">
              <span className="font-body text-[12px] leading-[18px] text-on-surface-variant">
                Geometric screening only — not collision probability.
              </span>
              <button
                type="button"
                onClick={() => onTabChange('timeline')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm bg-surface-container-high text-secondary border border-outline-variant hover:border-secondary font-label text-[11px] leading-[14px] tracking-[0.5px] font-semibold uppercase whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary"
              >
                Plot Curve
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </footer>
          </article>
        </div>
      )}

      {/* PANEL 2: DISTANCE VS TIME CHART */}
      {activeTab === 'timeline' && (
        <div role="tabpanel" className="flex flex-col gap-3 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-headline text-[18px] leading-[24px] tracking-[-0.1px] font-semibold text-on-surface">
                Separation vs. Time
              </h2>
              <p className="font-mono text-[11px] leading-[14px] tracking-[0.2px] text-secondary mt-0.5">
                {activePair.satA} ↔ {activePair.satB} • 180 min window
              </p>
            </div>
            <span className="font-mono text-[11px] leading-[14px] tracking-[0.2px] text-on-surface-variant tabular-nums whitespace-nowrap">
              INTERIOR TCA
            </span>
          </div>

          <DistanceChart
            pair={activePair}
            currentMinute={simMinutes}
            onScrubMinute={onScrubMinute}
          />

          <p className="font-body text-[11px] leading-[16px] text-on-surface-variant">
            Click anywhere on the curve to scrub the 3D orbital propagation clock to that window offset.
          </p>

          <div className="bg-surface-container border border-outline-variant rounded-[8px] p-3.5 flex flex-col gap-2.5">
            <h3 className="font-title text-[14px] leading-[20px] font-semibold text-on-surface">
              Why OrbitGuard assigned this attention level
            </h3>
            <ul className="flex flex-col gap-2 font-body text-[12px] leading-[18px] text-on-surface-variant">
              {activePair.factors.map((factor, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <Info
                    className={`w-4 h-4 shrink-0 mt-0.5 ${FACTOR_TONE_CLASS[factor.tone]}`}
                    aria-hidden="true"
                  />
                  <span>{factor.text}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* PANEL 3: TLE & SYSTEM HEALTH */}
      {activeTab === 'health' && (
        <div role="tabpanel" className="flex flex-col gap-3 flex-1">
          <div className="p-3.5 rounded-[8px] bg-surface-container border border-outline-variant flex items-center justify-between gap-2">
            <div className="flex flex-col gap-0.5">
              <span className="font-label text-[11px] leading-[14px] tracking-[0.5px] font-semibold uppercase text-nominal">
                TLE Health Summary
              </span>
              <p className="font-body text-[12px] leading-[18px] text-on-surface-variant">
                {satellites.length} catalog records • {freshCount} fresh • {agingCount} aging • {satellites.filter(s => s.tleStatus === "OLD").length} old
              </p>
            </div>
            <span className="font-mono text-[13px] leading-[18px] font-medium text-nominal tabular-nums whitespace-nowrap">
              {satellites.length} / {satellites.length} OK
            </span>
          </div>

          <div className="w-full overflow-x-auto rounded-[8px] border border-outline-variant bg-surface-container">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface-container-high border-b border-outline-variant">
                <tr>
                  <th scope="col" className="px-3 py-2">
                    <span className="font-label text-[11px] leading-[14px] tracking-[0.5px] font-semibold uppercase text-on-surface-variant">
                      Spacecraft
                    </span>
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    <span className="font-label text-[11px] leading-[14px] tracking-[0.5px] font-semibold uppercase text-on-surface-variant">
                      Regime
                    </span>
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    <span className="font-label text-[11px] leading-[14px] tracking-[0.5px] font-semibold uppercase text-on-surface-variant">
                      TLE Age (h)
                    </span>
                  </th>
                  <th scope="col" className="px-3 py-2 text-right">
                    <span className="font-label text-[11px] leading-[14px] tracking-[0.5px] font-semibold uppercase text-on-surface-variant">
                      TLE Status
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {displayedSatellites.map((sat) => (
                  <tr
                    key={sat.noradId}
                    onClick={() => onFocusSatellite(sat.name)}
                    className="hover:bg-surface-container-high/70 transition-colors duration-150 cursor-pointer"
                  >
                    <td className="px-3 py-2 font-body text-[12px] leading-[18px] text-on-surface whitespace-nowrap">
                      {sat.name}
                      {sat.indian ? ' (IN)' : ''}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-[11px] leading-[14px] text-on-surface-variant tabular-nums">
                      {sat.regime}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-[11px] leading-[14px] text-on-surface tabular-nums">
                      {sat.tleAgeHours?.toFixed(1) ?? '—'}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-mono text-[11px] leading-[14px] font-medium ${
                        sat.tleStatus === 'FRESH' ? 'text-nominal' : 'text-elevated'
                      }`}
                    >
                      {sat.tleStatus}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-auto flex flex-col gap-1">
            {lastTleRefreshLabel && (
              <p className="font-mono text-[11px] leading-[14px] text-nominal tabular-nums">
                Last ephemeris refresh: {lastTleRefreshLabel}
              </p>
            )}
            <p className="font-body text-[12px] leading-[18px] text-on-surface-variant text-pretty">
              TLE age is measured from the orbital epoch encoded in each two-line element set. Old elements can produce unreliable predictions. Click any row to spotlight that spacecraft in 3D.
            </p>
          </div>
        </div>
      )}
    </aside>
  );
}
