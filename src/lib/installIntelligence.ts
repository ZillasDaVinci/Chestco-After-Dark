export type Platform = { name:string; lifetime:number; detected:number; active:number; returning:number };
export type PlatformDay = { name:string; counts:Record<string,number> };
export type PlatformReport = { range:string; platforms:Platform[]; platformTrend:PlatformDay[] };
export function platformPercent(n:number,d:number):string {
  return d>0?(100*n/d).toFixed(1)+'%':'—';
}
export function platformCSVRows(report:PlatformReport): (string|number)[][] {
  const total=report.platforms.reduce((sum,p)=>sum+p.lifetime,0);
  const rows:(string|number)[][]=[];
  for(const p of report.platforms){
    rows.push([report.range,'platform_lifetime_detected',p.name,p.lifetime,0],
      [report.range,'platform_new_detected',p.name,p.detected,0],
      [report.range,'platform_active_devices',p.name,p.active,0],
      [report.range,'platform_returning_active',p.name,p.returning,0],
      [report.range,'platform_lifetime_share_percent',p.name,total?Number((100*p.lifetime/total).toFixed(1)):'',0],
      [report.range,'platform_returning_active_percent',p.name,p.active?Number((100*p.returning/p.active).toFixed(1)):'',0]);
  }
  for(const day of report.platformTrend)for(const p of report.platforms)rows.push([report.range,'platform_daily_detected',p.name+' · '+day.name,day.counts[p.name]||0,0]);
  return rows;
}
export function analyticsCsv(rows:(string|number)[][]):string {
  return rows.map(r=>r.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n');
}
