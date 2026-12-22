import { Globe2 } from 'lucide-react';
import type { ListenerArea } from '../lib/ambienceGeo';

function Areas({ title, areas }: { title: string; areas: ListenerArea[] }) {
  const asmrTotal = areas.reduce((n, area) => n + area.asmr, 0);
  return (
    <div className="min-w-0 rounded-sm border border-[#9B8050]/20 bg-[#0F1115] p-3 sm:p-4">
      <h5 className="text-sm text-[#E8D9B9] font-medium">{title}</h5>
      {!areas.length ? (
        <p className="mt-3 text-xs text-[#E5E5E5]/65">No U.S. playback recorded in this period.</p>
      ) : (
        <div className="mt-2 max-h-72 overflow-auto" tabIndex={0} role="region" aria-label={title}>
          <table className="w-full text-right text-xs tabular-nums" aria-label={title + ' by listening time'}>
            <thead className="sticky top-0 bg-[#0F1115] text-[#B7A27B]">
              <tr className="text-[11px] uppercase tracking-wider">
                <th className="text-left py-2 font-medium" scope="col">Location</th>
                <th className="pl-2 font-medium" scope="col">10s+</th>
                <th className="pl-2 font-medium text-[#F0D293]" scope="col">3m+</th>
                <th className="pl-2 font-medium" scope="col">10m+</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-[#E5E5E5]/85">
              {areas.map(area => (
                <tr key={area.code}>
                  <th scope="row" className="py-2.5 text-left font-normal [overflow-wrap:anywhere]">
                    {area.name}
                    {asmrTotal > 0 && (
                      <div aria-hidden="true" className="mt-1 h-1 overflow-hidden rounded-full bg-white/5">
                        <div className="h-full bg-[#C0A36A]" style={{ width: (100 * area.asmr / asmrTotal) + '%' }} />
                      </div>
                    )}
                  </th>
                  <td className="pl-2 font-mono">{area.plays.toLocaleString()}</td>
                  <td className="pl-2 font-mono text-[#F0D293]">{area.asmr.toLocaleString()}</td>
                  <td className="pl-2 font-mono">{area.deep.toLocaleString()}</td>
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
    <section aria-label="ASMR listener locations" className="space-y-2">
      <h4 className="flex items-center gap-1.5 text-sm font-medium text-[#D8C7A3]">
        <Globe2 className="h-4 w-4 text-[#C0A36A]" aria-hidden="true" />
        ASMR Listener Locations
      </h4>
      <p className="text-xs leading-relaxed text-[#E5E5E5]/70">
        10 seconds of playback counts as a listen. ASMR starts at 3 minutes on one page and deep ASMR at 10 minutes.
        Each session counts once per milestone. Gold bars show the share of 3-minute sessions in each table.
      </p>
      {loading ? <p role="status" className="text-xs text-[#D8C7A3]">Loading listener locations…</p>
        : error || !locations ? (
          <p role="alert" className="text-xs text-amber-200">
            {error || 'Listener locations are unavailable. Refresh the dashboard to try again.'}
          </p>
        ) : !locations.countries.length ? (
          <p className="rounded-sm border border-[#9B8050]/20 bg-[#0F1115] p-4 text-xs text-[#E5E5E5]/70">
            No location counts yet for this period. The first 10 seconds of new playback will populate the report.
          </p>
        ) : (
          <div className="grid min-w-0 gap-3 lg:grid-cols-2">
            <Areas title="Countries" areas={locations.countries} />
            <Areas title="U.S. states and territories" areas={locations.states} />
          </div>
        )}
      <p className="text-[11px] leading-relaxed text-[#E5E5E5]/60">
        Approximate network locations only. Counts start at launch and include the camera and Ghost Hunt players.
        Locations count milestones reached during this period. The app report counts sessions by start time. VPNs can change the reported area.
      </p>
    </section>
  );
}
