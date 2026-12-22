import React,{useEffect,useState} from 'react';
import type {User} from 'firebase/auth';
import {doc,onSnapshot} from 'firebase/firestore';
import {auth,db} from '../lib/firebase';
import {subscribeNewsletter,unsubscribeNewsletter} from '../lib/community';
export function NewsletterPreference({user}:{user:User}){
  const [subscribed,setSubscribed]=useState<boolean|null>(null);
  const [consent,setConsent]=useState(false);
  const [saving,setSaving]=useState(false);
  const [message,setMessage]=useState('');
  const [retry,setRetry]=useState(0);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    setSubscribed(null);setConsent(false);setMessage('');setFailed(false);
    if(auth.currentUser?.uid!==user.uid||!user.emailVerified||user.isAnonymous)return;
    return onSnapshot(doc(db,'newsletterSubscribers',user.uid),{includeMetadataChanges:true},s=>{
      if(s.metadata.fromCache||s.metadata.hasPendingWrites||auth.currentUser?.uid!==user.uid)return;
      const data=s.data();
      setSubscribed(data?.consent===true||data?.subscribed===true);
      setConsent(false);
    },()=>{setSubscribed(null);setFailed(true);setMessage('Could not load this account’s newsletter preference.');});
  },[user.uid,user.emailVerified,user.isAnonymous,retry]);
  const toggle=async()=>{
    if(saving||subscribed===null||(!subscribed&&!consent)||auth.currentUser?.uid!==user.uid)return;
    setSaving(true);setMessage('');
    try{
      if(subscribed){await unsubscribeNewsletter(user.uid);setMessage('Unsubscribed. Your email has been removed from the newsletter list.');}
      else{await subscribeNewsletter(user.uid);setMessage('Your subscription is saved for future editions.');}
    }catch{setMessage('Could not save your preference. Please try again.');}
    finally{setSaving(false);}
  };
  return <section className="rounded-lg border border-[#9B8050]/35 bg-[#15171B] p-4 space-y-3">
    <h3 className="text-xl font-editorial text-[#D8C7A3]">The After Dark Dispatch</h3>
    <p className="text-sm text-white/70">Get weekly updates on new Chester County case files and research. Email delivery is not connected yet. You can unsubscribe here at any time.</p>
    {subscribed===false&&<label className="flex gap-2 text-sm"><input type="checkbox" checked={consent} disabled={saving} onChange={e=>setConsent(e.target.checked)}/>Send the newsletter to my verified account email.</label>}
    <button type="button" className="min-h-[44px] rounded border border-[#9B8050]/40 px-4 text-[#D8C7A3] disabled:opacity-50"
      disabled={!failed&&(saving||subscribed===null||(!subscribed&&!consent))} onClick={()=>failed?setRetry(n=>n+1):void toggle()}>
      {failed?'Retry':saving?'Saving…':subscribed===null?'Checking…':subscribed?'Unsubscribe':'Subscribe'}
    </button>
    {message&&<p role="status" className="text-sm text-white/70">{message}</p>}
  </section>;
}
