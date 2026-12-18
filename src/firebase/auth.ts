// Google sign-in, and the test identities of emulator builds.
import { GoogleAuthProvider, onAuthStateChanged, signInWithCustomToken, signInWithPopup, signOut, type User } from 'firebase/auth';
import { firebase } from './client';
import { EMULATORS, USE_EMULATORS } from './config';

export interface SignedIn {
  uid: string;
  email: string;
  name: string;
}

function signedIn(user: User): SignedIn {
  const email = user.email ?? '';
  return { uid: user.uid, email, name: user.displayName || email };
}

/** Calls `on` with the signed-in account, or null, now and on every change. Returns the unsubscribe. */
export function watchUser(on: (user: SignedIn | null) => void): () => void {
  return onAuthStateChanged(firebase().auth, (user) => on(user ? signedIn(user) : null));
}

export async function signInWithGoogle(): Promise<void> {
  await signInWithPopup(firebase().auth, new GoogleAuthProvider());
}

export async function signOutUser(): Promise<void> {
  await signOut(firebase().auth);
}

// The identities of tests/emulator/helpers.ts.
const IDENTITIES: Record<string, { uid: string; email: string; name: string }> = {
  owner: { uid: 'test-owner', email: 'owner@example.com', name: 'Owner' },
  member: { uid: 'test-member', email: 'member@example.com', name: 'Member' },
  outsider: { uid: 'test-outsider', email: 'outsider@example.com', name: 'Outsider' },
};

const CUSTOM_TOKEN_AUDIENCE = 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit';

const base64url = (value: object): string =>
  btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/**
 * Emulator builds only. Signs in as `as` from `?as=owner|member|outsider|none`; an empty value means
 * owner, and none signs out. The Auth emulator takes a token's email and email_verified from the
 * account record and drops them from custom claims, so the account is written first, through the
 * emulator's admin API, and the unsigned custom token carries the uid. The account is looked up
 * first and created only when missing, so a second sign-in sends no request the emulator refuses.
 */
export async function emulatorSignIn(as: string): Promise<void> {
  if (!USE_EMULATORS) throw new Error('emulatorSignIn runs only in emulator builds.');
  const { auth } = firebase();
  if (as === 'none') return signOut(auth);
  const who = IDENTITIES[as || 'owner'];
  if (!who) throw new Error(`No emulator identity named "${as}".`);

  const base = `http://${EMULATORS.host}:${EMULATORS.authPort}/identitytoolkit.googleapis.com/v1/projects/${EMULATORS.projectId}`;
  const admin = (path: string, body: object) =>
    fetch(`${base}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
      body: JSON.stringify(body),
    });
  const found = await admin('accounts:lookup', { localId: [who.uid] });
  if (!found.ok) throw new Error(`The Auth emulator refused the ${as} lookup (HTTP ${found.status}).`);
  const { users } = (await found.json()) as { users?: unknown[] };
  if (!users?.length) {
    const res = await admin('accounts', { localId: who.uid, email: who.email, emailVerified: true, displayName: who.name });
    // Another page may create the account between the lookup and this request.
    if (!res.ok && !(await res.text()).includes('DUPLICATE_LOCAL_ID')) {
      throw new Error(`The Auth emulator refused the ${as} account (HTTP ${res.status}).`);
    }
  }
  const token = `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url({ aud: CUSTOM_TOKEN_AUDIENCE, uid: who.uid })}.`;
  await signInWithCustomToken(auth, token);
}
