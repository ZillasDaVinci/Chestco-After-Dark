import React from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  getCountFromServer,
  getDocsFromServer,
  limit,
  or,
  query,
  Timestamp,
  where,
  type QueryConstraint,
} from 'firebase/firestore';
import { auth, db, isVerifiedAdminEmail } from '../lib/firebase';
import { DAY, utcStart, summarizeGrowth, type GrowthData, type GrowthRow } from '../lib/growthReport';
import { CockpitDigitalReadout, CockpitRadialGauge } from './CockpitGauges';

const MAX_ROWS = 2000;
const count = async (path: string, ...filters: QueryConstraint[]) =>
  (await getCountFromServer(query(collection(db, path), ...filters))).data().count;

async function bounded<T>(
  path: string,
  field: string,
  start: number,
  project: (id: string, data: Record<string, any>) => T
) {
  const since = where(field, '>=', Timestamp.fromMillis(start));
  const n = await count(path, since);
  if (n > MAX_ROWS) throw Error('limit');
  if (!n) return [];
  const page = await getDocsFromServer(query(collection(db, path), since, limit(MAX_ROWS + 1)));
  if (page.size > MAX_ROWS) throw Error('limit');
  return page.docs.map((row) => project(row.id, row.data()));
}

export async function loadGrowth(user: User, days: number): Promise<GrowthData> {
  if (
    user.isAnonymous ||
    user.uid !== auth.currentUser?.uid ||
    !isVerifiedAdminEmail(user.email, user.emailVerified)
  )
    throw Error('Administrator required');
  const warnings: string[] = [];
  const safe = async <T,>(name: string, job: Promise<T>) => {
    try {
      return await job;
    } catch (e) {
      warnings.push(
        name +
          ((e as Error).message === 'limit'
            ? ' exceeds the report limit. Select a shorter period.'
            : ' unavailable.')
      );
      return null;
    }
  };
  const now = Date.now(),
    start = utcStart(now, days),
    previous = start - days * DAY;
  const from = where('createdAt', '>=', Timestamp.fromMillis(start));
  const [total, recent, prior, contributions, subscribers, activity, registrations] =
    await Promise.all([
      safe('Profile total', count('users')),
      safe('New registrations', count('users', from)),
      safe(
        'Earlier registrations',
        count(
          'users',
          where('createdAt', '>=', Timestamp.fromMillis(previous)),
          where('createdAt', '<', Timestamp.fromMillis(start))
        )
      ),
      safe('Contributions', count('communityEntries', from)),
      safe(
        'Subscriptions',
        getCountFromServer(
          query(
            collection(db, 'newsletterSubscribers'),
            or(where('consent', '==', true), where('subscribed', '==', true))
          )
        ).then((result) => result.data().count)
      ),
      safe(
        'Active accounts',
        bounded('growthDays', 'at', Math.min(previous, utcStart(now, 30)), (_, d) => ({
          uid: d.uid as string,
          at: d.at.toMillis() as number,
          onboarded: d.onboarded === true,
          engaged: d.engaged === true,
        }))
      ),
      safe(
        'Attribution',
        bounded('growthSignups', 'createdAt', previous, (uid, d) => ({
          uid,
          at: d.createdAt.toMillis() as number,
          source: d.source as string,
          medium: d.medium as string,
          campaign: d.campaign as string,
          referred: Boolean(d.code),
        }))
      ),
    ]);
  if (auth.currentUser?.uid !== user.uid) throw Error('Account changed');
  return {
    total,
    recent,
    prior,
    contributions,
    subscribers,
    warnings,
    stats: summarizeGrowth(activity, registrations, days, now),
  };
}

