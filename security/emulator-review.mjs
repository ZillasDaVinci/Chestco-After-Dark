import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,setDoc,getDoc,serverTimestamp} from 'firebase/firestore';
import fs from 'node:fs';
const env=await initializeTestEnvironment({projectId:'demo-chestco-review',firestore:{rules:fs.readFileSync('security/firestore.proposed.rules','utf8')}});
try{
 const anon=env.unauthenticatedContext().firestore();
 const user=env.authenticatedContext('test-user',{email:'test@example.invalid',email_verified:true}).firestore();
 const other=env.authenticatedContext('other-user',{email:'other@example.invalid',email_verified:true}).firestore();
 const submission={locationName:'Test location',municipality:'Test municipality',description:'Synthetic emulator test only',anonymousPublic:true,permissionToPublish:false,status:'Pending',submitterUid:'test-user',createdAt:serverTimestamp(),updatedAt:serverTimestamp()};
 await assertFails(setDoc(doc(anon,'submissions','anon'),submission));
 await assertFails(setDoc(doc(user,'submissions','forged'),{...submission,adminNotes:'forged'}));
 await assertSucceeds(setDoc(doc(user,'submissions','valid'),submission));
 await assertSucceeds(getDoc(doc(user,'submissions','valid')));
 await assertFails(getDoc(doc(other,'submissions','valid')));
 await assertFails(getDoc(doc(anon,'submissions','valid')));
 await assertFails(setDoc(doc(user,'admins','test-user'),{role:'admin'}));
 await assertFails(getDoc(doc(user,'researchDrafts','private')));
 console.log('Proposed rules: eight isolated assertions passed');
}finally{await env.cleanup()}
