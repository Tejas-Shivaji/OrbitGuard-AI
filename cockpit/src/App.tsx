import {requestScreen} from './main';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  unavailableCount, BASE_EPOCH_ISO,
  CONJUNCTIONS,
  formatUtcTimestamp,
  INITIAL_SATELLITES,
  RISK_DISTRIBUTION,
  type InspectorTab,
  type SatelliteRecord,
  type ViewMode,
} from './data/orbitalData';
import { TopCommandBar } from './components/TopCommandBar';
import { OrbitalViewport } from './components/OrbitalViewport';
import { TelemetryInspector } from './components/TelemetryInspector';

export default function App() {
  const [satellites, setSatellites] = useState<SatelliteRecord[]>(INITIAL_SATELLITES);
  const [activePairId, setActivePairId] = useState<string>('pair-1');
  const [viewMode, setViewMode] = useState<ViewMode>('FULL');
  const [focusSat, setFocusSat] = useState<string>('AUTO');
  const [indianOnly, setIndianOnly] = useState<boolean>(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('conjunctions');
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [simMinutes, setSimMinutes] = useState<number>(0);
  const [baseEpochMs, setBaseEpochMs] = useState<number>(() => new Date(BASE_EPOCH_ISO).getTime());
  const [isScreening, setIsScreening] = useState<boolean>(false);
  const [isRefreshingTle, setIsRefreshingTle] = useState<boolean>(false);
  const [scanBannerText, setScanBannerText] = useState<string | null>(null);
  const [lastTleRefreshLabel, setLastTleRefreshLabel] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState<number>(0);

  const filteredConjunctions = useMemo(
    () => CONJUNCTIONS.filter((c) => !indianOnly || c.indian),
    [indianOnly],
  );

  const activePair = useMemo(() => {
    return (
      filteredConjunctions.find((c) => c.id === activePairId) ||
      CONJUNCTIONS.find((c) => c.id === activePairId) ||
      CONJUNCTIONS[0]
    );
  }, [filteredConjunctions, activePairId]);

  const visibleSatellites = useMemo(() => {
    return satellites.filter((s) => {
      if (indianOnly && !s.indian) return false;
      if (viewMode === 'LEO') return s.regime === 'LEO';
      if (viewMode === 'GEO') return s.regime === 'GEO';
      return true;
    });
  }, [satellites, indianOnly, viewMode]);

  const indianAssetCount = useMemo(
    () => satellites.filter((s) => s.indian).length,
    [satellites],
  );

  const epochLabel = useMemo(() => {
    return formatUtcTimestamp(new Date(baseEpochMs + simMinutes * 60_000));
  }, [baseEpochMs, simMinutes]);

  const handleSelectPair = useCallback((id: string) => {
    setActivePairId(id);
    setFocusSat('AUTO');
    const pair = CONJUNCTIONS.find((c) => c.id === id);
    if (pair) {
      const satA = INITIAL_SATELLITES.find((s) => s.name === pair.satA);
      if (satA?.regime === 'GEO') {
        setViewMode('FULL');
      } else {
        setViewMode('FULL');
      }
    }
  }, []);

  const handleToggleIndianFilter = useCallback(() => {
    setIndianOnly((prev) => {
      const next = !prev;
      if (next) {
        const currentPair = CONJUNCTIONS.find((c) => c.id === activePairId);
        if (currentPair && !currentPair.indian) {
          setActivePairId(CONJUNCTIONS.find(p => p.indian)?.id ?? activePairId);
        }
        setFocusSat((curr) => {
          if (curr === 'AUTO') return curr;
          const sat = INITIAL_SATELLITES.find((s) => s.name === curr);
          return sat?.indian ? curr : 'AUTO';
        });
      }
      return next;
    });
  }, [activePairId]);

  const handleRunScreening = () => {
    setIsScreening(true);
    setScanBannerText('Running SGP4 screening…');
    requestScreen('screen');
  };
  const handleRefreshTle = () => {
    setIsRefreshingTle(true);
    setScanBannerText('Refreshing elements with cache fallback…');
    requestScreen('refresh');
  };

  const handleFocusFromTable = useCallback((satName: string) => {
    setFocusSat(satName);
    const sat = INITIAL_SATELLITES.find((s) => s.name === satName);
    if (sat?.regime === 'GEO') {
      setViewMode((prev) => (prev === 'LEO' ? 'FULL' : prev));
    } else if (sat?.regime === 'LEO') {
      setViewMode((prev) => (prev === 'GEO' ? 'LEO' : prev));
    }
  }, []);

  const handleTickSimMinutes = useCallback((deltaMinutes: number) => {
    setSimMinutes((prev) => (prev + deltaMinutes + 180) % 180);
  }, []);

  const handleScrubMinute = useCallback((minute: number) => {
    setSimMinutes(minute);
    setIsPlaying(false);
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <TopCommandBar
        usableCount={satellites.length}
        totalCount={satellites.length + unavailableCount}
        riskDistribution={RISK_DISTRIBUTION}
        indianAssetCount={indianAssetCount}
        indianOnly={indianOnly}
        isRefreshingTle={isRefreshingTle}
        isScreening={isScreening}
        onToggleIndianFilter={handleToggleIndianFilter}
        onRefreshTle={handleRefreshTle}
        onRunScreening={handleRunScreening}
      />

      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 items-stretch">
        <OrbitalViewport
          satellites={satellites}
          visibleSatellites={visibleSatellites}
          activePair={activePair}
          viewMode={viewMode}
          focusSat={focusSat}
          indianOnly={indianOnly}
          isPlaying={isPlaying}
          simMinutes={simMinutes}
          epochLabel={epochLabel}
          scanBannerText={scanBannerText}
          isScreening={isScreening}
          resetSignal={resetSignal}
          onViewModeChange={setViewMode}
          onFocusSatChange={setFocusSat}
          onTogglePlay={() => setIsPlaying((p) => !p)}
          onResetCamera={() => setResetSignal((n) => n + 1)}
          onTickSimMinutes={handleTickSimMinutes}
        />

        <TelemetryInspector
          activeTab={inspectorTab}
          onTabChange={setInspectorTab}
          riskDistribution={RISK_DISTRIBUTION}
          filteredConjunctions={filteredConjunctions}
          activePair={activePair}
          satellites={satellites}
          indianOnly={indianOnly}
          simMinutes={simMinutes}
          lastTleRefreshLabel={lastTleRefreshLabel}
          onSelectPair={handleSelectPair}
          onFocusSatellite={handleFocusFromTable}
          onScrubMinute={handleScrubMinute}
        />
      </main>
    </div>
  );
}