export function GrowthIntelligence({
  rows,
  warnings,
  googleConnected,
}: {
  rows: GrowthRow[];
  warnings: string[];
  googleConnected?: boolean;
}) {
  return (
    <section
      className="space-y-5 min-w-0 bg-[#0A1016] border border-[#1E3B4D] rounded-sm p-4 sm:p-5"
      aria-label="Growth Intelligence"
    >
      <div className="border-b border-[#173040] pb-3">
        <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#34D8F8]">
          ACQUISITION &amp; RETENTION TELEMETRY
        </div>
        <h3 className="mt-1 font-editorial text-xl sm:text-2xl text-[#E5F4FA]">
          Growth Intelligence
        </h3>
      </div>

      {!!warnings.length && (
        <p role="status" className="text-xs font-mono text-[#FFD479]">
          {warnings.join(' ')}
        </p>
      )}

      {['Accounts', 'Acquisition', 'Google Search'].map((group) => (
        <section key={group} className="space-y-2.5">
          <h4 className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#6EE7FF]">
            {group}
          </h4>
          {group === 'Google Search' && googleConnected !== true ? (
            <p className="text-xs font-mono text-[#7EA3B8]">
              {googleConnected === false
                ? 'Google Search Console needs authorization in Visitor Intelligence.'
                : 'Search Console data is unavailable.'}
            </p>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {rows
                .filter((r) => r[0] === group)
                .map(([, label, , value, period]) => {
                  const strVal = typeof value === 'number' ? value.toLocaleString() : String(value);
                  const pctMatch = typeof value === 'string' ? /^([\d.]+)%$/.exec(value.trim()) : null;
                  if (pctMatch) {
                    const numPct = parseFloat(pctMatch[1]);
                    return (
                      <CockpitRadialGauge
                        key={label}
                        label={label}
                        valueText={strVal}
                        ratio={numPct / 100}
                        tone={group === 'Accounts' ? 'emerald' : group === 'Acquisition' ? 'cyan' : 'amber'}
                        minLabel="0%"
                        maxLabel="100%"
                        sub={period}
                      />
                    );
                  }
                  return (
                    <CockpitDigitalReadout
                      key={label}
                      label={label}
                      value={strVal}
                      sub={period}
                      tone={group === 'Accounts' ? 'emerald' : group === 'Acquisition' ? 'cyan' : 'amber'}
                    />
                  );
                })}
            </div>
          )}
          {group === 'Accounts' && (
            <p className="text-[11px] font-mono text-[#618296]">
              Active accounts opened the signed-in app during a UTC reporting day. Retention divides returning by prior active accounts.
            </p>
          )}
          {group === 'Acquisition' && (
            <p className="text-[11px] font-mono text-[#618296]">
              First-day conversion measures first-seen browsers that registered on the same UTC date.
            </p>
          )}
        </section>
      ))}

      <section className="space-y-2.5">
        <h4 className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#6EE7FF]">
          Acquisition by Source, Campaign &amp; Medium
        </h4>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {['source', 'campaign', 'medium'].map((key) => {
            const group = rows.filter((r) => r[0] === key);
            const dimensions = Array.from(new Set(group.map((r) => r[2]))).sort();
            const lookup = (d: string, label: string) =>
              group.find((r) => r[2] === d && r[1] === label)?.[3] ?? '—';
            return (
              <div
                key={key}
                className="rounded-sm border border-[#1B394B] bg-[#060B10] p-3 overflow-x-auto"
              >
                <table className="w-full text-left text-xs font-mono text-[#D4ECF7]">
                  <thead>
                    <tr className="text-[#5F8BA3] border-b border-[#142D3C]">
                      <th scope="col" className="uppercase py-1.5">
                        {key}
                      </th>
                      {key !== 'medium' && (
                        <th scope="col" className="px-2 text-right">
                          Sess
                        </th>
                      )}
                      <th scope="col" className="text-right">
                        Signups
                      </th>
                      <th scope="col" className="pl-2 text-right">
                        Prior
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {dimensions.map((d) => (
                      <tr key={d} className="border-t border-[#112635]">
                        <th scope="row" className="py-2 font-normal break-words text-[#6EE7FF]">
                          {d.replaceAll('_', ' ')}
                        </th>
                        {key !== 'medium' && (
                          <td className="px-2 text-right tabular-nums">{lookup(d, 'Sessions')}</td>
                        )}
                        <td className="text-right tabular-nums text-[#6BFFCA]">
                          {lookup(d, 'Registrations')}
                        </td>
                        <td className="pl-2 text-right tabular-nums text-[#8FB1C6]">
                          {lookup(d, 'Prior registrations')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!dimensions.length && (
                  <p className="text-xs font-mono text-[#6E92A8] mt-2">No measured breakdown available.</p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </section>
  );
}
