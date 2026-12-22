import React, { useEffect, useState } from 'react';
import {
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

function renderSoundIcon(sound: SoundChannelKey) {
  switch (sound) {
    case 'wind':
      return <Wind className="w-3.5 h-3.5 text-[#D8C7A3] shrink-0" aria-hidden="true" />;
    case 'crickets':
      return <Moon className="w-3.5 h-3.5 text-[#D8C7A3] shrink-0" aria-hidden="true" />;
    case 'rain':
      return <CloudRain className="w-3.5 h-3.5 text-[#88A8C2] shrink-0" aria-hidden="true" />;
    case 'thunder':
      return <CloudLightning className="w-3.5 h-3.5 text-[#A7B9D9] shrink-0" aria-hidden="true" />;
    case 'fireplace':
      return <Flame className="w-3.5 h-3.5 text-[#D98A4E] shrink-0" aria-hidden="true" />;
    case 'woods':
      return <Trees className="w-3.5 h-3.5 text-[#84A98C] shrink-0" aria-hidden="true" />;
    case 'owls':
      return <Bird className="w-3.5 h-3.5 text-[#D4B483] shrink-0" aria-hidden="true" />;
  }
}

function renderDeviceIcon(deviceType: string) {
  if (deviceType === 'ipad' || deviceType === 'android-tablet') {
    return <Tablet className="w-3.5 h-3.5 text-[#C0A36A] shrink-0" aria-hidden="true" />;
  }
  if (deviceType === 'iphone' || deviceType === 'android-phone' || deviceType === 'mobile-legacy') {
    return <Smartphone className="w-3.5 h-3.5 text-[#C0A36A] shrink-0" aria-hidden="true" />;
  }
  return <Laptop className="w-3.5 h-3.5 text-[#9B8050] shrink-0" aria-hidden="true" />;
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

function StatCard({
  title,
  value,
  sub,
  accent = 'brass',
}: {
  title: string;
  value: string | number;
  sub?: string;
  accent?: 'brass' | 'gold' | 'crimson';
}) {
  const borderCls =
    accent === 'gold'
      ? 'border-[#D8B468]/70'
      : accent === 'crimson'
      ? 'border-[#B32632]/70'
      : 'border-[#9B8050]/40';
  return (
    <div className={`bg-[#0F1115] border-l-2 ${borderCls} p-3.5`}>
      <div className="text-[11px] uppercase tracking-wider text-[#B7A27B]">{title}</div>
      <div className="mt-1 text-2xl sm:text-3xl font-mono text-[#F0E4CC] break-words tabular-nums">
        {value}
      </div>
      {sub && <div className="mt-1 text-[11px] text-[#E5E5E5]/55">{sub}</div>}
    </div>
  );
}

type AmbienceProps = {
  range: string;
  geoRows?: ListenerMetric[];
  geoLoading: boolean;
  geoError: string;
};

export const AmbienceAnalyticsPanel: React.FC<AmbienceProps> = ({
  range, geoRows, geoLoading, geoError,
}) => {
  const locations = Array.isArray(geoRows) ? listenerLocations(geoRows) : null;
  const [read] = useState(createAmbienceReader);
  const [scanned, setScanned] = useState(0);
  const [data, setData] = useState<AmbienceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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
    if (data) rows.push(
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
      ...data.topPages.map((p) => [range, 'top_page_minutes', p.page, p.totalMinutes]),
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

  return (
    <section
      className="bg-[#15171B] border border-[#9B8050]/25 rounded-sm p-5 space-y-5"
      aria-label="Night Ambience and ASMR Listener Tracker"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Headphones className="w-4 h-4 text-[#C0A36A]" aria-hidden="true" />
            <h3 className="font-editorial text-xl text-[#D8C7A3]">
              Night Ambience &amp; ASMR Listener Tracker
            </h3>
          </div>
          <p className="text-xs text-[#E5E5E5]/65 mt-1">
            Explore where people listen, which sounds they choose, and how long they keep the ambience playing.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-mono uppercase tracking-wider text-[#C0A36A] bg-[#0F1115] border border-[#9B8050]/30 px-2.5 py-1 rounded-sm">
            {data ? data.totalSessions.toLocaleString() + ' app sessions' : 'Listener report'} · {range}
          </span>
          {!loading && !geoLoading && ((data?.totalSessions ?? 0) > 0 || !!locations?.countries.length) && (
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-sm border border-[#9B8050]/40 px-2.5 py-1 text-xs text-[#E8D9B9] hover:bg-[#9B8050]/15 cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{!data ? 'Export locations CSV' : !locations ? 'Export app CSV' : 'Export CSV'}</span>
            </button>
          )}
        </div>
      </div>

      <ListenerLocations locations={locations} loading={geoLoading} error={geoError} />

      {loading ? (
        <p role="status" className="text-xs text-[#D8C7A3]">
          {scanned ? 'Counting listening sessions… ' + scanned.toLocaleString() + ' processed' : 'Loading night ambience and ASMR sessions…'}
        </p>
      ) : error ? (
        <p role="alert" className="text-xs text-amber-200">
          {error}
        </p>
      ) : !data || data.totalSessions === 0 ? (
        <div className="bg-[#0F1115] border border-white/8 rounded-sm p-4 text-xs text-[#E5E5E5]/65">
          No ambience listening or mute sessions recorded for this time window yet. Data records automatically as visitors unlock the midnight audio or click the floating mute icon (admin views are excluded).
        </div>
      ) : (
        <div className="space-y-5">
          {/* Row 1: ASMR Detection */}
          <div>
            <h4 className="text-sm font-medium text-[#D8C7A3] mb-2 flex items-center gap-1.5">
              <Moon className="w-3.5 h-3.5 text-[#C0A36A]" aria-hidden="true" />
              <span>ASMR &amp; Ambient Chill-Out Signals</span>
            </h4>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <StatCard
                title="ASMR sessions (3m+ 1 page)"
                value={data.asmrSessions.toLocaleString()}
                sub={`${data.asmrRatePct}% of audio listeners`}
                accent="gold"
              />
              <StatCard
                title="Deep ASMR / Sleep (10m+)"
                value={data.deepAsmrSessions.toLocaleString()}
                sub="Parked 10+ min on one screen"
                accent="gold"
              />
              <StatCard
                title="Pure ASMR (no narration)"
                value={data.pureAsmrSessions.toLocaleString()}
                sub="Ambient soundscape only, no podcast"
              />
              <StatCard
                title="Background tab listeners"
                value={data.backgroundListeners.toLocaleString()}
                sub="Kept audio running while tabbed away"
              />
            </div>
          </div>

          {/* Row 2: Mute & Sound Controls */}
          <div>
            <h4 className="text-sm font-medium text-[#D8C7A3] mb-2 flex items-center gap-1.5">
              <VolumeX className="w-3.5 h-3.5 text-[#B32632]" aria-hidden="true" />
              <span>Audio On vs. Turned Off Behavior</span>
            </h4>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <StatCard
                title="Sessions w/ audio playing"
                value={data.audioStartedSessions.toLocaleString()}
                sub={`Out of ${data.totalSessions.toLocaleString()} tracked`}
              />
              <StatCard
                title="Turned audio off (muted)"
                value={data.mutedSessions.toLocaleString()}
                sub={`${data.muteRatePct}% mute rate`}
                accent="crimson"
              />
              <StatCard
                title="Instant mutes (< 15s)"
                value={data.instantMuteSessions.toLocaleString()}
                sub={
                  data.avgTimeToMuteSeconds !== null
                    ? `Avg time to mute: ${fmtDuration(data.avgTimeToMuteSeconds)}`
                    : 'No mutes recorded'
                }
                accent="crimson"
              />
              <StatCard
                title="Turned back on (unmuted)"
                value={data.unmutedSessions.toLocaleString()}
                sub="Muted first, then re-enabled"
              />
            </div>
          </div>

          {/* Row 3: Listening Depth */}
          <div>
            <h4 className="text-sm font-medium text-[#D8C7A3] mb-2 flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5 text-[#C0A36A]" aria-hidden="true" />
              <span>Listening Duration &amp; Splash Bat-Watchers</span>
            </h4>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <StatCard
                title="Total ambience time"
                value={fmtMinutes(data.totalListenMinutes)}
                sub="Combined soundscape playback"
              />
              <StatCard
                title="Avg listen / session"
                value={fmtDuration(data.avgListenSeconds)}
                sub="Across audio-active sessions"
              />
              <StatCard
                title="Avg longest 1-page stay"
                value={fmtDuration(data.avgMaxSinglePageSeconds)}
                sub="Longest continuous page dwell w/ sound"
              />
              <StatCard
                title="Splash screen lingers (45s+)"
                value={data.splashLingers.toLocaleString()}
                sub="Watched bats & listened on splash"
              />
            </div>
          </div>

          {/* Row 4: Most Popular Sounds & Detailed Listener Devices */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Most Popular Sounds & Presets */}
            <div className="bg-[#0F1115] border border-white/8 rounded-sm p-4 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm text-[#D8C7A3] font-medium flex items-center gap-1.5">
                    <Music className="w-3.5 h-3.5 text-[#C0A36A]" aria-hidden="true" />
                    <span>Most Popular ASMR Sounds</span>
                  </h4>
                  <p className="text-[11px] text-[#E5E5E5]/55 mt-0.5">
                    Ranked by total active playback time across all 7 sound channels.
                  </p>
                </div>
                {data.mostPopularSound && (
                  <span className="shrink-0 text-[10px] font-mono uppercase tracking-wider bg-[#C0A36A]/15 border border-[#C0A36A]/45 text-[#EFE3C8] px-2 py-0.5 rounded-sm">
                    #1 {SOUND_LABELS[data.mostPopularSound.sound]}
                  </span>
                )}
              </div>

              <div className="space-y-2.5">
                {data.soundPopularity.map((row, idx) => (
                  <div key={row.sound}>
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="text-[#E5E5E5]/85 flex items-center gap-1.5 min-w-0">
                        {renderSoundIcon(row.sound)}
                        <span className="truncate">{SOUND_LABELS[row.sound]}</span>
                        {idx === 0 && row.totalMinutes > 0 && (
                          <span className="text-[10px] font-mono text-[#D8B468]">· Top</span>
                        )}
                      </span>
                      <span className="font-mono tabular-nums text-[#D8C7A3] shrink-0">
                        {fmtMinutes(row.totalMinutes)} ({row.sessionsPlayed})
                      </span>
                    </div>
                    <div className="h-1.5 mt-1 bg-[#9B8050]/12">
                      <div
                        className={`h-1.5 ${
                          idx === 0
                            ? 'bg-gradient-to-r from-[#8E7344] to-[#E6C67A]'
                            : 'bg-gradient-to-r from-[#655234] to-[#C0A36A]'
                        }`}
                        style={{
                          width: `${
                            row.totalMinutes > 0
                              ? Math.max(4, (100 * row.totalMinutes) / maxSoundMinutes)
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {data.presetPopularity.length > 0 && (
                <div className="pt-3 border-t border-white/8">
                  <div className="text-[11px] uppercase tracking-wider text-[#B7A27B] mb-2">
                    Top Soundscape Presets
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {data.presetPopularity.map((p) => (
                      <span
                        key={p.preset}
                        className="inline-flex items-center gap-1.5 px-2 py-1 text-[11px] bg-[#171A21] border border-[#9B8050]/25 rounded-sm text-[#E5E5E5]/85"
                      >
                        <span>{PRESET_LABELS[p.preset] || p.preset}</span>
                        <span className="font-mono text-[10px] text-[#C0A36A] tabular-nums">
                          {p.sessions} · {fmtMinutes(p.totalMinutes)}
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Detailed Device Breakdown */}
            <div className="bg-[#0F1115] border border-white/8 rounded-sm p-4 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm text-[#D8C7A3] font-medium flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-[#C0A36A]" aria-hidden="true" />
                    <span>Listener Device Breakdown</span>
                  </h4>
                  <p className="text-[11px] text-[#E5E5E5]/55 mt-0.5">
                    Devices visitors are listening from (mobile vs. desktop &amp; platform).
                  </p>
                </div>
                <span className="font-mono text-[11px] text-[#E5E5E5]/70 tabular-nums shrink-0">
                  {data.mobileSessions} Mobile · {data.desktopSessions} Desktop
                </span>
              </div>

              <div className="h-2 rounded-full overflow-hidden bg-[#1D2026] flex">
                <div
                  className="h-full bg-[#C0A36A]"
                  style={{
                    width: `${
                      data.totalSessions > 0
                        ? (100 * data.mobileSessions) / data.totalSessions
                        : 50
                    }%`,
                  }}
                />
                <div
                  className="h-full bg-[#6E5C3E]"
                  style={{
                    width: `${
                      data.totalSessions > 0
                        ? (100 * data.desktopSessions) / data.totalSessions
                        : 50
                    }%`,
                  }}
                />
              </div>

              {data.deviceBreakdown.length === 0 ? (
                <p className="text-xs text-[#E5E5E5]/60">No device telemetry recorded yet.</p>
              ) : (
                <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                  {data.deviceBreakdown.map((d) => {
                    const pct =
                      data.totalSessions > 0
                        ? Math.round((d.sessions / data.totalSessions) * 100)
                        : 0;
                    return (
                      <div key={d.deviceType}>
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className="text-[#E5E5E5]/85 flex items-center gap-1.5 min-w-0">
                            {renderDeviceIcon(d.deviceType)}
                            <span className="truncate">
                              {DEVICE_LABELS[d.deviceType] || d.deviceType}
                            </span>
                            {d.asmrSessions > 0 && (
                              <span className="text-[10px] font-mono text-[#D8B468]">
                                · {d.asmrSessions} ASMR
                              </span>
                            )}
                          </span>
                          <span className="font-mono tabular-nums text-[#D8C7A3] shrink-0">
                            {d.sessions.toLocaleString()} ({pct}%) · {fmtMinutes(d.totalMinutes)}
                          </span>
                        </div>
                        <div className="h-1 mt-1 bg-[#9B8050]/12">
                          <div
                            className="h-1 bg-gradient-to-r from-[#6D4F2E] to-[#C0A36A]"
                            style={{
                              width: `${Math.max(4, (100 * d.sessions) / maxDeviceSessions)}%`,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Row 5: Top Chill Spot Pages + Time of Day */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="bg-[#0F1115] border border-white/8 rounded-sm p-4">
              <h4 className="text-sm text-[#D8C7A3] font-medium mb-3">
                Top “Chill Spot” Pages (Longest Audio Stay)
              </h4>
              {data.topPages.length === 0 ? (
                <p className="text-xs text-[#E5E5E5]/60">No page listening data yet.</p>
              ) : (
                <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                  {data.topPages.map((p) => (
                    <div key={p.page}>
                      <div className="flex justify-between gap-3 text-xs">
                        <span className="text-[#E5E5E5]/85">
                          {PAGE_LABELS[p.page] || p.page}
                          {p.asmrSessions > 0 && (
                            <span className="ml-1.5 text-[10px] font-mono text-[#D8B468]">
                              · {p.asmrSessions} ASMR
                            </span>
                          )}
                        </span>
                        <span className="font-mono tabular-nums text-[#D8C7A3] shrink-0">
                          {fmtMinutes(p.totalMinutes)} ({p.sessions})
                        </span>
                      </div>
                      <div className="h-1 mt-1 bg-[#9B8050]/12">
                        <div
                          className="h-1 bg-gradient-to-r from-[#75603C] to-[#D8B468]"
                          style={{ width: `${Math.max(4, (100 * p.totalMinutes) / maxPageMinutes)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-[#0F1115] border border-white/8 rounded-sm p-4">
              <h4 className="text-sm text-[#D8C7A3] font-medium mb-3">
                Listening Window (Chester County ET)
              </h4>
              <div className="space-y-2.5">
                {(
                  [
                    ['Late-Night ASMR (10 PM – 4 AM)', data.timeOfDay.lateNight],
                    ['Evening (5 PM – 9 PM)', data.timeOfDay.evening],
                    ['Daytime (5 AM – 4 PM)', data.timeOfDay.daytime],
                  ] as const
                ).map(([label, val]) => (
                  <div key={label}>
                    <div className="flex justify-between gap-3 text-xs">
                      <span className="text-[#E5E5E5]/85">{label}</span>
                      <span className="font-mono tabular-nums text-[#D8C7A3]">
                        {val.toLocaleString()}
                      </span>
                    </div>
                    <div className="h-1 mt-1 bg-[#9B8050]/12">
                      <div
                        className="h-1 bg-gradient-to-r from-[#6D4F2E] to-[#C0A36A]"
                        style={{ width: `${Math.max(val > 0 ? 4 : 0, (100 * val) / maxTimeBucket)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <p className="text-[11px] text-[#E5E5E5]/50">
            App sessions exclude time on the admin dashboard and honor Do Not Track and Global Privacy Control.
            {' '}Includes all app sessions started in the selected period. Refresh to update the counts.
          </p>
        </div>
      )}
    </section>
  );
};
