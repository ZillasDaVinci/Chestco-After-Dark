import { CommunityParticipation } from './CommunityParticipation';
import { HauntedBracketPolls } from './HauntedBracketPolls';
import { InvestigatorNetwork } from './InvestigatorNetwork';
import React, { useEffect, useState } from 'react';
import {NewsletterPreference} from './NewsletterPreference';
import { submitCommunityEntry, listPublishedCommunity } from '../lib/community';
import { signInWithGoogle, auth, isVerifiedAdminEmail } from '../lib/firebase';
import { onAuthStateChanged, User } from 'firebase/auth';
import {InvestigatorProgression} from './InvestigatorProgression';
import type {AccountCollections} from '../lib/investigatorProgression';
import { CommunityAdmin } from './CommunityAdmin';
import { Shield, Mail, Calendar, Compass, Trophy } from 'lucide-react';
type Entry = { id: string; title: string; description: string; date: string; reference: string };
const panel = 'rounded-sm border border-[#9B8050]/25 bg-[#15171B] p-5 space-y-4';
const button = 'min-h-[40px] rounded-sm border border-[#9B8050]/30 bg-[#0F1115] px-3.5 py-2 text-xs font-medium text-[#D8C7A3]/85 hover:text-[#E5E5E5] hover:border-[#9B8050]/55 disabled:opacity-50 transition-colors cursor-pointer';
const activeBtn = 'min-h-[40px] rounded-sm border border-[#B32632]/70 bg-[#8B0000] px-3.5 py-2 text-xs font-medium text-[#E5E5E5] transition-colors cursor-pointer';
const input = 'w-full rounded-sm bg-[#0F1115] border border-[#9B8050]/35 p-3 text-sm text-white';
export function CommunityHub({accountCollections=null}:{accountCollections?:AccountCollections|null}) {
 const [user,setUser]=useState<User|null>(auth.currentUser);
 useEffect(()=>onAuthStateChanged(auth,setUser),[]);
 const [tab,setTab] = useState<'newsletter'|'polls'|'challenge'|'event'|'badges'|'network'|'participation'>('polls');
 const [entries,setEntries] = useState<Entry[]>([]);
 const [message,setMessage] = useState('');
 const [busy,setBusy] = useState(false);
 const [title,setTitle] = useState('');
 const [description,setDescription] = useState('');
 const [reference,setReference] = useState('');
 const [date,setDate] = useState('');
 useEffect(()=>{let active=true;setEntries([]);if(tab==='newsletter'||tab==='challenge'||tab==='event') listPublishedCommunity(tab).then(s=>{if(active)setEntries(s.docs.map(d=>({id:d.id,...d.data()} as Entry)));}).catch(()=>{if(active)setMessage('Published records could not be loaded.');});return()=>{active=false;};},[tab]);
 async function run(action:()=>Promise<unknown>, success:string){setBusy(true);setMessage('');try{await action();setMessage(success);}catch(e){setMessage(e instanceof Error?e.message:'Please try again.');}finally{setBusy(false);}}
 return <section className="space-y-5">
 <header className="rounded-sm border border-[#9B8050]/25 bg-gradient-to-br from-[#25241F] via-[#17191D] to-[#101214] p-5 sm:p-6 flex flex-wrap items-end justify-between gap-4">
   <div>
     <p className="text-[11px] font-mono tracking-[0.2em] text-[#C0A36A]">COMMUNITY OPERATIONS</p>
     <h2 className="font-editorial text-3xl sm:text-4xl text-[#E4D5B4] mt-1">After Dark Community</h2>
   </div>
   {!user && <button className={button} disabled={busy} onClick={()=>run(signInWithGoogle,'Signed in.')}>Sign in with Google</button>}
 </header>
 <nav className="flex flex-wrap gap-1.5" aria-label="Community sections">{([{id:'polls',label:'Polls & Bracket',Icon:Trophy},{id:'newsletter',label:'Dispatch',Icon:Mail},{id:'challenge',label:'Investigations',Icon:Compass},{id:'event',label:'Events',Icon:Calendar},{id:'badges',label:'Badges',Icon:Shield},{id:'network',label:'Investigator Network',Icon:Compass},{id:'participation',label:'Participation',Icon:Shield}] as const).map(({id,label,Icon})=><button key={id} className={tab===id?activeBtn:button} aria-pressed={tab===id} onClick={()=>{setTab(id);setMessage('');}}><Icon size={14} className="inline mr-1.5 -mt-0.5"/>{label}</button>)}</nav>
 {tab==='polls'&&<HauntedBracketPolls user={user} onRequireSignIn={()=>void run(signInWithGoogle,'Signed in.')}/>}
 {tab==='newsletter'&&(user?.emailVerified&&!user.isAnonymous?<NewsletterPreference key={user.uid} user={user}/>:
   <section className={panel}><h3 className="text-xl text-[#D8C7A3]">The After Dark Dispatch</h3><p>Sign in with Google to subscribe to future weekly research updates. Email delivery is not connected yet.</p></section>)}
 {tab==='badges'&&<InvestigatorProgression user={user} accountCollections={accountCollections} initialOpen/>}
 {(tab==='event'||tab==='challenge')&&<form className={panel} onSubmit={e=>{e.preventDefault();void run(()=>submitCommunityEntry(tab==='event'?'event':'investigation',title,description,reference,date),'Submitted for administrative review.');}}><h3 className="text-xl text-[#D8C7A3]">{tab==='event'?'Submit your event':'Submit investigation findings'}</h3><p>{tab==='event'?'Listings require approval and may require a fee. Payments are not active.':'Research only lawful, publicly accessible locations. Do not trespass.'}</p><label>Title<input className={input} required maxLength={200} value={title} onChange={e=>setTitle(e.target.value)}/></label><label>Details<textarea className={input} required maxLength={5000} value={description} onChange={e=>setDescription(e.target.value)}/></label><label>Source or event link<input className={input} maxLength={500} value={reference} onChange={e=>setReference(e.target.value)}/></label><label>Date<input className={input} type="date" required={tab==='event'} value={date} onChange={e=>setDate(e.target.value)}/></label><button className={button} disabled={busy}>Submit for review</button></form>}
 <div role="status">{message}</div>
 {tab==='participation'&&<CommunityParticipation user={user}/>}
 {tab==='network'&&<InvestigatorNetwork user={user}/>}
 {(tab==='newsletter'||tab==='challenge'||tab==='event')&&<div className={panel}><h3 className="text-xl text-[#D8C7A3]">Published {tab==='newsletter'?'editions':tab==='event'?'events':'challenges'}</h3>{entries.filter(e=>tab!=='event'||e.date>=new Date().toLocaleDateString('en-CA')).map(e=><article key={e.id} className="border-t border-white/10 pt-3"><h4>{e.title}</h4><p>{e.date}</p><p className="whitespace-pre-wrap">{e.description}</p>{/^https:\/\//i.test(e.reference)&&<a href={e.reference} target="_blank" rel="noopener noreferrer">Source / details</a>}</article>)}{entries.length===0&&<p>No published records yet.</p>}</div>}
 {isVerifiedAdminEmail(user?.email,user?.emailVerified)&&<CommunityAdmin/>}
 </section>;
}
