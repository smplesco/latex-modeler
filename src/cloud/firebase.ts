// The Firebase side of cloud features (loaded only when a Firebase project is configured).
// Spark (free) plan only: Auth and Firestore straight from the browser, guarded by firestore.rules. No Cloud
// Functions or Cloud Storage, so pages are kept as Firestore documents (a page is text, well under the 1 MiB limit).
//   apps/latex-modeler/users/{uid}/pages/{id}  { name, text, updated }   the signed-in user's own library
//   apps/latex-modeler/links/{id}              { n, s, owner, created }  short share links: anyone can open, nobody can list
import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut as fbSignOut, signInWithEmailAndPassword, createUserWithEmailAndPassword, type User } from 'firebase/auth';
import { initializeFirestore, connectFirestoreEmulator, collection, doc, getDoc, setDoc, deleteDoc, onSnapshot, serverTimestamp, query, orderBy, limit, type Firestore } from 'firebase/firestore';
import { FIREBASE_CONFIG, USE_EMULATOR, APP_ID } from './config';
import type { CloudUser, CloudPage, CloudApi } from './index';

export const MAX_CLOUD_TEXT = 800_000;   // characters; keeps a page document under Firestore's 1 MiB limit
const MAX_PAGES = 500;

const randomId = (n: number) => {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';   // no 0/O, 1/l/I: easy to read out
  const r = crypto.getRandomValues(new Uint8Array(n)); let s = '';
  for (const b of r) s += A[b % A.length];
  return s;
};
const toUser = (u: User | null): CloudUser | null => (u ? { uid: u.uid, name: u.displayName || u.email || 'you', email: u.email || '', photo: u.photoURL || undefined } : null);
const cleanName = (s: string) => s.replace(/[\u0000-\u001f\\/:*?"<>|]+/g, '-').trim().slice(0, 80) || 'page';
function tooBig(text: string) { if (text.length > MAX_CLOUD_TEXT) throw new Error(`this page is too large for the cloud (${Math.round(text.length / 1000)}k characters; the limit is ${MAX_CLOUD_TEXT / 1000}k)`); }
/** Firebase errors in plain words */
function plain(e: any): Error {
  const c = String(e?.code || '');
  if (c === 'auth/popup-closed-by-user' || c === 'auth/cancelled-popup-request') return new Error('sign-in was cancelled');
  if (c === 'auth/popup-blocked') return new Error('the browser blocked the sign-in window: allow pop-ups for this site and try again');
  if (c === 'auth/unauthorized-domain') return new Error(`sign-in isn't allowed on ${location.hostname} yet: add it under Authentication → Settings → Authorized domains in the Firebase console`);
  if (c === 'permission-denied') return new Error('the cloud refused this (are you still signed in?)');
  if (c === 'resource-exhausted') return new Error("the cloud's free daily allowance is used up: try again tomorrow");
  if (c === 'unavailable') return new Error("can't reach the cloud: check your connection");
  return e instanceof Error ? e : new Error(String(e));
}

export function start(): CloudApi {
  const app = initializeApp(FIREBASE_CONFIG!, 'latex-modeler');
  const auth = getAuth(app);
  // long polling where WebSockets/streams are blocked (school networks, some proxies)
  const db: Firestore = initializeFirestore(app, { experimentalAutoDetectLongPolling: true, ignoreUndefinedProperties: true });
  if (USE_EMULATOR) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
  const root = doc(db, 'apps', APP_ID);
  const pagesOf = (uid: string) => collection(root, 'users', uid, 'pages');
  const need = () => { const u = auth.currentUser; if (!u) throw new Error('sign in first'); return u; };

  let user: CloudUser | null = toUser(auth.currentUser);
  const userCbs = new Set<(u: CloudUser | null) => void>();
  let ready!: () => void; const whenReady = new Promise<void>(r => (ready = r));
  onAuthStateChanged(auth, u => { user = toUser(u); ready(); for (const cb of userCbs) cb(user); });

  const api: CloudApi = {
    get user() { return user; },
    ready: whenReady,
    onUser(cb) { userCbs.add(cb); return () => userCbs.delete(cb); },
    async signIn() {
      try { await signInWithPopup(auth, new GoogleAuthProvider().setCustomParameters({ prompt: 'select_account' })); }
      catch (e) { throw plain(e); }
    },
    async signOut() { await fbSignOut(auth); },
    watchPages(cb, onError) {
      const u = need();
      return onSnapshot(query(pagesOf(u.uid), orderBy('updated', 'desc'), limit(MAX_PAGES)), snap => {
        cb(snap.docs.map(d => {
          const v = d.data({ serverTimestamps: 'estimate' });
          return { id: d.id, name: String(v.name ?? 'page'), text: String(v.text ?? ''), updated: v.updated?.toMillis?.() ?? Date.now() } as CloudPage;
        }));
      }, e => onError?.(plain(e)));
    },
    async savePage(p) {
      const u = need(); tooBig(p.text);
      const id = p.id || randomId(16);
      try { await setDoc(doc(pagesOf(u.uid), id), { name: cleanName(p.name), text: p.text, updated: serverTimestamp() }); }
      catch (e) { throw plain(e); }
      return id;
    },
    async deletePage(id) { const u = need(); try { await deleteDoc(doc(pagesOf(u.uid), id)); } catch (e) { throw plain(e); } },
    async makeLink(name, text) {
      const u = need(); tooBig(text);
      // links can't be overwritten (the rules allow create only), so a clash with an existing id just fails: try another
      for (let i = 0; ; i++) {
        const id = randomId(10);
        try { await setDoc(doc(root, 'links', id), { n: cleanName(name), s: text, owner: u.uid, created: serverTimestamp() }); return id; }
        catch (e: any) { if (i >= 2 || e?.code !== 'permission-denied') throw plain(e); }
      }
    },
    async readLink(id) {
      try {
        const s = await getDoc(doc(root, 'links', id));
        if (!s.exists()) return null;
        const v = s.data();
        return typeof v.s === 'string' ? { name: String(v.n || 'shared'), source: v.s } : null;
      } catch (e) { throw plain(e); }
    },
    // only the local emulator accepts these: they let the browser tests sign in without a Google account
    ...(USE_EMULATOR ? {
      async testSignIn(email: string) {
        try { await createUserWithEmailAndPassword(auth, email, 'test-password'); }
        catch { await signInWithEmailAndPassword(auth, email, 'test-password'); }
      },
    } : {}),
  };
  return api;
}
