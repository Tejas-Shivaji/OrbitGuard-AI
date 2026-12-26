import { Radar, RefreshCw, Satellite, Shield } from 'lucide-react';
import type { RiskDistribution } from '../data/orbitalData';

interface TopCommandBarProps {
  usableCount: number;
  totalCount: number;
  riskDistribution: RiskDistribution;
  indianAssetCount: number;
  indianOnly: boolean;
  isRefreshingTle: boolean;
  isScreening: boolean;
  onToggleIndianFilter: () => void;
  onRefreshTle: () => void;
  onRunScreening: () => void;
}

export function TopCommandBar({
  usableCount,
  totalCount,
  riskDistribution,
  indianAssetCount,
  indianOnly,
  isRefreshingTle,
  isScreening,
  onToggleIndianFilter,
  onRefreshTle,
  onRunScreening,
}: TopCommandBarProps) {
  return (
    <header className="bg-surface-container-low border-b border-outline-variant px-4 py-3 flex flex-wrap items-center justify-between gap-3">
      {/* Brand Lockup */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-9 h-9 rounded-sm bg-surface-container-high border border-outline-variant flex items-center justify-center text-primary shrink-0">
          <Satellite className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="flex flex-col min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="font-headline text-[18px] leading-[24px] tracking-[-0.1px] font-semibold text-on-surface whitespace-nowrap">
              OrbitGuard AI
            </h1>
            <span
              role="status"
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-nominal text-on-nominal font-mono text-[11px] leading-[14px] tracking-[0.2px] font-medium uppercase whitespace-nowrap shrink-0"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-on-nominal" aria-hidden="true" />
              SGP4 REPLAY
            </span>
          </div>
          <p className="font-body text-[12px] leading-[18px] text-on-surface-variant truncate">
            Space Situational Awareness &amp; Pairwise Conjunction Screening
          </p>
        </div>
      </div>

      {/* KPI Telemetry Strip */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="px-3 py-1.5 rounded-sm bg-surface-container border border-outline-variant flex items-center gap-2">
          <span className="font-label text-[11px] leading-[14px] tracking-[0.5px] font-semibold uppercase text-on-surface-variant whitespace-nowrap">
            Usable Sats
          </span>
          <span className="font-mono text-[13px] leading-[18px] font-medium text-on-surface tabular-nums whitespace-nowrap">
            {usableCount} / {totalCount}
          </span>
        </div>

        <div className="px-3 py-1.5 rounded-sm bg-surface-container border border-outline-variant flex items-center gap-2">
          <span className="font-label text-[11px] leading-[14px] tracking-[0.5px] font-semibold uppercase text-on-surface-variant whitespace-nowrap">
            Pairs Screened
          </span>
          <span className="font-mono text-[13px] leading-[18px] font-medium text-on-surface tabular-nums whitespace-nowrap">
            {riskDistribution.totalPairs}
          </span>
        </div>

        <div className="px-3 py-1.5 rounded-sm bg-surface-container border border-outline-variant flex items-center gap-2">
          <span className="font-label text-[11px] leading-[14px] tracking-[0.5px] font-semibold uppercase text-on-surface-variant whitespace-nowrap">
            Crit / Elev
          </span>
          <span className="font-mono text-[13px] leading-[18px] font-medium text-elevated tabular-nums whitespace-nowrap">
            {riskDistribution.critical} / {riskDistribution.elevated}
          </span>
        </div>

        <div className="px-3 py-1.5 rounded-sm bg-surface-container border border-outline-variant flex items-center gap-2">
          <span className="font-label text-[11px] leading-[14px] tracking-[0.5px] font-semibold uppercase text-on-surface-variant whitespace-nowrap">
            Indian Assets
          </span>
          <span className="font-mono text-[13px] leading-[18px] font-medium text-nominal tabular-nums whitespace-nowrap">
            {indianAssetCount}
          </span>
        </div>
      </div>

      {/* Global Actions */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={indianOnly}
          onClick={onToggleIndianFilter}
          className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-sm font-label text-[13px] leading-[18px] tracking-[0.2px] font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary cursor-pointer ${
            indianOnly
              ? 'bg-nominal text-on-nominal border border-nominal'
              : 'bg-surface-container-high text-on-surface border border-outline-variant hover:border-secondary hover:text-secondary'
          }`}
        >
          <Shield className="w-4 h-4" aria-hidden="true" />
          Indian Assets
        </button>

        <button
          type="button"
          onClick={onRefreshTle}
          disabled={isRefreshingTle}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-sm bg-surface-container-high text-on-surface border border-outline-variant hover:border-secondary hover:text-secondary disabled:opacity-60 font-label text-[13px] leading-[18px] tracking-[0.2px] font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary cursor-pointer"
        >
          <RefreshCw
            className={`w-4 h-4 ${isRefreshingTle ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          Refresh TLE
        </button>

        <button
          type="button"
          onClick={onRunScreening}
          disabled={isScreening}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-sm bg-primary text-on-primary hover:bg-primary-container hover:text-on-primary-container disabled:opacity-75 font-label text-[13px] leading-[18px] tracking-[0.2px] font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary cursor-pointer"
        >
          <Radar className={`w-4 h-4 ${isScreening ? 'animate-spin' : ''}`} aria-hidden="true" />
          {isScreening ? 'Screening…' : 'Run Screening Now'}
        </button>
      </div>
    </header>
  );
}
