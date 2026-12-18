// The owner, the member, invites and the activity record. Only the owner invites, changes switches
// and removes; an invited account joins itself. Each of these writes a change record in area `people`.
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  type DocumentReference,
  type DocumentSnapshot,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { AREAS, isSwitches, normalizeEmail, type Role, type Switches } from '../lib/access';
import type { WriteResult } from '../state/fundWriter';
import type { SignedIn } from './auth';
import { firebase, FUND_PATH, listenTogether, reasonOf, Stop } from './client';
import { writeChange, type ChangeNote, type Write, type Writes } from './writer';

export interface Person {
  uid: string;
  email: string;
  name: string;
  switches: Switches;
  joinedAt: Date | null;
}
export interface Invite {
  email: string;
  switches: Switches;
  invitedAt: Date | null;
}
export interface People {
  ownerUid: string;
  ownerName: string;
  members: Person[];
  invites: Invite[];
}
export interface ActivityEntry {
  id: string;
  by: string;
  /** null while the server time of a local write is pending. */
  at: Date | null;
  text: string;
}

const ACTIVITY_LIMIT = 100;
const everyArea = (on: boolean): Switches => Object.fromEntries(AREAS.map((a) => [a, on])) as Switches;

const text = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const dateOf = (v: unknown): Date | null => (v instanceof Timestamp ? v.toDate() : null);
const byEmail = (a: { email: string }, b: { email: string }) => (a.email < b.email ? -1 : a.email > b.email ? 1 : 0);

/** A member doc, or null when a field fails validation (P4). */
function personOf(d: QueryDocumentSnapshot): Person | null {
  const email = text(d.get('email'));
  const name = text(d.get('name'));
  const switches: unknown = d.get('switches');
  if (email === null || name === null || !isSwitches(switches)) return null;
  return { uid: d.id, email, name, switches: { ...switches }, joinedAt: dateOf(d.get('joinedAt')) };
}

function inviteOf(d: QueryDocumentSnapshot): Invite | null {
  const email = text(d.get('email'));
  const switches: unknown = d.get('switches');
  if (email === null || !isSwitches(switches)) return null;
  return { email, switches: { ...switches }, invitedAt: dateOf(d.get('invitedAt')) };
}

function entryOf(d: QueryDocumentSnapshot): ActivityEntry | null {
  const by = text(d.get('by'));
  const said = text(d.get('text'));
  if (by === null || said === null) return null;
  return { id: d.id, by, at: dateOf(d.get('at')), text: said };
}

const valid = <T>(items: (T | null)[]): T[] => items.filter((x): x is T => x !== null);

/** The owner, the members and the open invites, once all have delivered and after each change. */
export function subscribePeople(on: (p: People) => void, onError: (reason: 'denied' | 'failed') => void): () => void {
  const { db } = firebase();
  return listenTogether(
    doc(db, FUND_PATH),
    [collection(db, FUND_PATH, 'members'), collection(db, FUND_PATH, 'invites')],
    (fund, [members, invites]) =>
      on({
        ownerUid: text(fund.get('ownerUid')) ?? '',
        ownerName: text(fund.get('ownerName')) ?? '',
        members: valid(members?.docs.map(personOf) ?? []).sort(byEmail),
        invites: valid(invites?.docs.map(inviteOf) ?? []).sort(byEmail),
      }),
    onError,
  );
}

/** The newest 100 change records, newest first. */
export function subscribeActivity(
  on: (entries: ActivityEntry[]) => void,
  onError: (reason: 'denied' | 'failed') => void,
): () => void {
  const { db } = firebase();
  const newest = query(collection(db, FUND_PATH, 'changes'), orderBy('at', 'desc'), limit(ACTIVITY_LIMIT));
  return onSnapshot(
    newest,
    (snap) => on(valid(snap.docs.map(entryOf))),
    (error) => onError(reasonOf(error) === 'denied' ? 'denied' : 'failed'),
  );
}

