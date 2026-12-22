import { collection, doc, getDocs, query, where, setDoc, addDoc, deleteDoc, serverTimestamp, limit } from 'firebase/firestore';
import { auth, db } from './firebase';

export async function subscribeNewsletter(uid:string) {
  const user = auth.currentUser;
  if (!user?.emailVerified || user.isAnonymous || !user.email || user.uid!==uid) throw new Error('Sign in with a verified email first.');
  await setDoc(doc(db, 'newsletterSubscribers', user.uid), { email: user.email, consent: true, updatedAt: serverTimestamp() });
}
export async function unsubscribeNewsletter(uid:string) {
  const user = auth.currentUser;
  if (!user || user.uid!==uid) throw new Error('Sign in first.');
  await deleteDoc(doc(db, 'newsletterSubscribers', user.uid));
}
export async function submitCommunityEntry(kind: 'event' | 'investigation' | 'evidence' | 'directory', title: string, description: string, reference: string, date: string) {
  const user = auth.currentUser;
  if (!user?.emailVerified) throw new Error('Sign in first.');
  return addDoc(collection(db, 'communityEntries'), { kind, title: title.trim(), description: description.trim(), reference: reference.trim(), date, uid: user.uid, status: 'Pending', createdAt: serverTimestamp() });
}
export async function listPublishedCommunity(kind: 'event' | 'challenge' | 'newsletter' | 'evidence' | 'directory' | 'spotlight' | 'poll') {
  return getDocs(query(collection(db, 'communityPublished'), where('kind', '==', kind), limit(100)));
}
export {BADGES as investigatorBadges} from './investigatorProgression';
