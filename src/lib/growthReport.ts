export const DAY=86400000;
export const utcStart=(now:number,days:number)=>(Math.floor(now/DAY)-days+1)*DAY;
export type ActivityDay={uid:string;at:number;onboarded:boolean;engaged:boolean};
export type Signup={uid:string;at:number;source:string;medium:string;campaign:string;referred:boolean};
export type Metric={event:string;dimension:string;count:number;total:number};
export type Visitor={rows:Metric[];trend:{day:string;count:number}[];detected:number;updated:number;funnel?:{newBrowsers:number;converted:number}};
export type SearchReport={connected:boolean;days:number;totals?:{clicks?:number;impressions?:number;ctr?:number;position?:number}};
export type GrowthRow=[string,string,string,number|string,string];
const keys=(rows:ActivityDay[])=>new Set(rows.map(d=>d.uid));
const overlap=(a:Set<string>,b:Set<string>)=>[...a].filter(id=>b.has(id)).length;
const ratio=(n?:number,d?:number)=>n!=null&&d!=null&&d>0&&n>=0&&n<=d?(100*n/d).toFixed(1)+'%':null;
const add=(m:Map<string,number>,k:string,n=1)=>m.set(k,(m.get(k)??0)+n);
export function summarizeGrowth(activity:ActivityDay[]|null,signups:Signup[]|null,days:number,now:number){
  const since=utcStart(now,days),before=since-days*DAY;
  const current=activity?.filter(d=>d.at>=since&&d.at<=now);
  const prior=activity?.filter(d=>d.at>=before&&d.at<since);
  const active=keys(current??[]),previous=keys(prior??[]);
  const returning=overlap(active,previous);
  const registered=signups?.filter(s=>s.at>=since&&s.at<=now);
  const priorRegistered=signups?.filter(s=>s.at>=before&&s.at<since);
  const onboarded=keys(current?.filter(d=>d.onboarded)??[]);
  const explored=keys(current?.filter(d=>d.engaged)??[]);
  const cohort=new Set(registered?.filter(s=>s.source!=='unknown').map(r=>r.uid)??[]);
  const measured=registered?.filter(r=>cohort.has(r.uid));
  const unique=(n:number)=>activity?keys(activity.filter(d=>d.at>=utcStart(now,n)&&d.at<=now)).size:null;
  const breakdown=(key:'campaign'|'source'|'medium')=>{
    const counts=new Map<string,number>(),previousCounts=new Map<string,number>();
    for(const row of registered??[])add(counts,row[key]);
    for(const row of priorRegistered??[])add(previousCounts,row[key]);
    return {counts,previousCounts};
  };
  // All user IDs and invitation codes are discarded before rendering or exporting.
  return {
    daily:unique(1),weekly:unique(7),monthly:unique(30),
    active:current?active.size:null,previous:prior?previous.size:null,
    returning:prior&&previous.size?returning:null,retention:ratio(returning,previous.size),
    onboarded:current&&measured?.length?overlap(cohort,onboarded):null,
    engaged:current&&measured?.length?overlap(cohort,explored):null,
    engagedTotal:current?explored.size:null,
    tracked:measured?.length??null,referrals:registered?.filter(s=>s.referred).length??null,
    priorReferrals:priorRegistered?.filter(s=>s.referred).length??null,
    source:breakdown('source'),medium:breakdown('medium'),campaign:breakdown('campaign'),
    signupCoverage:signups!==null,activityCoverage:activity!==null,
  };
}
type Stats=ReturnType<typeof summarizeGrowth>;
export type GrowthData={stats:Stats;total:number|null;recent:number|null;prior:number|null;contributions:number|null;subscribers:number|null;warnings:string[]};
export function reportRows(data:GrowthData|null,visitor:Visitor|null,search:SearchReport|null,days:number):GrowthRow[]{
  const rows:GrowthRow[]=[];
  const s=data?.stats,period=days+'d';
  function metric(group:string,name:string,value:string|number|null|undefined,span=period,dimension='all'){
    rows.push([group,name,dimension,value==null||(typeof value==='number'&&!Number.isFinite(value))?'Unavailable':value,span]);
  }
  metric('Accounts','Registered profiles',data?.total,'Lifetime');
  metric('Accounts','New registrations',data?.recent);
  metric('Accounts','Prior registrations',data?.prior,'Previous '+period);
  metric('Accounts','Registration change',data?.prior&&data.recent!=null?((data.recent-data.prior)/data.prior*100).toFixed(1)+'%':null);
  metric('Accounts','Daily active',s?.daily,'Today');
  metric('Accounts','Weekly active',s?.weekly,'7d');
  metric('Accounts','Monthly active',s?.monthly,'30d');
  metric('Accounts','Active investigators',s?.active);
  metric('Accounts','Prior active',s?.previous,'Previous '+period);
  metric('Accounts','Returning investigators',s?.returning);
  metric('Accounts','Period retention',s?.retention);
  metric('Accounts','Engaged investigators',s?.engagedTotal);
  metric('Accounts','Community submissions',data?.contributions);
  metric('Accounts','Newsletter opt-ins',data?.subscribers,'Current');
  const f=visitor?.funnel;
  metric('Acquisition','First-seen browsers',f?.newBrowsers);
  metric('Acquisition','First-day signups',f?.converted);
  metric('Acquisition','First-day conversion',ratio(f?.converted,f?.newBrowsers));
  metric('Acquisition','Measured new profiles',s?.tracked);
  metric('Acquisition','Username set',s?.onboarded);
  metric('Acquisition','Onboarding rate',ratio(s?.onboarded??undefined,s?.tracked??undefined));
  metric('Acquisition','Explored or saved a case',s?.engaged);
  metric('Acquisition','Engagement rate',ratio(s?.engaged??undefined,s?.tracked??undefined));
  metric('Acquisition','Verified referrals',s?.referrals);
  metric('Acquisition','Prior referrals',s?.priorReferrals,'Previous '+period);
  const google=search?.connected?search.totals:undefined;
  const span=search?.connected&&Number.isFinite(search.days)?search.days+'d':'Google';
  metric('Google Search','Clicks',google?.clicks,span);
  metric('Google Search','Impressions',google?.impressions,span);
  metric('Google Search','Click-through rate',typeof google?.ctr==='number'?(100*google.ctr).toFixed(1)+'%':null,span);
  metric('Google Search','Average position',typeof google?.position==='number'?Number(google.position.toFixed(1)):null,span);
  for(const key of ['source','campaign','medium'] as const){
    const sessions=new Map<string,number>();
    for(const r of visitor?.rows??[])if(r.event===key)add(sessions,r.dimension,r.count);
    const keys=new Set([...sessions.keys(),...(s?.[key].counts.keys()??[]),...(s?.[key].previousCounts.keys()??[])]);
    for(const k of keys){
      if(key!=='medium')metric(key,'Sessions',visitor&&k!=='unknown'?sessions.get(k)??0:null,period,k);
      metric(key,'Registrations',s?.signupCoverage?s[key].counts.get(k)??0:null,period,k);
      metric(key,'Prior registrations',s?.signupCoverage?s[key].previousCounts.get(k)??0:null,'Previous '+period,k);
    }
  }
  return rows;
}
