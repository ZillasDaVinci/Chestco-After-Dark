import {createContext,useEffect,useState} from 'react';
import {doc,getDocFromServer,increment,onSnapshot,serverTimestamp,setDoc,writeBatch,type DocumentData} from 'firebase/firestore';
import type {User} from 'firebase/auth';
import {auth,db} from './firebase';
import {clearTouch,measurementAllowed,pendingTouch,validCode} from './campaignAttribution';
import {trackVisitor} from './visitorIntelligence';

type Invite={uid:string;code:string;count:number};
export const InviteContext=createContext<Invite|null>(null);
const pending=new Map<string,Promise<string>>();
async function reserve(uid:string){
  const ref=doc(db,'investigatorInvites',uid);
  const existing=await getDocFromServer(ref);
  if(existing.exists())return String(existing.data().code);
  const code='i_'+Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
  if(auth.currentUser?.uid!==uid)throw Error('Account changed');
  const batch=writeBatch(db);
  batch.set(ref,{code});
  batch.set(doc(db,'inviteCodes',code),{uid,count:0});
  try{await batch.commit();return code;}
  catch(error){
    // Another tab can win the reservation. Never create a second code.
    const winner=await getDocFromServer(ref);
    if(winner.exists())return String(winner.data().code);
    throw error;
  }
}
function getCode(uid:string){
  if(!pending.has(uid))pending.set(uid,reserve(uid).finally(()=>pending.delete(uid)));
  return pending.get(uid)!;
}
export function useInvite(uid:string){
  const [invite,setInvite]=useState<Invite|null>(null);
  useEffect(()=>{
    let live=true,started=false,stop:(()=>void)|undefined;
    setInvite(null);
    const attach=()=>{
      if(!uid||started||auth.currentUser?.uid!==uid||!auth.currentUser.emailVerified||auth.currentUser.isAnonymous)return;
      started=true;
      void getCode(uid).then(code=>{
        if(!live||auth.currentUser?.uid!==uid||!validCode(code))return;
        stop=onSnapshot(doc(db,'inviteCodes',code),{includeMetadataChanges:true},snap=>{
          if(!live||auth.currentUser?.uid!==uid||snap.metadata.hasPendingWrites||snap.metadata.fromCache)return;
          const data=snap.data();
          setInvite(data?.uid===uid&&Number.isSafeInteger(data.count)&&data.count>=0?{uid,code,count:data.count}:null);
        },()=>{if(live){started=false;setInvite(null);}});
      }).catch(()=>{if(live){started=false;setInvite(null);}});
    };
    attach();
    window.addEventListener('online',attach);
    return ()=>{live=false;stop?.();window.removeEventListener('online',attach);};
  },[uid]);
  return invite?.uid===uid?invite:null;
}
export const referralUrl=(code?:string)=>{
  const url=new URL('https://zillasdavinci.github.io/Chestco-After-Dark/');
  if(validCode(code))url.searchParams.set('ref',code);
  url.searchParams.set('utm_source',validCode(code)?'investigator':'archive');
  url.searchParams.set('utm_medium','referral');
  url.searchParams.set('utm_campaign','archive_invite');
  return url.toString();
};

const denied=(e:unknown)=>['permission-denied','not-found','failed-precondition'].includes((e as {code?:string})?.code||'');
// The claim, counter and new profile succeed or fail together. Only an invalid
// invitation or an unavailable rule set can downgrade to uncredited creation.
export async function registerProfile(user:User,profile:DocumentData){
  const {uid}=user;
  if(!user.emailVerified||user.isAnonymous||auth.currentUser?.uid!==uid)throw Error('Verified account required');
  const userRef=doc(db,'users',uid);
  const touch=pendingTouch();
  async function commit(code:string){
    const batch=writeBatch(db);
    batch.set(userRef,profile);
    batch.set(doc(db,'growthSignups',uid),{
      code,source:!code&&touch.source==='investigator'?'other':touch.source,
      campaign:touch.campaign,medium:touch.medium,createdAt:serverTimestamp(),
    });
    if(code)batch.update(doc(db,'inviteCodes',code),{count:increment(1)});
    await batch.commit();
  }
  let saved=false;
  if(touch.code||measurementAllowed()){
    for(const code of touch.code?[touch.code,'']:['']){
      try{await commit(code);saved=true;break;}
      catch(error){if(!denied(error))throw error;}
    }
  }
  if(!saved)await setDoc(userRef,profile);
  if(auth.currentUser?.uid!==uid)return;
  clearTouch();
  if(measurementAllowed())trackVisitor('growth_registration');
}

const recorded=new Map<string,number>();
export function recordActivity(uid:string,hasUsername=false,engaged=false){
  if(!measurementAllowed()||auth.currentUser?.uid!==uid||!auth.currentUser.emailVerified||auth.currentUser.isAnonymous)return;
  const day=Math.floor(Date.now()/86400000);
  const key='chestco:activity:'+uid;
  const mask=1|(hasUsername?2:0)|(engaged?4:0);
  let previous=recorded.get(key)||0;
  try{previous=Math.max(previous,Number(localStorage.getItem(key))||0);}catch{/* Optional day cache. */}
  const flags=Math.floor(previous/8)===day?previous%8:0;
  if((flags&mask)===mask)return;
  const next=day*8+(flags|mask);
  recorded.set(key,next);
  // Never store the case, a query, message, notes, username or contact information.
  void setDoc(doc(db,'growthDays',uid+'_'+day),{
    uid,at:serverTimestamp(),...(hasUsername?{onboarded:true}:{}),...(engaged?{engaged:true}:{})
  },{merge:true}).then(()=>{
    try{localStorage.setItem(key,String(recorded.get(key)||next));}catch{/* Memory only. */}
  }).catch(()=>{if(recorded.get(key)===next)recorded.set(key,previous);});
}
