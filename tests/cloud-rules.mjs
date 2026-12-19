// Firestore security rules test (firestore.rules), against the local emulator:
//   npm run test:rules        (starts the emulator, needs Java)
import fs from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, serverTimestamp } from 'firebase/firestore';

const env = await initializeTestEnvironment({ projectId: 'latex-modeler', firestore: { rules: fs.readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
let failed = 0;
const t = async (name, p) => { try { await p; console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '->', e.message); } };

const ann = env.authenticatedContext('ann').firestore(), bob = env.authenticatedContext('bob').firestore(), anon = env.unauthenticatedContext().firestore();
const page = (db, uid, id) => doc(db, 'apps/latex-modeler/users', uid, 'pages', id);
const link = (db, id) => doc(db, 'apps/latex-modeler/links', id);
const good = () => ({ name: 'wave.lmdl', text: 'page 10 x 10\n', updated: serverTimestamp() });

// the page library
await t('owner can save a page', assertSucceeds(setDoc(page(ann, 'ann', 'abcdefgh12345678'), good())));
await t('owner can read it back', assertSucceeds(getDoc(page(ann, 'ann', 'abcdefgh12345678'))));
await t('owner can list their pages', assertSucceeds(getDocs(collection(ann, 'apps/latex-modeler/users/ann/pages'))));
await t('owner can overwrite it', assertSucceeds(setDoc(page(ann, 'ann', 'abcdefgh12345678'), { ...good(), text: 'changed' })));
await t('someone else cannot read it', assertFails(getDoc(page(bob, 'ann', 'abcdefgh12345678'))));
await t('someone else cannot list it', assertFails(getDocs(collection(bob, 'apps/latex-modeler/users/ann/pages'))));
await t('someone else cannot write into it', assertFails(setDoc(page(bob, 'ann', 'zzzzzzzz12345678'), good())));
await t('signed out cannot read it', assertFails(getDoc(page(anon, 'ann', 'abcdefgh12345678'))));
await t('extra fields are refused', assertFails(setDoc(page(ann, 'ann', 'abcdefgh22222222'), { ...good(), admin: true })));
await t('a client-chosen time is refused', assertFails(setDoc(page(ann, 'ann', 'abcdefgh22222222'), { ...good(), updated: new Date(0) })));
await t('an oversized page is refused', assertFails(setDoc(page(ann, 'ann', 'abcdefgh22222222'), { ...good(), text: 'x'.repeat(800001) })));
await t('an empty name is refused', assertFails(setDoc(page(ann, 'ann', 'abcdefgh22222222'), { ...good(), name: '' })));
await t('a strange page id is refused', assertFails(setDoc(page(ann, 'ann', 'a/../b'.replace(/\W/g, '') + '!'), good())));
await t('someone else cannot delete it', assertFails(deleteDoc(page(bob, 'ann', 'abcdefgh12345678'))));
await t('owner can delete it', assertSucceeds(deleteDoc(page(ann, 'ann', 'abcdefgh12345678'))));

// short links
const L = () => ({ n: 'wave.lmdl', s: 'page 10 x 10\n', owner: 'ann', created: serverTimestamp() });
await t('signed in can make a link', assertSucceeds(setDoc(link(ann, 'Abcdefgh23'), L())));
await t('anyone can open a link, even signed out', assertSucceeds(getDoc(link(anon, 'Abcdefgh23'))));
await t('nobody can list links', assertFails(getDocs(collection(ann, 'apps/latex-modeler/links'))));
await t('signed out cannot make a link', assertFails(setDoc(link(anon, 'Bbcdefgh23'), L())));
await t('a link cannot claim another owner', assertFails(setDoc(link(bob, 'Cbcdefgh23'), L())));
await t('a link cannot be overwritten', assertFails(setDoc(link(ann, 'Abcdefgh23'), { ...L(), s: 'hijacked' })));
await t('a link cannot be edited', assertFails(updateDoc(link(ann, 'Abcdefgh23'), { s: 'hijacked' })));
await t('a link with the wrong id shape is refused', assertFails(setDoc(link(ann, 'short'), L())));
await t('an oversized link is refused', assertFails(setDoc(link(ann, 'Dbcdefgh23'), { ...L(), s: 'x'.repeat(800001) })));
await t('someone else cannot delete a link', assertFails(deleteDoc(link(bob, 'Abcdefgh23'))));
await t('the owner can delete a link', assertSucceeds(deleteDoc(link(ann, 'Abcdefgh23'))));

// everything else is closed
await t('other paths are closed', assertFails(setDoc(doc(ann, 'apps/elementle/anything/x'), { a: 1 })));
await t('the app root is closed', assertFails(getDoc(doc(ann, 'apps/latex-modeler'))));

await env.cleanup();
console.log(failed ? `\n${failed} rule check(s) failed` : '\nall rule checks passed');
process.exit(failed ? 1 : 0);
