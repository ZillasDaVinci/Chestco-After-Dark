import {collection,doc,getDocs,query,serverTimestamp,setDoc,where} from 'firebase/firestore';
import type {User} from 'firebase/auth';
import {db} from './firebase';

const KEY='chestco-pending-referral-v1';
const valid=(s:string)=>/^[A-Za-z0-9_-]{1,128}$/.test(s);
export const referralUrl=(uid:string)=>'https://zillasdavinci.github.io/Chestco-After-Dark/?ref='+encodeURIComponent(uid)+'&utm_source=investigator&utm_medium=referral&utm_campaign=archive_invite';
export function captureReferral(storage:Pick<Storage,'getItem'|'setItem'>,search:string):void{
 try{
  if(storage.getItem(KEY))return;
  const uid=new URLSearchParams(search).get('ref')??'';
  if(valid(uid))storage.setItem(KEY,uid);
 }catch{/* Private browsing or blocked storage. */}
}
export async function claimReferral(user:User):Promise<boolean>{
 if(!user.emailVerified||user.isAnonymous)return false;
 let inviter='';
 try{inviter=localStorage.getItem(KEY)??'';}catch{return false;}
 if(!valid(inviter)||inviter===user.uid)return false;
 try{
  // Rules require existing inviter and referred profiles, and prevent
  // editing a claim. A second create cannot overwrite a prior attribution.
  await setDoc(doc(db,'referralClaims',user.uid),{referredUid:user.uid,inviterUid:inviter,createdAt:serverTimestamp()});
  return true;
 }catch{return false;}
}
export async function countReferrals(uid:string):Promise<number>{
 const snap=await getDocs(query(collection(db,'referralClaims'),where('inviterUid','==',uid)));
 return snap.size;
}
export const referralBadges=(count:number)=>[
 {title:'Archive Ambassador',threshold:1},
 {title:'Community Recruiter',threshold:5},
 {title:'Investigator Pathfinder',threshold:10},
].map(b=>({...b,earned:count>=b.threshold}));
