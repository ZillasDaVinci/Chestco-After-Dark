// Published free-plan assumptions, reviewed 2026-12-21.
// Not a billing API and not a guarantee that the project's database qualifies.
export const QUOTAS = [
  {id:'reads',name:'Firestore document reads',limit:50000,unit:'reads/day',period:'pacific',provider:'Firebase',url:'https://console.firebase.google.com/'},
  {id:'writes',name:'Firestore document writes',limit:20000,unit:'writes/day',period:'pacific',provider:'Firebase',url:'https://console.firebase.google.com/'},
  {id:'deletes',name:'Firestore document deletes',limit:20000,unit:'deletes/day',period:'pacific',provider:'Firebase',url:'https://console.firebase.google.com/'},
  {id:'storage',name:'Firestore storage',limit:1,unit:'GiB',period:'storage',provider:'Firebase',url:'https://console.firebase.google.com/'},
  {id:'transfer',name:'Firestore outbound transfer',limit:10,unit:'GiB/month',period:'month',provider:'Firebase',url:'https://console.firebase.google.com/'},
  {id:'bandwidth',name:'GitHub Pages bandwidth (soft limit)',limit:100,unit:'GB/month',period:'month',provider:'GitHub',url:'https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits'},
  {id:'worker',name:'Cloudflare Worker requests',limit:100000,unit:'requests/day',period:'utc',provider:'Cloudflare',url:'https://dash.cloudflare.com/'},
  {id:'ai',name:'Cloudflare Workers AI',limit:10000,unit:'neurons/day',period:'utc',provider:'Cloudflare',url:'https://dash.cloudflare.com/'},
] as const;
export type MetricId = typeof QUOTAS[number]['id'];
export type Quota = typeof QUOTAS[number];
export type Reading = {value:number;capturedAt:number};
export type Readings = Partial<Record<MetricId, Reading>>;
export function validNumber(value:unknown): value is number {
  return typeof value==='number'&&Number.isFinite(value)&&value>=0;
}
export function parseReading(value:string):number|null {
  if(!value.trim())return null;
  const n=Number(value);
  return validNumber(n)?n:null;
}
export function usageStatus(value:number|null,limit:number) {
  if(!validNumber(value)||!validNumber(limit)||limit===0)return {percent:null,level:'unknown' as const};
  const percent=100*value/limit;
  return {percent,level:percent>=100?'exceeded' as const:percent>=90?'critical' as const:percent>=75?'warning' as const:percent>=50?'watch' as const:'normal' as const};
}
function periodKey(t:number,timeZone:string,monthly=false) {
  return new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',...(monthly?{}:{day:'2-digit' as const})}).format(t);
}
export function isFresh(q:Quota,r:Reading|undefined,now=Date.now()):boolean {
  if(!r||!validNumber(r.value)||!validNumber(r.capturedAt)||r.capturedAt>now)return false;
  if(q.period==='storage')return now-r.capturedAt<86400000;
  // Monthly values can still belong to the same month, but are labeled stale after a day.
  if(q.period==='month')return now-r.capturedAt<86400000&&periodKey(r.capturedAt,'UTC',true)===periodKey(now,'UTC',true);
  return periodKey(r.capturedAt,q.period==='pacific'?'America/Los_Angeles':'UTC')===periodKey(now,q.period==='pacific'?'America/Los_Angeles':'UTC');
}
export function sanitizeReadings(value:unknown):Readings {
  if(!value||typeof value!=='object')return {};
  const result:Readings={};
  for(const q of QUOTAS){
    const r=(value as Record<string,Reading>)[q.id];
    if(r&&validNumber(r.value)&&validNumber(r.capturedAt))result[q.id]={value:r.value,capturedAt:r.capturedAt};
  }
  return result;
}
export const DEFAULT_SCENARIO = {
  monthlyVisits:20000,mbPerVisit:4,dailyMembers:250,readsPerMember:35,writesPerMember:3,
  roomJoins:100,roomMessages:200,averageAudience:30,directMessages:300,readsPerDirectMessage:12,
  dailyWorkerRequests:4000,dailyAiNeurons:3000,
  firestoreReadPrice:0.06,firestoreWritePrice:0.18,
};
export type Scenario=typeof DEFAULT_SCENARIO;
export function project(s:Scenario,scale=1) {
  const n=(v:number)=>validNumber(v)?v:0;
  scale=n(scale);
  const reads=scale*(n(s.dailyMembers)*n(s.readsPerMember)+n(s.roomJoins)*60+n(s.directMessages)*n(s.readsPerDirectMessage))+scale*scale*n(s.roomMessages)*n(s.averageAudience);
  const writes=scale*(n(s.dailyMembers)*n(s.writesPerMember)+2*n(s.roomMessages)+4*n(s.directMessages));
  const bandwidth=scale*n(s.monthlyVisits)*n(s.mbPerVisit)/1000;
  const worker=scale*n(s.dailyWorkerRequests),ai=scale*n(s.dailyAiNeurons);
  const usage={reads,writes,bandwidth,worker,ai};
  const measured=QUOTAS.filter(q=>q.id in usage).map(q=>({id:q.id,...usageStatus(usage[q.id as keyof typeof usage],q.limit)}));
  const peak=measured.reduce((a,b)=>(b.percent??0)>(a.percent??0)?b:a);
  const dbCost=30*(Math.max(0,reads-50000)/100000*n(s.firestoreReadPrice)+Math.max(0,writes-20000)/100000*n(s.firestoreWritePrice));
  const workerPaid=worker>100000||ai>10000;
  const workerRequestsCost=workerPaid?Math.max(0,worker*30-10000000)/1000000*0.30:0;
  const aiCost=30*Math.max(0,ai-10000)/1000*0.011;
  return {usage,measured,peak,dbCost,workerPaid,workerRequestsCost,aiCost,estimatedCost:dbCost+(workerPaid?5:0)+workerRequestsCost+aiCost,
    visitsAt80:n(s.mbPerVisit)>0?Math.floor(80000/n(s.mbPerVisit)):null};
}
