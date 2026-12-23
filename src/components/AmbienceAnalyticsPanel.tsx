import React, { useEffect, useState } from 'react';
import {
  Activity,
  Bird,
  CloudLightning,
  CloudRain,
  Download,
  Flame,
  Headphones,
  Laptop,
  Moon,
  Music,
  Smartphone,
  Tablet,
  Trees,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import { createAmbienceReader, type AmbienceSummary } from '../lib/ambienceReport';
import type { SoundChannelKey } from '../lib/nightAmbience';
import { ListenerLocations } from './ListenerLocations';
import { listenerLocations, listenerLocationCsv, type ListenerMetric } from '../lib/ambienceGeo';
import { analyticsCsv } from '../lib/installIntelligence';
import {
  CockpitDigitalHeatmap,
  CockpitDigitalReadout,
  CockpitLedBar,
  CockpitRadialGauge,
} from './CockpitGauges';

const PAGE_LABELS: Record<string, string> = {
  splash: 'Splash Screen (Bats & Mist)',
  home: 'Home Archive',
  archive: 'Case Archive',
  'case-detail': 'Case Dossier',
  map: 'Location Map',
  submit: 'Submit Sighting',
  profile: 'Investigator Profile',
  chat: 'LIVE! Chat',
  community: 'After Dark Community',
  archivist: 'The Archivist',
  tiktok: 'TikTok Feed',
  newspapers: 'Newspaper Archive',
  gallery: 'Photo Gallery',
  municipalities: '73 Municipalities',
  'live-cameras': 'Live Cameras',
  'investigation-game': 'Investigation Game',
  podcast: 'Podcast',
  other: 'Other Pages',
};

const DEVICE_LABELS: Record<string, string> = {
  iphone: 'iPhone (iOS)',
  ipad: 'iPad (iPadOS)',
  'android-phone': 'Android Phone',
  'android-tablet': 'Android Tablet',
  windows: 'Windows PC',
  mac: 'Mac (macOS)',
  chromebook: 'Chromebook',
  linux: 'Linux Desktop',
  other: 'Other Device',
  'mobile-legacy': 'Mobile (Earlier Sessions)',
  'desktop-legacy': 'Desktop (Earlier Sessions)',
};

const SOUND_LABELS: Record<SoundChannelKey, string> = {
  wind: 'Night Wind',
  crickets: 'Crickets',
  rain: 'Distant Rain',
  thunder: 'Distant Thunder',
  fireplace: 'Crackling Hearth',
  woods: 'Deep Woods',
  owls: 'Owls',
};

const PRESET_LABELS: Record<string, string> = {
  'chester-midnight': 'Chester Midnight',
  thunderstorm: 'Midnight Storm',
  'rainy-graveyard': 'Rainy Graveyard',
  'haunted-hearth': 'Haunted Hearth',
  'deep-woods': 'Deep Woods',
  'owl-hollow': 'Owl Hollow',
  custom: 'Custom Mix',
};

const HEATMAP_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function renderSoundIcon(sound: SoundChannelKey) {
  switch (sound) {
    case 'wind':
      return <Wind className="w-3.5 h-3.5 text-[#6EE7FF] shrink-0" aria-hidden="true" />;
    case 'crickets':
      return <Moon className="w-3.5 h-3.5 text-[#6BFFCA] shrink-0" aria-hidden="true" />;
    case 'rain':
      return <CloudRain className="w-3.5 h-3.5 text-[#58C4F6] shrink-0" aria-hidden="true" />;
    case 'thunder':
      return <CloudLightning className="w-3.5 h-3.5 text-[#A7C5FF] shrink-0" aria-hidden="true" />;
    case 'fireplace':
      return <Flame className="w-3.5 h-3.5 text-[#F5B942] shrink-0" aria-hidden="true" />;
    case 'woods':
      return <Trees className="w-3.5 h-3.5 text-[#2EF2A8] shrink-0" aria-hidden="true" />;
    case 'owls':
      return <Bird className="w-3.5 h-3.5 text-[#FFD479] shrink-0" aria-hidden="true" />;
  }
}

function renderDeviceIcon(deviceType: string) {
  if (deviceType === 'ipad' || deviceType === 'android-tablet') {
    return <Tablet className="w-3.5 h-3.5 text-[#34D8F8] shrink-0" aria-hidden="true" />;
  }
  if (deviceType === 'iphone' || deviceType === 'android-phone' || deviceType === 'mobile-legacy') {
    return <Smartphone className="w-3.5 h-3.5 text-[#2EF2A8] shrink-0" aria-hidden="true" />;
  }
  return <Laptop className="w-3.5 h-3.5 text-[#F5B942] shrink-0" aria-hidden="true" />;
}

function fmtDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0s';
  if (sec < 60) return `${Math.round(sec)}s`;
  const mins = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  if (mins < 60) return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMin = mins % 60;
  return remMin > 0 ? `${hrs}h ${remMin}m` : `${hrs}h`;
}

