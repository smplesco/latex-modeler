// Cloud features (sign-in, a page library that follows you between devices, short share links), on Firebase.
// This file is tiny and always loaded; the Firebase SDK itself loads only when a project is configured and
// something needs it, so start-up stays light and the app works the same with no project set.
import { FIREBASE_CONFIG } from './config';
import { isTauri } from '../platform';

export interface CloudUser { uid: string; name: string; email: string; photo?: string }
export interface CloudPage { id: string; name: string; text: string; updated: number }
export interface CloudApi {
  readonly user: CloudUser | null;
  /** resolves once Firebase knows whether someone is signed in (it remembers between visits) */
  readonly ready: Promise<void>;
  onUser(cb: (u: CloudUser | null) => void): () => void;
  signIn(): Promise<void>;
  signOut(): Promise<void>;
  /** the signed-in user's pages, newest first; called again whenever any device changes them */
  watchPages(cb: (pages: CloudPage[]) => void, onError?: (e: Error) => void): () => void;
  /** create (no id) or overwrite a page; returns its id */
  savePage(p: { id?: string; name: string; text: string }): Promise<string>;
  deletePage(id: string): Promise<void>;
  /** store a page under a short id that anyone can open (signed in only) */
  makeLink(name: string, text: string): Promise<string>;
  readLink(id: string): Promise<{ name: string; source: string } | null>;
  testSignIn?(email: string): Promise<void>;
}

/** is a Firebase project configured for this build? */
export const cloudConfigured = () => !!FIREBASE_CONFIG;
/** can this copy of the app sign in? Google's sign-in window doesn't work inside the desktop app yet */
export const canSignIn = () => cloudConfigured() && !isTauri();

let loading: Promise<CloudApi> | null = null;
export function getCloud(): Promise<CloudApi> {
  if (!cloudConfigured()) return Promise.reject(new Error('cloud features are not set up in this build'));
  return (loading ??= import('./firebase').then(m => m.start()));
}

/** short share links: #p=<id> */
export const LINK_RE = /^#?p=([A-Za-z0-9]{6,20})$/;
export const parseShortLink = (hash: string) => LINK_RE.exec(hash.trim())?.[1] ?? null;
