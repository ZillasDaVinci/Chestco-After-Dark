import React,{useEffect,useState} from 'react';
import type {User} from 'firebase/auth';
import {deleteDoc,doc,getDoc,serverTimestamp,setDoc} from 'firebase/firestore';
import {db} from '../lib/firebase';
export function NewsletterPreference({user}:{user:User}){
 const [subscribed,setSubscribed]=useState(false);
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [message,setMessage]=useState('');
 useEffect(()=>{let live=true;getDoc(doc(db,'newsletterSubscribers',user.uid)).then(s=>{if(live)setSubscribed(s.exists()&&s.data().subscribed===true);}).catch(()=>{if(live)setMessage('Newsletter preferences unavailable until security rules are deployed.');}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[user.uid]);
 const toggle=async()=>{setSaving(true);setMessage('');try{
  if(subscribed){await deleteDoc(doc(db,'newsletterSubscribers',user.uid));setSubscribed(false);setMessage('Unsubscribed. Your newsletter preference was removed.');}
  else{await setDoc(doc(db,'newsletterSubscribers',user.uid),{uid:user.uid,email:user.email??'',subscribed:true,updatedAt:serverTimestamp()});setSubscribed(true);setMessage('Subscribed to future newsletter announcements. Email delivery is not connected yet.');}
 }catch{setMessage('Unable to save newsletter preference. Please try again later.');}finally{setSaving(false);}};
 return <section className="rounded-lg border border-[#9B8050]/35 bg-[#15171B] p-4 space-y-2"><h3 className="text-lg text-[#D8C7A3]">Weekly archive newsletter</h3><p className="text-sm text-white/65">Opt in for future ChestCo. After Dark research updates. Email delivery is not connected yet. You can unsubscribe here at any time.</p><button type="button" className="min-h-[44px] rounded border border-[#9B8050]/40 px-4 text-[#D8C7A3] disabled:opacity-50" disabled={loading||saving||!user.emailVerified} onClick={()=>void toggle()}>{loading?'Checking…':saving?'Saving…':subscribed?'Unsubscribe':'Subscribe'}</button>{message&&<p role="status" className="text-sm text-white/70">{message}</p>}</section>;
}