function fmtMinutes(mins: number): string {
  if (!Number.isFinite(mins) || mins <= 0) return '0 min';
  if (mins >= 120) return `${(mins / 60).toFixed(1)} hrs`;
  return `${mins.toFixed(1)} min`;
}

type AmbienceProps = {
  range: string;
  geoRows?: ListenerMetric[];
  geoLoading: boolean;
  geoError: string;
};

export const AmbienceAnalyticsPanel: React.FC<AmbienceProps> = ({
  range,
  geoRows,
  geoLoading,
  geoError,
}) => {
  const locations = Array.isArray(geoRows) ? listenerLocations(geoRows) : null;
  const [read] = useState(createAmbienceReader);
  const [scanned, setScanned] = useState(0);
  const [data, setData] = useState<AmbienceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retentionMode, setRetentionMode] = useState<'presets' | 'sounds'>('presets');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setScanned(0);
    setLoading(true);
    setData(null);
    setError('');
    void read(range, { signal, progress: setScanned })
      .then((res) => {
        if (!signal.aborted) setData(res);
      })
      .catch((err) => {
        if (!signal.aborted) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load Night Ambience & ASMR telemetry right now.'
          );
        }
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [range, read]);

  const maxPageMinutes = data?.topPages.length
    ? Math.max(0.1, ...data.topPages.map((p) => p.totalMinutes))
    : 1;
  const maxTimeBucket = data
    ? Math.max(1, data.timeOfDay.lateNight, data.timeOfDay.evening, data.timeOfDay.daytime)
    : 1;
  const maxSoundMinutes = data?.soundPopularity.length
    ? Math.max(0.1, ...data.soundPopularity.map((s) => s.totalMinutes))
    : 1;
  const maxDeviceSessions = data?.deviceBreakdown.length
    ? Math.max(1, ...data.deviceBreakdown.map((d) => d.sessions))
    : 1;

  const exportCsv = () => {
    const rows: (string | number)[][] = [['range', 'metric', 'dimension', 'value']];
    if (data)
      rows.push(
        [range, 'tracked_sessions', 'all', data.totalSessions],
        [range, 'audio_playing_sessions', 'all', data.audioStartedSessions],
        [range, 'asmr_sessions_3m_plus', 'all', data.asmrSessions],
        [range, 'deep_asmr_sessions_10m_plus', 'all', data.deepAsmrSessions],
        [range, 'pure_asmr_no_narration', 'all', data.pureAsmrSessions],
        [range, 'background_tab_listeners', 'all', data.backgroundListeners],
        [range, 'splash_screen_lingers_45s_plus', 'all', data.splashLingers],
        [range, 'muted_sessions', 'all', data.mutedSessions],
        [range, 'instant_mute_under_15s', 'all', data.instantMuteSessions],
        [range, 'unmuted_after_mute', 'all', data.unmutedSessions],
        [range, 'mute_rate_pct', 'all', data.muteRatePct],
        [range, 'asmr_rate_pct', 'all', data.asmrRatePct],
        [range, 'total_listen_minutes', 'all', data.totalListenMinutes],
        [range, 'avg_listen_seconds', 'all', data.avgListenSeconds],
        [range, 'avg_max_single_page_seconds', 'all', data.avgMaxSinglePageSeconds],
        [range, 'avg_time_to_mute_seconds', 'all', data.avgTimeToMuteSeconds ?? 0],
        [range, 'time_of_day_et', 'late_night_22_04', data.timeOfDay.lateNight],
        [range, 'time_of_day_et', 'evening_17_21', data.timeOfDay.evening],
        [range, 'time_of_day_et', 'daytime_05_16', data.timeOfDay.daytime],
        [range, 'device_group', 'mobile', data.mobileSessions],
        [range, 'device_group', 'desktop', data.desktopSessions],
        ...data.deviceBreakdown.map((d) => [range, 'device_type_sessions', d.deviceType, d.sessions]),
        ...data.soundPopularity.map((s) => [range, 'sound_minutes', s.sound, s.totalMinutes]),
        ...data.soundPopularity.map((s) => [range, 'sound_sessions', s.sound, s.sessionsPlayed]),
        ...data.presetPopularity.map((p) => [range, 'preset_minutes', p.preset, p.totalMinutes]),
        ...data.presetRetention.map((p) => [range, 'preset_avg_listen_sec', p.preset, p.avgListenSec]),
        ...data.presetRetention.map((p) => [range, 'preset_asmr_rate_pct', p.preset, p.asmrRatePct]),
        ...data.soundRetention.map((s) => [range, 'sound_avg_listen_sec', s.sound, s.avgListenSec]),
        ...data.topPages.map((p) => [range, 'top_page_minutes', p.page, p.totalMinutes]),
        ...data.listenerHeatmap.cells.flatMap((row, dayIdx) =>
          row
            .map((cell, hr) =>
              cell.sessions > 0
                ? [range, 'heatmap_sessions', `${HEATMAP_DAYS[dayIdx]}_${String(hr).padStart(2, '0')}ET`, cell.sessions]
                : null
            )
            .filter((r): r is [string, string, string, number] => r !== null)
        )
      );
    if (locations) rows.push(...listenerLocationCsv(range, locations));
    const safe = rows.map((row) =>
      row.map((v) => (typeof v === 'string' && /^[\s]*[=+@\-]/.test(v) ? "'" + v : v))
    );
    const blob = new Blob([analyticsCsv(safe)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chestco-ambience-asmr-${range}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const audioBase = Math.max(1, data?.audioStartedSessions || 0);
  const totalBase = Math.max(1, data?.totalSessions || 0);
  const mutedBase = Math.max(1, data?.mutedSessions || 0);

  return (
    <section
      className="bg-[#0A1016] border border-[#1E3B4D] rounded-sm p-4 sm:p-5 space-y-5 min-w-0 max-w-full overflow-hidden"
      aria-label="Night Ambience and ASMR Listener Tracker"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#173040] pb-4">
        <div>
          <div className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-[0.2em] text-[#34D8F8]">
            <Headphones className="w-3.5 h-3.5" aria-hidden="true" />
            <span>ACOUSTIC TELEMETRY CONSOLE · ASMR SONAR</span>
          </div>
          <h3 className="mt-1 font-editorial text-xl sm:text-2xl text-[#E5F4FA]">
            Night Ambience &amp; ASMR Listener Tracker
          </h3>
          <p className="text-xs text-[#8FB1C6] mt-1">
            Digital cockpit instruments tracking listener locations, sound channel levels, retention, and Chester County ET activity.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-mono uppercase tracking-wider text-[#6BFFCA] bg-[#04080D] border border-[#1E4A3E] px-2.5 py-1 rounded-[2px] tabular-nums">
            {data ? data.totalSessions.toLocaleString() + ' SESSIONS' : 'STANDBY'} · {range.toUpperCase()}
          </span>
          {!loading && !geoLoading && ((data?.totalSessions ?? 0) > 0 || !!locations?.countries.length) && (
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[2px] bg-[#060D14] border border-[#25546D] px-2.5 py-1 text-xs font-mono text-[#7CEBFF] hover:bg-[#34D8F8]/15 cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{!data ? 'EXPORT GEO CSV' : !locations ? 'EXPORT APP CSV' : 'EXPORT CSV'}</span>
            </button>
          )}
        </div>
      </div>

      <ListenerLocations locations={locations} loading={geoLoading} error={geoError} />

      {loading ? (
        <p role="status" className="text-xs font-mono text-[#6EE7FF]">
          {scanned
            ? 'SCANNING TELEMETRY LOGS… ' + scanned.toLocaleString() + ' PROCESSED'
            : 'INITIALIZING ACOUSTIC TELEMETRY SENSORS…'}
        </p>
      ) : error ? (
        <p role="alert" className="text-xs font-mono text-[#FFD479]">
          {error}
        </p>
      ) : !data || data.totalSessions === 0 ? (
        <div className="bg-[#060B10] border border-[#1B3647] rounded-sm p-4 text-xs font-mono text-[#8FB1C6]">
          NO AMBIENCE TELEMETRY RECORDED FOR THIS WINDOW YET. SENSORS RECORD AUTOMATICALLY AS VISITORS ENGAGE MIDNIGHT AUDIO.
        </div>
      ) : (
        <div className="space-y-5">
          {/* Row 1: ASMR Detection Cockpit Gauges */}
          <div>
            <h4 className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#6BFFCA] mb-2.5 flex items-center gap-1.5">
              <Moon className="w-3.5 h-3.5 text-[#2EF2A8]" aria-hidden="true" />
              <span>ASMR &amp; Ambient Chill-Out Instruments</span>
            </h4>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <CockpitRadialGauge
                label="ASMR Rate (3m+)"
                tag="CH-01"
                valueText={`${data.asmrRatePct}%`}
                ratio={data.asmrRatePct / 100}
                tone="emerald"
                minLabel="0%"
                maxLabel="100%"
                sub={`${data.asmrSessions.toLocaleString()} of ${data.audioStartedSessions.toLocaleString()} listeners`}
              />
              <CockpitRadialGauge
                label="Deep ASMR (10m+)"
                tag="CH-02"
                valueText={data.deepAsmrSessions.toLocaleString()}
                ratio={data.deepAsmrSessions / audioBase}
                tone="amber"
                minLabel="0"
                maxLabel="100%"
                sub={`${Math.round((data.deepAsmrSessions / audioBase) * 100)}% parked 10+ min`}
              />
              <CockpitRadialGauge
                label="Pure ASMR Only"
                tag="CH-03"
                valueText={data.pureAsmrSessions.toLocaleString()}
                ratio={data.pureAsmrSessions / audioBase}
                tone="cyan"
                minLabel="0"
                maxLabel="100%"
                sub="Ambience without narration"
              />
              <CockpitRadialGauge
                label="Background Tabs"
                tag="CH-04"
                valueText={data.backgroundListeners.toLocaleString()}
                ratio={data.backgroundListeners / audioBase}
                tone="cyan"
                minLabel="0"
                maxLabel="100%"
                sub="Audio kept alive off-screen"
              />
            </div>
          </div>

          {/* Row 2: Audio On vs. Mute Cockpit Gauges */}
          <div>
            <h4 className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#FF8591] mb-2.5 flex items-center gap-1.5">
              <VolumeX className="w-3.5 h-3.5 text-[#FF5263]" aria-hidden="true" />
              <span>Audio Engagement vs. Cutoff Gauges</span>
            </h4>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <CockpitRadialGauge
                label="Audio Active"
                tag="SIG"
                valueText={`${Math.round((data.audioStartedSessions / totalBase) * 100)}%`}
                ratio={data.audioStartedSessions / totalBase}
                tone="emerald"
                minLabel="0%"
                maxLabel="100%"
                sub={`${data.audioStartedSessions.toLocaleString()} / ${data.totalSessions.toLocaleString()} tracked`}
              />
              <CockpitRadialGauge
                label="Mute Rate"
                tag="CUT"
                valueText={`${data.muteRatePct}%`}
                ratio={data.muteRatePct / 100}
                tone="crimson"
                minLabel="0%"
                maxLabel="100%"
                sub={`${data.mutedSessions.toLocaleString()} turned audio off`}
              />
              <CockpitRadialGauge
                label="Instant Mute <15s"
                tag="WARN"
                valueText={data.instantMuteSessions.toLocaleString()}
                ratio={data.instantMuteSessions / mutedBase}
                tone="crimson"
                minLabel="0"
                maxLabel="100%"
                sub={
                  data.avgTimeToMuteSeconds !== null
                    ? `Avg cutoff: ${fmtDuration(data.avgTimeToMuteSeconds)}`
                    : 'No mutes logged'
                }
              />
              <CockpitRadialGauge
                label="Re-Enabled"
                tag="REC"
                valueText={data.unmutedSessions.toLocaleString()}
                ratio={data.unmutedSessions / mutedBase}
                tone="amber"
                minLabel="0"
                maxLabel="100%"
                sub="Muted first, then turned back on"
              />
            </div>
          </div>

          {/* Row 3: Listening Depth & Splash Bat-Watchers */}
          <div>
            <h4 className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#6EE7FF] mb-2.5 flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5 text-[#34D8F8]" aria-hidden="true" />
              <span>Listening Depth &amp; Splash Telemetry</span>
            </h4>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <CockpitDigitalReadout
                label="Total Ambience Time"
                tag="ACCUM"
                value={fmtMinutes(data.totalListenMinutes)}
                tone="emerald"
                ratio={Math.min(1, data.totalListenMinutes / 300)}
                sub="Combined soundscape playback"
              />
              <CockpitRadialGauge
                label="Avg Listen / Sess"
                tag="DUR"
                valueText={fmtDuration(data.avgListenSeconds)}
                ratio={Math.min(1, data.avgListenSeconds / 900)}
                tone="cyan"
                minLabel="0m"
                maxLabel="15m+"
                sub="Across audio-active sessions"
              />
              <CockpitRadialGauge
                label="Avg 1-Page Stay"
                tag="DWELL"
                valueText={fmtDuration(data.avgMaxSinglePageSeconds)}
                ratio={Math.min(1, data.avgMaxSinglePageSeconds / 600)}
                tone="amber"
                minLabel="0m"
                maxLabel="10m+"
                sub="Longest continuous page dwell"
              />
              <CockpitDigitalReadout
                label="Splash Lingers 45s+"
                tag="SPLASH"
                value={data.splashLingers}
                tone="amber"
                ratio={data.splashLingers / totalBase}
                sub="Watched bats & listened on splash"
              />
            </div>
          </div>

          {/* Row 4: Most Popular Sounds (VU LED Meters) & Detailed Listener Devices */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Most Popular Sounds & Presets */}
            <div className="bg-[#060B10] border border-[#1B394B] rounded-sm p-4 space-y-4">
              <div className="flex items-start justify-between gap-2 border-b border-[#142D3C] pb-2.5">
                <div>
                  <h4 className="text-xs font-mono uppercase tracking-[0.14em] text-[#6EE7FF] flex items-center gap-1.5">
                    <Music className="w-3.5 h-3.5 text-[#34D8F8]" aria-hidden="true" />
                    <span>Sound Channel VU Meters</span>
                  </h4>
                  <p className="text-[11px] font-mono text-[#6E92A8] mt-0.5">
                    Ranked by active playback across all 7 audio buses.
                  </p>
                </div>
                {data.mostPopularSound && (
                  <span className="shrink-0 text-[10px] font-mono uppercase tracking-wider bg-[#04090E] border border-[#F5B942]/55 text-[#FFD479] px-2 py-0.5 rounded-[2px]">
                    #1 {SOUND_LABELS[data.mostPopularSound.sound]}
                  </span>
                )}
              </div>

              <div className="space-y-3">
                {data.soundPopularity.map((row, idx) => (
                  <div key={row.sound} className="space-y-1">
                    <div className="flex items-center justify-between gap-3 text-xs font-mono">
                      <span className="text-[#D4ECF7] flex items-center gap-1.5 min-w-0">
                        {renderSoundIcon(row.sound)}
                        <span className="truncate">{SOUND_LABELS[row.sound]}</span>
                        {idx === 0 && row.totalMinutes > 0 && (
                          <span className="text-[10px] text-[#FFD479]">[PEAK]</span>
                        )}
                      </span>
                      <span className="tabular-nums text-[#6BFFCA] shrink-0">
                        {fmtMinutes(row.totalMinutes)} ({row.sessionsPlayed})
                      </span>
                    </div>
                    <CockpitLedBar
                      ratio={row.totalMinutes > 0 ? row.totalMinutes / maxSoundMinutes : 0}
                      segments={20}
                      tone="vu"
                    />
                  </div>
                ))}
              </div>

              {data.presetPopularity.length > 0 && (
                <div className="pt-3 border-t border-[#142D3C]">
                  <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-[#6E92A8] mb-2">
                    Active Soundscape Presets
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {data.presetPopularity.map((p) => (
                      <span
                        key={p.preset}
                        className="inline-flex items-center gap-1.5 px-2 py-1 text-[10px] font-mono bg-[#04080D] border border-[#1E445A] rounded-[2px] text-[#C8E9F7]"
                      >
                        <span>{PRESET_LABELS[p.preset] || p.preset}</span>
                        <span className="text-[#FFD479] tabular-nums">
                          {p.sessions} · {fmtMinutes(p.totalMinutes)}
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Detailed Device Breakdown */}
            <div className="bg-[#060B10] border border-[#1B394B] rounded-sm p-4 space-y-4">
              <div className="flex items-start justify-between gap-2 border-b border-[#142D3C] pb-2.5">
                <div>
                  <h4 className="text-xs font-mono uppercase tracking-[0.14em] text-[#6EE7FF] flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-[#2EF2A8]" aria-hidden="true" />
                    <span>Listener Hardware Array</span>
                  </h4>
                  <p className="text-[11px] font-mono text-[#6E92A8] mt-0.5">
                    Mobile vs. desktop telemetry distribution.
                  </p>
                </div>
                <span className="font-mono text-[10px] text-[#6BFFCA] tabular-nums shrink-0 bg-[#04080D] border border-[#1B3E4D] px-2 py-0.5 rounded-[2px]">
                  {data.mobileSessions} MOB · {data.desktopSessions} DSK
                </span>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[10px] font-mono text-[#7EA3B8]">
                  <span>
                    MOBILE {data.totalSessions > 0 ? Math.round((100 * data.mobileSessions) / data.totalSessions) : 0}%
                  </span>
                  <span>
                    DESKTOP {data.totalSessions > 0 ? Math.round((100 * data.desktopSessions) / data.totalSessions) : 0}%
                  </span>
                </div>
                <div className="h-2.5 bg-[#03060A] border border-[#18384A] p-[2px] rounded-[2px] flex gap-[2px]">
                  <div
                    className="h-full bg-[#2EF2A8]"
                    style={{
                      width: `${
                        data.totalSessions > 0 ? (100 * data.mobileSessions) / data.totalSessions : 50
                      }%`,
                      boxShadow: '0 0 8px rgba(46,242,168,0.45)',
                    }}
                  />
                  <div
                    className="h-full bg-[#34D8F8]"
                    style={{
                      width: `${
                        data.totalSessions > 0 ? (100 * data.desktopSessions) / data.totalSessions : 50
                      }%`,
                      boxShadow: '0 0 8px rgba(52,216,248,0.45)',
                    }}
                  />
                </div>
              </div>

              {data.deviceBreakdown.length === 0 ? (
                <p className="text-xs font-mono text-[#6E92A8]">No device telemetry recorded yet.</p>
              ) : (
                <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                  {data.deviceBreakdown.map((d) => {
                    const pct =
                      data.totalSessions > 0
                        ? Math.round((d.sessions / data.totalSessions) * 100)
                        : 0;
                    return (
                      <div key={d.deviceType} className="space-y-1">
                        <div className="flex items-center justify-between gap-3 text-xs font-mono">
                          <span className="text-[#D4ECF7] flex items-center gap-1.5 min-w-0">
                            {renderDeviceIcon(d.deviceType)}
                            <span className="truncate">
                              {DEVICE_LABELS[d.deviceType] || d.deviceType}
                            </span>
                            {d.asmrSessions > 0 && (
                              <span className="text-[10px] text-[#FFD479]">
                                · {d.asmrSessions} ASMR
                              </span>
                            )}
                          </span>
                          <span className="tabular-nums text-[#6EE7FF] shrink-0">
                            {d.sessions.toLocaleString()} ({pct}%) · {fmtMinutes(d.totalMinutes)}
                          </span>
                        </div>
                        <CockpitLedBar ratio={d.sessions / maxDeviceSessions} segments={18} tone="cyan" heightClass="h-1.5" />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Row 5: Top Chill Spot Pages + Time of Day */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="bg-[#060B10] border border-[#1B394B] rounded-sm p-4">
              <h4 className="text-xs font-mono uppercase tracking-[0.14em] text-[#6EE7FF] mb-3 border-b border-[#142D3C] pb-2">
                Top “Chill Spot” Sectors (Longest Audio Stay)
              </h4>
              {data.topPages.length === 0 ? (
                <p className="text-xs font-mono text-[#6E92A8]">No page listening data yet.</p>
              ) : (
                <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                  {data.topPages.map((p) => (
                    <div key={p.page} className="space-y-1">
                      <div className="flex justify-between gap-3 text-xs font-mono">
                        <span className="text-[#D4ECF7] truncate">
                          {PAGE_LABELS[p.page] || p.page}
                          {p.asmrSessions > 0 && (
                            <span className="ml-1.5 text-[10px] text-[#FFD479]">
                              · {p.asmrSessions} ASMR
                            </span>
                          )}
                        </span>
                        <span className="tabular-nums text-[#6BFFCA] shrink-0">
                          {fmtMinutes(p.totalMinutes)} ({p.sessions})
                        </span>
                      </div>
                      <CockpitLedBar ratio={p.totalMinutes / maxPageMinutes} segments={18} tone="emerald" heightClass="h-1.5" />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-[#060B10] border border-[#1B394B] rounded-sm p-4">
              <h4 className="text-xs font-mono uppercase tracking-[0.14em] text-[#6EE7FF] mb-3 border-b border-[#142D3C] pb-2">
                Listening Window Bands (Chester County ET)
              </h4>
              <div className="space-y-3">
                {(
                  [
                    ['Late-Night ASMR (10 PM – 4 AM)', data.timeOfDay.lateNight, 'amber'],
                    ['Evening Watch (5 PM – 9 PM)', data.timeOfDay.evening, 'cyan'],
                    ['Daytime Band (5 AM – 4 PM)', data.timeOfDay.daytime, 'emerald'],
                  ] as const
                ).map(([label, val, tone]) => (
                  <div key={label} className="space-y-1">
                    <div className="flex justify-between gap-3 text-xs font-mono">
                      <span className="text-[#D4ECF7]">{label}</span>
                      <span className="tabular-nums text-[#FFD479]">{val.toLocaleString()}</span>
                    </div>
                    <CockpitLedBar ratio={val > 0 ? val / maxTimeBucket : 0} segments={20} tone={tone} />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Row 6: ASMR Retention Analytics (Longest-Listening Soundscapes) */}
          <div className="bg-[#060B10] border border-[#1B394B] rounded-sm p-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#142D3C] pb-3">
              <div>
                <h4 className="text-xs font-mono uppercase tracking-[0.14em] text-[#6EE7FF] flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-[#2EF2A8]" aria-hidden="true" />
                  <span>ASMR Retention Telemetry (Longest-Listening Soundscapes)</span>
                </h4>
                <p className="text-[11px] font-mono text-[#6E92A8] mt-0.5">
                  Compares mean stay duration and 3m+ / 10m+ ASMR lock rates.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {data.topRetentionPreset && (
                  <span className="text-[10px] font-mono uppercase tracking-wider bg-[#03070B] border border-[#2EF2A8]/50 text-[#6BFFCA] px-2 py-1 rounded-[2px]">
                    TOP HOLD: {PRESET_LABELS[data.topRetentionPreset.preset] || data.topRetentionPreset.preset} ({fmtDuration(data.topRetentionPreset.avgListenSec)})
                  </span>
                )}
                <div className="inline-flex rounded-[2px] border border-[#1E445A] bg-[#03070B] overflow-hidden text-[10px] font-mono uppercase">
                  <button
                    type="button"
                    onClick={() => setRetentionMode('presets')}
                    className={`px-2.5 py-1.5 cursor-pointer transition-colors ${
                      retentionMode === 'presets'
                        ? 'bg-[#34D8F8]/20 text-[#7CEBFF]'
                        : 'text-[#6A8EA3] hover:text-white'
                    }`}
                  >
                    BY PRESET
                  </button>
                  <button
                    type="button"
                    onClick={() => setRetentionMode('sounds')}
                    className={`px-2.5 py-1.5 border-l border-[#1E445A] cursor-pointer transition-colors ${
                      retentionMode === 'sounds'
                        ? 'bg-[#2EF2A8]/20 text-[#7EFFCF]'
                        : 'text-[#6A8EA3] hover:text-white'
                    }`}
                  >
                    BY SOUND
                  </button>
                </div>
              </div>
            </div>

            {retentionMode === 'presets' ? (
              data.presetRetention.length === 0 ? (
                <p className="text-xs font-mono text-[#6E92A8]">No soundscape retention sessions recorded yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs font-mono">
                    <thead>
                      <tr className="border-b border-[#18384A] text-[10px] uppercase tracking-wider text-[#5F8BA3]">
                        <th className="py-2 pr-3">Soundscape Preset</th>
                        <th className="py-2 px-2 text-right">Avg Listen</th>
                        <th className="py-2 px-2 text-right">1-Page Stay</th>
                        <th className="py-2 px-2 text-right">3m+ ASMR</th>
                        <th className="py-2 px-2 text-right">10m+ Deep</th>
                        <th className="py-2 pl-2 text-right">Sessions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#112635]">
                      {data.presetRetention.map((row, idx) => {
                        const maxAvg = Math.max(1, data.presetRetention[0]?.avgListenSec || 1);
                        return (
                          <tr key={row.preset} className="hover:bg-[#0D1A24]/60">
                            <td className="py-2.5 pr-3">
                              <div className="text-[#DDF6FF] flex items-center gap-1.5">
                                <span>{PRESET_LABELS[row.preset] || row.preset}</span>
                                {idx === 0 && row.avgListenSec > 0 && (
                                  <span className="text-[10px] text-[#FFD479]">#1</span>
                                )}
                              </div>
                              <div className="mt-1 max-w-[160px]">
                                <CockpitLedBar
                                  ratio={row.avgListenSec > 0 ? row.avgListenSec / maxAvg : 0}
                                  segments={14}
                                  tone="emerald"
                                  heightClass="h-1"
                                />
                              </div>
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums text-[#6EE7FF]">
                              {fmtDuration(row.avgListenSec)}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums text-[#C8E9F7]">
                              {fmtDuration(row.avgMaxSinglePageSec)}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums text-[#6BFFCA]">
                              {row.asmrRatePct}%
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums text-[#FFD479]">
                              {row.deepAsmrRatePct}%
                            </td>
                            <td className="py-2.5 pl-2 text-right tabular-nums text-[#8FB1C6]">
                              {row.sessions.toLocaleString()}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {data.soundRetention.map((row, idx) => (
                  <CockpitRadialGauge
                    key={row.sound}
                    label={SOUND_LABELS[row.sound]}
                    tag={idx === 0 && row.avgListenSec > 0 ? 'TOP' : 'CH'}
                    valueText={fmtDuration(row.avgListenSec)}
                    ratio={Math.min(1, row.asmrRatePct / 100)}
                    tone={idx === 0 ? 'amber' : 'emerald'}
                    minLabel="0%"
                    maxLabel="100%"
                    sub={`${row.asmrRatePct}% ASMR · ${row.sessionsPlayed} sessions`}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Row 7: True Digital Submarine / Avionics 7x24 Listener Heatmap */}
          <CockpitDigitalHeatmap
            cells={data.listenerHeatmap.cells}
            maxSessions={data.listenerHeatmap.maxSessions}
            maxMinutes={data.listenerHeatmap.maxMinutes}
            peakLabel={data.listenerHeatmap.peakLabel}
          />

          <p className="text-[11px] font-mono text-[#618296]">
            App sessions exclude administrator dashboard traffic and honor Do Not Track and Global Privacy Control.
          </p>
        </div>
      )}
    </section>
  );
};
