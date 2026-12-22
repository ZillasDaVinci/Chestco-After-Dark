import { Globe2 } from 'lucide-react';
import type { ListenerArea } from '../lib/ambienceGeo';
import { CockpitLedBar } from './CockpitGauges';

function Areas({ title, areas }: { title: string; areas: ListenerArea[] }) {
  const asmrTotal = areas.reduce((n, area) => n + area.asmr, 0);
  return (
    <div className="min-w-0 rounded-sm border border-[#1B394B] bg-[#060B10] p-3 sm:p-4">
      <h5 className="text-xs font-mono uppercase tracking-[0.14em] text-[#6EE7FF] border-b border-[#142D3C] pb-2">
        {title}
      </h5>
      {!areas.length ? (
        <p className="mt-3 text-xs font-mono text-[#6E92A8]">No U.S. playback recorded in this period.</p>
      ) : (
        <div className="mt-2 max-h-72 overflow-auto" tabIndex={0} role="region" aria-label={title}>
          <table className="w-full text-right text-xs font-mono tabular-nums" aria-label={title + ' by listening time'}>
            <thead className="sticky top-0 bg-[#060B10] text-[#5F8BA3]">
              <tr className="text-[10px] uppercase tracking-wider border-b border-[#142D3C]">
                <th className="text-left py-2 font-medium" scope="col">Sector</th>
                <th className="pl-2 font-medium" scope="col">10s+</th>
                <th className="pl-2 font-medium text-[#6BFFCA]" scope="col">3m+</th>
                <th className="pl-2 font-medium text-[#FFD479]" scope="col">10m+</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#112635] text-[#D4ECF7]">
              {areas.map((area) => (
                <tr key={area.code} className="hover:bg-[#0C1924]/70">
                  <th scope="row" className="py-2.5 text-left font-normal [overflow-wrap:anywhere]">
                    <div>{area.name}</div>
                    {asmrTotal > 0 && (
                      <div className="mt-1 max-w-[160px]">
                        <CockpitLedBar
                          ratio={area.asmr / asmrTotal}
                          segments={14}
                          tone="emerald"
                          heightClass="h-1"
                        />
                      </div>
                    )}
                  </th>
                  <td className="pl-2 text-[#8FB1C6]">{area.plays.toLocaleString()}</td>
                  <td className="pl-2 text-[#6BFFCA]">{area.asmr.toLocaleString()}</td>
                  <td className="pl-2 text-[#FFD479]">{area.deep.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

type Props = {
  locations: { countries: ListenerArea[]; states: ListenerArea[] } | null;
  loading: boolean;
  error: string;
};

export function ListenerLocations({ locations, loading, error }: Props) {
  return (
    <section aria-label="ASMR listener locations" className="space-y-2.5">
      <h4 className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.18em] text-[#6EE7FF]">
        <Globe2 className="h-3.5 w-3.5 text-[#34D8F8]" aria-hidden="true" />
        <span>Geo-Telemetry · ASMR Listener Sectors</span>
      </h4>
      <p className="text-xs leading-relaxed text-[#7EA3B8]">
        10s playback logs a listen · 3m+ locks ASMR · 10m+ locks Deep ASMR. Emerald LED bars show sector share of 3-minute sessions.
      </p>
      {loading ? (
        <p role="status" className="text-xs font-mono text-[#6EE7FF]">
          ACQUIRING LISTENER GEO-SECTORS…
        </p>
      ) : error || !locations ? (
        <p role="alert" className="text-xs font-mono text-[#FFD479]">
          {error || 'Listener locations are unavailable. Refresh the dashboard to try again.'}
        </p>
      ) : !locations.countries.length ? (
        <p className="rounded-sm border border-[#1B394B] bg-[#060B10] p-4 text-xs font-mono text-[#7EA3B8]">
          No location counts yet for this period. The first 10 seconds of new playback will populate the report.
        </p>
      ) : (
        <div className="grid min-w-0 gap-3 lg:grid-cols-2">
          <Areas title="Countries" areas={locations.countries} />
          <Areas title="U.S. States &amp; Territories" areas={locations.states} />
        </div>
      )}
      <p className="text-[11px] font-mono leading-relaxed text-[#5D8094]">
        Approximate network locations only. Includes camera and Ghost Hunt players. VPNs can shift reported sectors.
      </p>
    </section>
  );
}
