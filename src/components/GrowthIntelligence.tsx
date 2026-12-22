import React from 'react';
import type {User} from 'firebase/auth';
import {collection,getCountFromServer,getDocsFromServer,limit,or,query,Timestamp,where,type QueryConstraint} from 'firebase/firestore';
import {auth,db,isVerifiedAdminEmail} from '../lib/firebase';
import {DAY,utcStart,summarizeGrowth,type GrowthData,type GrowthRow} from '../lib/growthReport';

// Check the size first so a wide date range never downloads a collection of profiles
// or silently reports a capped subset as the whole audience.
const MAX_ROWS=2000;
const count=async(path:string,...filters:QueryConstraint[])=>
  (await getCountFromServer(query(collection(db,path),...filters))).data().count;
async function bounded<T>(path:string,field:string,start:number,project:(id:string,data:Record<string,any>)=>T){
  const since=where(field,'>=',Timestamp.fromMillis(start));
  const n=await count(path,since);
  if(n>MAX_ROWS)throw Error('limit');
  if(!n)return [];
  const page=await getDocsFromServer(query(collection(db,path),since,limit(MAX_ROWS+1)));
  if(page.size>MAX_ROWS)throw Error('limit');
  return page.docs.map(row=>project(row.id,row.data()));
}
export async function loadGrowth(user:User,days:number):Promise<GrowthData>{
  if(user.isAnonymous||user.uid!==auth.currentUser?.uid||!isVerifiedAdminEmail(user.email,user.emailVerified))throw Error('Administrator required');
  const warnings:string[]=[];
  const safe=async<T,>(name:string,job:Promise<T>)=>{
    try{return await job;}
    catch(e){warnings.push(name+((e as Error).message==='limit'?' exceeds the report limit. Select a shorter period.':' unavailable.'));return null;}
  };
  const now=Date.now(),start=utcStart(now,days),previous=start-days*DAY;
  const from=where('createdAt','>=',Timestamp.fromMillis(start));
  const [total,recent,prior,contributions,subscribers,activity,registrations]=await Promise.all([
    safe('Profile total',count('users')),
    safe('New registrations',count('users',from)),
    safe('Earlier registrations',count('users',where('createdAt','>=',Timestamp.fromMillis(previous)),where('createdAt','<',Timestamp.fromMillis(start)))),
    safe('Contributions',count('communityEntries',from)),
    safe('Subscriptions',getCountFromServer(query(collection(db,'newsletterSubscribers'),or(where('consent','==',true),where('subscribed','==',true)))).then(result=>result.data().count)),
    safe('Active accounts',bounded('growthDays','at',Math.min(previous,utcStart(now,30)),(_,d)=>({
      uid:d.uid as string,at:d.at.toMillis() as number,onboarded:d.onboarded===true,engaged:d.engaged===true
    }))),
    safe('Attribution',bounded('growthSignups','createdAt',previous,(uid,d)=>({
      uid,at:d.createdAt.toMillis() as number,source:d.source as string,medium:d.medium as string,
      campaign:d.campaign as string,referred:Boolean(d.code)
    }))),
  ]);
  if(auth.currentUser?.uid!==user.uid)throw Error('Account changed');
  return {total,recent,prior,contributions,subscribers,warnings,stats:summarizeGrowth(activity,registrations,days,now)};
}

export function GrowthIntelligence({rows,warnings,googleConnected}:{rows:GrowthRow[];warnings:string[];googleConnected?:boolean}){
  return <section className="space-y-4 min-w-0" aria-label="Growth Intelligence">
    <h3 className="font-editorial text-2xl text-[#E4D5B4]">Growth Intelligence</h3>
    {!!warnings.length&&<p role="status" className="text-xs text-amber-200">{warnings.join(' ')}</p>}
    {['Accounts','Acquisition','Google Search'].map(group=><section key={group} className="space-y-2">
      <h4 className="text-xl font-editorial text-[#D8C7A3]">{group}</h4>
      {group==='Google Search'&&googleConnected!==true?
        <p className="text-sm text-white/70">{googleConnected===false?'Google Search Console needs authorization in Visitor Intelligence.':'Search Console data is unavailable.'}</p>:
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {rows.filter(r=>r[0]===group).map(([,label,,value,period])=>
            <div key={label} className="min-w-0 rounded border border-[#9B8050]/30 bg-[#15171B] p-3">
              <p className="text-xs text-[#D8C7A3]">{label}</p>
              <p className={'break-words font-mono my-1 '+(value==='Unavailable'?'text-sm text-white/60':'text-xl text-[#F0E4CC]')}>{value.toLocaleString()}</p>
              <p className="text-xs text-white/55">{period}</p>
            </div>)}
        </div>}
      {group==='Accounts'&&<p className="text-xs text-white/65">Active accounts opened the signed-in app during a UTC reporting day. Returning accounts were active in both periods. Retention divides returning accounts by prior active accounts. Engagement requires opening or saving a case. Dates before tracking began have incomplete coverage.</p>}
      {group==='Acquisition'&&<p className="text-xs text-white/65">First-day conversion measures first-seen browsers that registered on the same UTC date. Browser storage and privacy settings affect coverage. The two profile rates use attributed new accounts as their denominator. Setting a username and exploring a case are independent milestones. Referrals require a new verified registration.</p>}
    </section>)}
    <section className="space-y-2">
      <h4 className="text-xl font-editorial text-[#D8C7A3]">Acquisition by source, campaign and medium</h4>
      <p className="text-xs text-white/65">Sessions are visits. Each measured signup has one first-touch category. Unrecognized values are grouped under other. The prior column covers the preceding period of equal length.</p>
      {['source','campaign','medium'].map(key=>{
        const group=rows.filter(r=>r[0]===key);
        const dimensions=Array.from(new Set(group.map(r=>r[2]))).sort();
        const lookup=(d:string,label:string)=>group.find(r=>r[2]===d&&r[1]===label)?.[3]??'—';
        return <div key={key} className="rounded border border-[#9B8050]/25 p-3 overflow-x-auto">
          <table className="w-full text-left text-xs text-white/80">
            <thead><tr className="text-[#D8C7A3]"><th scope="col" className="capitalize">{key}</th>{key!=='medium'&&<th scope="col" className="px-2">Sessions</th>}<th scope="col">Signups</th><th scope="col" className="pl-2">Prior</th></tr></thead>
            <tbody>{dimensions.map(d=><tr key={d} className="border-t border-white/10">
              <th scope="row" className="py-2 font-normal break-words">{d.replaceAll('_',' ')}</th>
              {key!=='medium'&&<td className="px-2">{lookup(d,'Sessions')}</td>}<td>{lookup(d,'Registrations')}</td><td className="pl-2">{lookup(d,'Prior registrations')}</td>
            </tr>)}</tbody>
          </table>
          {!dimensions.length&&<p className="text-sm text-white/60 mt-2">No measured breakdown available.</p>}
        </div>;
      })}
    </section>
  </section>;
}
