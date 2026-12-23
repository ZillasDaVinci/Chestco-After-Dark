import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { workerApiUrl } from '../lib/assets';
import { AppUserIntelligence } from './AppUserIntelligence';
import type { Platform, PlatformDay, PlatformReport } from '../lib/installIntelligence';
import {
  CockpitDigitalReadout,
  CockpitRadialGauge,
  CockpitSignalBars,
} from './CockpitGauges';

type Row = { name: string; count: number };
type Retention = {
  days: number;
  eligible: number;
  returned: number;
  platforms: { os: string; eligible: number; returned: number }[];
};
type Summary = {
  lifetime: number;
  detected: number;
  active: number;
  returning: number;
  devices: Row[];
  systems: Row[];
  trend: Row[];
  platforms?: Platform[];
  platformTrend?: PlatformDay[];
  retention?: Retention[];
};

export function InstallIntelligence({
  user,
  range,
  refresh,
  visits,
  onPlatformReport,
}: {
  user: User;
  range: string;
  refresh: number;
  visits?: number;
  onPlatformReport: (report: PlatformReport | null) => void;
}) {
  const [data, setData] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setData(null);
    onPlatformReport(null);
    void (async () => {
      try {
        const token = await user.getIdToken();
        const response = await fetch(
          workerApiUrl('/api/installations/summary?range=' + encodeURIComponent(range)),
          {
            headers: { Authorization: 'Bearer ' + token },
            signal: controller.signal,
            cache: 'no-store',
          }
        );
        if (!response.ok)
          throw new Error(
            response.status === 401 || response.status === 403
              ? 'Administrator access could not be verified (HTTP ' + response.status + ').'
              : 'Installation reporting unavailable (HTTP ' + response.status + ').'
          );
        const result = await response.json();
        if (
          typeof result.lifetime !== 'number' ||
          !Array.isArray(result.devices) ||
          !Array.isArray(result.systems) ||
          !Array.isArray(result.trend)
        )
          throw new Error('Installation reporting is not active.');
        if (!controller.signal.aborted) {
          setData(result);
          if (
            Array.isArray(result.platforms) &&
            ['Android', 'iOS'].every((os) =>
              result.platforms.some((p: Platform) => p.name === os)
            ) &&
            Array.isArray(result.platformTrend)
          ) {
            onPlatformReport({
              range,
              platforms: result.platforms,
              platformTrend: result.platformTrend,
            });
          }
        }
      } catch (e) {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : 'Installation reporting unavailable.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [user, range, refresh, onPlatformReport]);

  const totalDevices = Math.max(1, ...(data?.devices || []).map((d) => d.count));

  return (
    <section className="p-4 sm:p-5 bg-[#0A1016] border border-[#1E3B4D] rounded-sm space-y-5 min-w-0 max-w-full overflow-hidden">
      <div className="border-b border-[#173040] pb-3">
        <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#34D8F8]">
          FLEET DEPLOYMENT TELEMETRY · PWA UNITS
        </div>
        <h3 className="mt-1 text-xl sm:text-2xl font-editorial text-[#E5F4FA]">
          App Installation Intelligence
        </h3>
        <p className="text-xs text-[#8FB1C6] mt-1">
          Detected PWA installs and standalone launches across mobile and desktop units.
        </p>
      </div>

      {loading && (
        <p role="status" className="text-xs font-mono text-[#6EE7FF]">
          POLLING INSTALLATION REGISTRY…
        </p>
      )}
      {error && (
        <p role="status" className="text-xs font-mono text-[#FFD479]">
          {error} No totals are estimated.
        </p>
      )}

      {data && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <CockpitDigitalReadout label="Lifetime Detected" value={data.lifetime} tone="emerald" tag="TOT" />
            <CockpitDigitalReadout label="New in Period" value={data.detected} tone="cyan" tag="NEW" />
            <CockpitDigitalReadout label="Active Units" value={data.active} tone="amber" tag="ACT" />
            <CockpitRadialGauge
              label="Returning Share"
              tag="RET"
              valueText={data.active > 0 ? `${Math.round((100 * data.returning) / data.active)}%` : '0%'}
              ratio={data.active > 0 ? data.returning / data.active : 0}
              tone="emerald"
              minLabel="0%"
              maxLabel="100%"
              sub={`${data.returning.toLocaleString()} returning units`}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {(['phone', 'desktop', 'tablet', 'unknown'] as const).map((d) => {
              const cnt = data.devices.find((r) => r.name === d)?.count || 0;
              const nameMap = {
                phone: 'Phones',
                desktop: 'PC / Mac',
                tablet: 'Tablets',
                unknown: 'Other / Unknown',
              };
              return (
                <CockpitDigitalReadout
                  key={d}
                  label={nameMap[d]}
                  value={cnt}
                  tone={d === 'phone' ? 'emerald' : d === 'desktop' ? 'cyan' : 'amber'}
                  ratio={cnt / totalDevices}
                />
              );
            })}
          </div>

          {typeof visits === 'number' && visits > 0 && (
            <p className="text-xs font-mono text-[#7EA3B8] tabular-nums bg-[#050A0F] border border-[#183547] px-3 py-2 rounded-[2px]">
              INSTALL RATIO: <span className="text-[#6BFFCA]">{((data.detected / visits) * 100).toFixed(1)}</span> detected installs per 100 website visits
            </p>
          )}

          {/* Installed-app retention radial gauges */}
          <div className="space-y-3 border-t border-[#173040] pt-4">
            <h4 className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#6EE7FF]">
              Installed-App Retention Gauges · Exact Return Day
            </h4>
            {Array.isArray(data.retention) ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {data.retention.map((r) => {
                  const pctNum = r.eligible ? (100 * r.returned) / r.eligible : 0;
                  const osSummary = ['Android', 'iOS']
                    .map((os) => {
                      const row = r.platforms.find((p) => p.os === os);
                      const osPct = row?.eligible
                        ? ((100 * row.returned) / row.eligible).toFixed(0) + '%'
                        : '—';
                      return `${os} ${osPct}`;
                    })
                    .join(' · ');
                  return (
                    <CockpitRadialGauge
                      key={r.days}
                      label={`Day ${r.days} Retention`}
                      tag={`D+${r.days}`}
                      valueText={r.eligible ? pctNum.toFixed(1) + '%' : '—'}
                      ratio={pctNum / 100}
                      tone={r.days === 1 ? 'emerald' : r.days === 7 ? 'cyan' : 'amber'}
                      minLabel="0%"
                      maxLabel="100%"
                      sub={`${r.returned}/${r.eligible} units · ${osSummary}`}
                    />
                  );
                })}
              </div>
            ) : (
              <p className="text-xs font-mono text-[#6E92A8]">Daily retention data is not yet available.</p>
            )}
          </div>

          <div className="space-y-2">
            <h4 className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#6EE7FF]">
              Operating Systems · Selected Period
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {data.systems.map((r) => (
                <CockpitDigitalReadout key={r.name} label={r.name} value={r.count} tone="cyan" />
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#6EE7FF]">
              Daily Detected Installations · Last 30 Days
            </h4>
            <CockpitSignalBars
              items={data.trend.map((r) => ({
                key: r.name,
                label: r.name,
                value: r.count,
                title: `${r.name}: ${r.count}`,
              }))}
              tone="emerald"
              ariaLabel="Daily installation growth chart"
              heightClass="h-32"
            />
          </div>

          <p className="text-[11px] font-mono text-[#618296]">
            Active means at least one installed-mode launch in the selected period. Deduplicated per browser installation ID.
          </p>

          {Array.isArray(data.platforms) &&
          ['Android', 'iOS'].every((os) => data.platforms?.some((p) => p.name === os)) &&
          Array.isArray(data.platformTrend) ? (
            <AppUserIntelligence
              report={{ range, platforms: data.platforms, platformTrend: data.platformTrend }}
            />
          ) : (
            <p className="text-xs font-mono text-[#6EE7FF]">
              Platform lifetime and active-device reporting is not available yet.
            </p>
          )}
        </>
      )}
    </section>
  );
}