/** A change in area `people`, written as `uid`, or else as the signed-in account. */
function peopleChange(said: string, writes: Writes, uid?: string): Promise<WriteResult> {
  const by = uid ?? firebase().auth.currentUser?.uid;
  if (!by) return Promise.resolve({ ok: false, reason: 'denied' });
  const note: ChangeNote = { area: 'people', kind: 'edit', text: said };
  return writeChange(by, note, {}, writes);
}

/** Owner only. Invites `email` with `switches`; the invite is keyed by the trimmed, lower-case address. */
export function invite(email: string, switches: Switches): Promise<WriteResult> {
  const address = normalizeEmail(email);
  if (!address || !isSwitches(switches)) return Promise.resolve({ ok: false, reason: 'failed' });
  return peopleChange(`invited ${address}.`, [
    { path: `invites/${address}`, op: 'set', data: { email: address, switches, invitedAt: serverTimestamp() } },
  ]);
}

/** Owner only. Sets a member's switches, by uid, or an open invite's, by email. */
export function setSwitches(target: { uid: string } | { email: string }, switches: Switches): Promise<WriteResult> {
  const address = 'email' in target ? normalizeEmail(target.email) : null;
  const path = 'uid' in target ? `members/${target.uid}` : address ? `invites/${address}` : null;
  if (!path || !isSwitches(switches)) return Promise.resolve({ ok: false, reason: 'failed' });
  return peopleChange('changed the switches.', [{ path, op: 'update', data: { switches } }]);
}

/** Owner only. Deletes the member doc when `uid` is given, and any invite for `email`. */
export function removePerson(person: { uid?: string; email: string }): Promise<WriteResult> {
  const address = normalizeEmail(person.email);
  const writes: Write[] = [];
  if (person.uid) writes.push({ path: `members/${person.uid}`, op: 'delete' });
  if (address) writes.push({ path: `invites/${address}`, op: 'delete' });
  if (writes.length === 0) return Promise.resolve({ ok: false, reason: 'failed' });
  return peopleChange(`removed ${address ?? person.email}.`, writes);
}

/**
 * The invited account creates its own member doc with the invite's switches and deletes the invite,
 * in one transaction. 'denied' when no invite names the account's email.
 */
export function joinWithInvite(user: SignedIn): Promise<WriteResult> {
  const address = normalizeEmail(user.email);
  if (!address) return Promise.resolve({ ok: false, reason: 'denied' });
  const { db } = firebase();
  return peopleChange(
    'joined the fund.',
    async (tx) => {
      const found = await tx.get(doc(db, FUND_PATH, 'invites', address));
      const switches: unknown = found.get('switches');
      if (!found.exists() || !isSwitches(switches)) throw new Stop('denied');
      return [
        { path: `members/${user.uid}`, op: 'set', data: { email: address, name: user.name, switches, joinedAt: serverTimestamp() } },
        { path: `invites/${address}`, op: 'delete' },
      ];
    },
    user.uid,
  );
}

/** The document, or null when the rules refuse the read. Any other failure rejects. */
async function readIfAllowed(ref: DocumentReference): Promise<DocumentSnapshot | null> {
  try {
    return await getDoc(ref);
  } catch (error) {
    if (reasonOf(error) === 'denied') return null;
    throw error;
  }
}

/**
 * What the account may do. A member doc makes it the member, with that doc's switches. Otherwise the
 * rules let only the owner read funds/main, present or not. Otherwise an invite for its verified
 * email makes it 'invited'. Rejects when Firestore cannot answer, as when offline.
 */
export async function accessOf(user: SignedIn): Promise<{ role: Role; switches: Switches } | 'invited' | 'none'> {
  const { db } = firebase();
  const member = await getDoc(doc(db, FUND_PATH, 'members', user.uid));
  if (member.exists()) {
    const switches: unknown = member.get('switches');
    return { role: 'member', switches: isSwitches(switches) ? { ...switches } : everyArea(false) };
  }
  if (await readIfAllowed(doc(db, FUND_PATH))) return { role: 'owner', switches: everyArea(true) };
  const address = normalizeEmail(user.email);
  const invited = address ? await readIfAllowed(doc(db, FUND_PATH, 'invites', address)) : null;
  return invited?.exists() ? 'invited' : 'none';
}
