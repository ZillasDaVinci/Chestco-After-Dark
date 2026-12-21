import { CommunityParticipation } from './CommunityParticipation';
import { InvestigatorNetwork } from './InvestigatorNetwork';
import React, { useEffect, useState } from 'react';
import { subscribeNewsletter, unsubscribeNewsletter, submitCommunityEntry, listPublishedCommunity, investigatorBadges } from '../lib/community';
import { signInWithGoogle, auth, db, isVerifiedAdminEmail } from '../lib/firebase';
import { onAuthStateChanged, User } from 'firebase/auth';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { CommunityAdmin } from './CommunityAdmin';
import { Shield, Mail, Calendar, Compass } from 'lucide-react';
type Entry = { id: string; title: string; description: string; date: string; reference: string };
const panel = 'rounded-lg border border-[#9B8050]/30 bg-[#15171B] p-5 space-y-4';
const button = 'min-h-[44px] rounded-md border border-[#9B8050]/40 px-4 py-2 text-[#E8D9B9] hover:bg-[#9B8050]/15 disabled:opacity-50';
const input = 'w-full rounded-md bg-[#101214] border border-[#9B8050]/40 p-3 text-white';
export function CommunityHub() {
 const [user,setUser]=useState<User|null>(auth.currentUser);
 const [earned,setEarned]=useState<string[]>([]);
 useEffect(()=>onAuthStateChanged(auth,setUser),[]);
 const [tab,setTab] = useState<'newsletter'|'challenge'|'event'|'badges'|'network'|'participation'>('newsletter');
 const [entries,setEntries] = useState<Entry[]>([]);
 const [message,setMessage] = useState('');
 const [busy,setBusy] = useState(false);
 const [consent,setConsent] = useState(false);
 const [title,setTitle] = useState('');
 const [description,setDescription] = useState('');
 const [reference,setReference] = useState('');
 const [date,setDate] = useState('');
 useEffect(()=>{let active=true;setEntries([]);if(tab!=='badges'&&tab!=='network'&&tab!=='participation') listPublishedCommunity(tab).then(s=>{if(active)setEntries(s.docs.map(d=>({id:d.id,...d.data()} as Entry)));}).catch(()=>{if(active)setMessage('Published records could not be loaded.');});return()=>{active=false;};},[tab]);
 useEffect(()=>{let active=true;setEarned([]);if(tab==='badges'&&user?.emailVerified){const uid=user.uid;setEarned(['initiate']);Promise.all([getDocs(collection(db,'users',uid,'history')),getDocs(query(collection(db,'communityEntries'),where('uid','==',uid)))]).then(([history,submissions])=>{if(!active)return;const badges=['initiate'];if(history.size>=10)badges.push('researcher');const approved=submissions.docs.filter(d=>d.data().kind==='investigation'&&d.data().status==='Approved');if(approved.length)badges.push('field');if(approved.some(d=>String(d.data().reference||'').trim().length>0))badges.push('evidence');setEarned(badges);}).catch(()=>{if(active)setMessage('Unable to load achievement progress.');});}return()=>{active=false;};},[tab,user]);
 async function run(action:()=>Promise<unknown>, success:string){setBusy(true);setMessage('');try{await action();setMessage(success);}catch(e){setMessage(e instanceof Error?e.message:'Please try again.');}finally{setBusy(false);}}
 return <section className="space-y-5">
 <header className="rounded-lg border border-[#9B8050]/30 bg-gradient-to-br from-[#25241F] via-[#17191D] to-[#101214] p-6"><p className="text-xs font-mono tracking-widest text-[#C0A36A]">COMMUNITY OPERATIONS</p><h2 className="font-editorial text-3xl text-[#E4D5B4]">After Dark Community</h2></header>
 <nav className="flex flex-wrap gap-2">{([{id:'newsletter',label:'Dispatch',Icon:Mail},{id:'challenge',label:'Investigations',Icon:Compass},{id:'event',label:'Events',Icon:Calendar},{id:'badges',label:'Badges',Icon:Shield},{id:'network',label:'Investigator Network',Icon:Compass},{id:'participation',label:'Community Participation',Icon:Shield}] as const).map(({id,label,Icon})=><button key={id} className={button} aria-pressed={tab===id} onClick={()=>{setTab(id);setMessage('');}}><Icon size={16} className="inline mr-2"/>{label}</button>)}</nav>
 <button className={button} disabled={busy} onClick={()=>run(signInWithGoogle,'Signed in.')}>Sign in with Google</button>
 {tab==='newsletter'&&<div className={panel}><h3 className="text-xl text-[#D8C7A3]">The After Dark Dispatch</h3><p>Register with your verified account email for future weekly paranormal updates. Email delivery is not yet active.</p><label className="flex gap-2"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>I agree to receive the newsletter and understand I can unsubscribe.</label><div className="flex flex-wrap gap-2"><button className={button} disabled={!consent||busy} onClick={()=>run(subscribeNewsletter,'Subscription registered.')}>Subscribe</button><button className={button} disabled={busy} onClick={()=>run(unsubscribeNewsletter,'Unsubscribed.')}>Unsubscribe</button></div></div>}
 {tab==='badges'&&<div className={panel}><h3>Investigator badge collection</h3>{investigatorBadges.map(b=><div key={b.id} className="flex gap-3 items-center"><Shield className="text-[#C0A36A]"/><div><strong>{b.title}</strong><p>{b.description}</p><small className={earned.includes(b.id)?'text-green-400':'text-gray-400'}>{earned.includes(b.id)?'Unlocked':'Locked'}</small></div></div>)}</div>}
 {(tab==='event'||tab==='challenge')&&<form className={panel} onSubmit={e=>{e.preventDefault();void run(()=>submitCommunityEntry(tab==='event'?'event':'investigation',title,description,reference,date),'Submitted for administrative review.');}}><h3 className="text-xl text-[#D8C7A3]">{tab==='event'?'Submit your event':'Submit investigation findings'}</h3><p>{tab==='event'?'Listings require approval and may require a fee. Payments are not active.':'Research only lawful, publicly accessible locations. Do not trespass.'}</p><label>Title<input className={input} required maxLength={200} value={title} onChange={e=>setTitle(e.target.value)}/></label><label>Details<textarea className={input} required maxLength={5000} value={description} onChange={e=>setDescription(e.target.value)}/></label><label>Source or event link<input className={input} maxLength={500} value={reference} onChange={e=>setReference(e.target.value)}/></label><label>Date<input className={input} type="date" required={tab==='event'} value={date} onChange={e=>setDate(e.target.value)}/></label><button className={button} disabled={busy}>Submit for review</button></form>}
 <div role="status">{message}</div>
 {tab==='participation'&&<CommunityParticipation user={user}/>}
 {tab==='network'&&<InvestigatorNetwork user={user}/>}
 {tab!=='badges'&&tab!=='network'&&<div className={panel}><h3 className="text-xl text-[#D8C7A3]">Published {tab==='newsletter'?'editions':tab==='event'?'events':'challenges'}</h3>{entries.filter(e=>tab!=='event'||e.date>=new Date().toLocaleDateString('en-CA')).map(e=><article key={e.id} className="border-t border-white/10 pt-3"><h4>{e.title}</h4><p>{e.date}</p><p className="whitespace-pre-wrap">{e.description}</p>{/^https:\/\//i.test(e.reference)&&<a href={e.reference} target="_blank" rel="noopener noreferrer">Source / details</a>}</article>)}{entries.length===0&&<p>No published records yet.</p>}</div>}
 {isVerifiedAdminEmail(user?.email,user?.emailVerified)&&<CommunityAdmin/>}
 </section>;
}
