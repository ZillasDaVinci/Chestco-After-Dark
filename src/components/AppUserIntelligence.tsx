import { useState } from 'react';
import type { Platform, PlatformReport } from '../lib/installIntelligence';
import { analyticsCsv, platformCSVRows, platformPercent } from '../lib/installIntelligence';
import { CockpitRadialGauge } from './CockpitGauges';

const fmt = (n: number) => n.toLocaleString();
const primary = ['Android', 'iOS'];
const displayName = (name: string) => (name === 'iOS' ? 'Apple iOS' : name);
const tile = 'border border-[#1B394B] bg-[#060B10] rounded-sm p-4';
const cell = 'py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap';

function DeviceCard({ platform: p, total }: { platform: Platform; total: number }) {
  const shareRatio = total > 0 ? p.lifetime / total : 0;
  return (
    <div className={tile + ' space-y-3'}>
      <CockpitRadialGauge
        label={displayName(p.name)}
        tag="OS"
        valueText={fmt(p.lifetime)}
        ratio={shareRatio}
        tone={p.name === 'iOS' ? 'cyan' : 'emerald'}
        minLabel="0%"
        maxLabel="100%"
        sub={`${platformPercent(p.lifetime, total)} of all lifetime installs`}
      />
      <dl className="space-y-1.5 text-xs font-mono text-[#8FB1C6] border-t border-[#142D3C] pt-2.5">
        {(
          [
            ['New in period', fmt(p.detected)],
            ['Active units', fmt(p.active)],
            ['Returning active', fmt(p.returning)],
            ['Returning share', platformPercent(p.returning, p.active)],
          ] as const
        ).map(([name, value]) => (
          <div className="flex justify-between gap-2" key={name}>
            <dt>{name}</dt>
            <dd className="text-[#6EE7FF] tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function AppUserIntelligence({ report }: { report: PlatformReport }) {
  const [chart, setChart] = useState('mobile');
  const platforms = report.platforms;
  const total = platforms.reduce((n, p) => n + p.lifetime, 0);
  const android = platforms.find((p) => p.name === 'Android')!;
  const ios = platforms.find((p) => p.name === 'iOS')!;
  const mobile = android.lifetime + ios.lifetime;
  const series = chart === 'mobile' ? primary : [chart];
  const max = Math.max(
    1,
    ...report.platformTrend.flatMap((d) => series.map((os) => d.counts[os] || 0))
  );

  const exportCSV = () => {
    const blob = new Blob(
      [analyticsCsv([['range', 'event', 'dimension', 'count', 'total'], ...platformCSVRows(report)])],
      { type: 'text/csv;charset=utf-8' }
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'chestco-app-user-intelligence-' + report.range + '.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="border-t border-[#173040] pt-5 space-y-4" aria-label="App User Intelligence">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h4 className="text-sm font-mono uppercase tracking-[0.16em] text-[#6EE7FF]">
          Platform Telemetry · App User Intelligence
        </h4>
        <button
          type="button"
          onClick={exportCSV}
          className="px-3 py-1.5 rounded-[2px] bg-[#04080D] border border-[#25546D] font-mono text-xs text-[#7CEBFF] hover:bg-[#34D8F8]/15 cursor-pointer"
        >
          EXPORT PLATFORM CSV
        </button>
      </div>
      <p className="text-xs font-mono text-[#7EA3B8]">
        Detected installations by operating system, not individual people.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <DeviceCard platform={android} total={total} />
        <DeviceCard platform={ios} total={total} />
      </div>

      <div className={tile}>
        <h5 className="text-xs font-mono uppercase tracking-[0.14em] text-[#6EE7FF]">
          Android vs. iOS · Lifetime Share
        </h5>
        {mobile > 0 ? (
          <>
            <div
              className="flex gap-[2px] h-3 mt-3 p-[2px] bg-[#03060A] border border-[#18384A] rounded-[2px] overflow-hidden"
              aria-label={
                'Android ' +
                platformPercent(android.lifetime, mobile) +
                ', iOS ' +
                platformPercent(ios.lifetime, mobile)
              }
            >
              <div
                className="bg-[#2EF2A8]"
                style={{
                  width: (100 * android.lifetime) / mobile + '%',
                  boxShadow: '0 0 8px rgba(46,242,168,0.45)',
                }}
              />
              <div
                className="bg-[#34D8F8]"
                style={{
                  width: (100 * ios.lifetime) / mobile + '%',
                  boxShadow: '0 0 8px rgba(52,216,248,0.45)',
                }}
              />
            </div>
            <div className="flex justify-between text-xs font-mono mt-2 text-[#C8E9F7]">
              <span className="text-[#6BFFCA]">Android {platformPercent(android.lifetime, mobile)}</span>
              <span className="text-[#6EE7FF]">iOS {platformPercent(ios.lifetime, mobile)}</span>
            </div>
          </>
        ) : (
          <p className="text-xs font-mono text-[#6E92A8] mt-2">No Android or iOS installations detected yet.</p>
        )}
      </div>

      <div className={tile}>
        <h5 className="text-xs font-mono uppercase tracking-[0.14em] text-[#6EE7FF] mb-2">
          All Operating Systems
        </h5>
        <div className="overflow-x-auto">
          <table className="w-full text-xs font-mono text-[#D4ECF7]">
            <thead>
              <tr className="text-[#5F8BA3] border-b border-[#142D3C]">
                <th className="text-left py-2 px-1">Platform</th>
                {['Lifetime', 'New', 'Active', 'Returning', 'Return %'].map((t) => (
                  <th key={t} className={cell} scope="col">
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {platforms.map((p) => (
                <tr key={p.name} className="border-t border-[#112635]">
                  <th scope="row" className="text-left font-normal py-2 px-1 text-[#6EE7FF] whitespace-nowrap">
                    {displayName(p.name)}
                  </th>
                  <td className={cell}>{fmt(p.lifetime)}</td>
                  <td className={cell}>{fmt(p.detected)}</td>
                  <td className={cell + ' text-[#6BFFCA]'}>{fmt(p.active)}</td>
                  <td className={cell}>{fmt(p.returning)}</td>
                  <td className={cell + ' text-[#FFD479]'}>{platformPercent(p.returning, p.active)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className={tile}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h5 className="text-xs font-mono uppercase tracking-[0.14em] text-[#6EE7FF]">
            Daily Installation Growth · Selected Period
          </h5>
          <select
            aria-label="Operating system growth series"
            value={chart}
            onChange={(e) => setChart(e.target.value)}
            className="bg-[#04080D] text-[#7CEBFF] font-mono border border-[#244E66] px-2 py-1 text-xs rounded-[2px]"
          >
            <option value="mobile">Android &amp; iOS</option>
            {platforms.map((p) => (
              <option key={p.name} value={p.name}>
                {displayName(p.name)}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-3 mt-3 text-xs font-mono text-[#8FB1C6]">
          {series.map((os, i) => (
            <span key={os} className="flex items-center gap-1.5">
              <span className={'w-2 h-2 inline-block ' + (i === 0 ? 'bg-[#2EF2A8]' : 'bg-[#34D8F8]')} />
              {displayName(os)}
            </span>
          ))}
        </div>
        <div className="overflow-x-auto mt-3 bg-[#03070B] border border-[#143040] p-2.5 rounded-[2px]">
          <div
            className="flex items-end gap-1 h-24"
            style={{ minWidth: Math.max(0, report.platformTrend.length * 10) }}
            aria-label="Daily installation counts in UTC"
          >
            {report.platformTrend.map((day) => (
              <div
                key={day.name}
                className="flex flex-1 items-end gap-px h-full"
                title={day.name + ': ' + series.map((os) => os + ' ' + (day.counts[os] || 0)).join(', ')}
              >
                {series.map((os, i) => (
                  <div
                    key={os}
                    className={'flex-1 ' + (i === 0 ? 'bg-[#2EF2A8]' : 'bg-[#34D8F8]')}
                    style={{
                      height: (day.counts[os] || 0) > 0 ? Math.max(3, (100 * (day.counts[os] || 0)) / max) + '%' : '2px',
                      opacity: (day.counts[os] || 0) > 0 ? 0.92 : 0.25,
                    }}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
        <div className="flex justify-between text-[10px] font-mono text-[#5F8BA3] mt-2">
          <span>{report.platformTrend[0]?.name}</span>
          <span>{report.platformTrend.at(-1)?.name}</span>
        </div>
      </div>
    </div>
  );
}
