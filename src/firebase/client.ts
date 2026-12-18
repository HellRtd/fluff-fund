// The one Firebase app, its Auth and its Firestore, and the two pieces every module here shares: the
// failure reasons and the joined listener. Only src/firebase/* imports the SDK; the rest of the app
// reaches these modules through import(), so Firebase stays out of the entry chunk (P9).
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  memoryLocalCache,
  onSnapshot,
  type DocumentReference,
  type DocumentSnapshot,
  type Firestore,
  type Query,
  type QuerySnapshot,
} from 'firebase/firestore';
import { FUND_ID } from '../lib/fundDocs';
import { EMULATORS, FIREBASE_CONFIG, USE_EMULATORS } from './config';

export const FUND_PATH = `funds/${FUND_ID}`;

let client: { auth: Auth; db: Firestore } | null = null;

/**
 * Created on first use. Firestore keeps its cache in memory only: the app is online only, so nothing
 * goes to IndexedDB. Emulator builds connect to 127.0.0.1 and nothing else (P10).
 */
export function firebase(): { auth: Auth; db: Firestore } {
  if (client) return client;
  const app = initializeApp(
    USE_EMULATORS ? { ...FIREBASE_CONFIG, apiKey: 'demo-api-key', projectId: EMULATORS.projectId } : FIREBASE_CONFIG,
  );
  const auth = getAuth(app);
  const db = initializeFirestore(app, { localCache: memoryLocalCache() });
  if (USE_EMULATORS) {
    connectAuthEmulator(auth, `http://${EMULATORS.host}:${EMULATORS.authPort}`, { disableWarnings: true });
    connectFirestoreEmulator(db, EMULATORS.host, EMULATORS.firestorePort);
  }
  client = { auth, db };
  return client;
}

export type Reason = 'denied' | 'offline' | 'failed';

/** Thrown inside a transaction to end it with `reason`. Firestore does not retry an error of ours. */
export class Stop extends Error {
  constructor(readonly reason: Reason) {
    super(reason);
  }
}

/** Firestore's permission-denied is 'denied' and unavailable is 'offline'. Anything else is 'failed'. */
export function reasonOf(error: unknown): Reason {
  if (error instanceof Stop) return error.reason;
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : null;
  return code === 'permission-denied' ? 'denied' : code === 'unavailable' ? 'offline' : 'failed';
}

/**
 * Listens to one document and some queries, and calls `on` with their latest snapshots once all have
 * delivered, then after each change. Firestore delivers each listener's snapshot in its own task, so
 * one server change to several collections arrives as several snapshots; a 0 ms timer joins them into
 * one call. A snapshot that changes no data counts only when `fromCache` flips. The first error stops
 * every listener and calls `onError` once.
 */
export function listenTogether(
  ref: DocumentReference,
  queries: readonly Query[],
  on: (doc: DocumentSnapshot, lists: QuerySnapshot[], fromCache: boolean) => void,
  onError: (reason: 'denied' | 'failed') => void,
): () => void {
  let docSnap: DocumentSnapshot | null = null;
  let docJson: string | undefined;
  const lists: (QuerySnapshot | null)[] = queries.map(() => null);
  let changed = false;
  let sentFromCache: boolean | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;

  const send = () => {
    timer = null;
    const ready = lists.filter((l): l is QuerySnapshot => l !== null);
    if (stopped || !docSnap || ready.length < lists.length) return;
    const fromCache = docSnap.metadata.fromCache || ready.some((l) => l.metadata.fromCache);
    if (!changed && fromCache === sentFromCache) return;
    changed = false;
    sentFromCache = fromCache;
    on(docSnap, ready, fromCache);
  };
  const schedule = () => {
    timer ??= setTimeout(send, 0);
  };
  const fail = (error: unknown) => {
    if (stopped) return;
    stop();
    onError(reasonOf(error) === 'denied' ? 'denied' : 'failed');
  };

  const options = { includeMetadataChanges: true };
  const unsubscribes = [
    onSnapshot(
      ref,
      options,
      (snap) => {
        const json = JSON.stringify(snap.data());
        if (!docSnap || json !== docJson) changed = true;
        docSnap = snap;
        docJson = json;
        schedule();
      },
      fail,
    ),
    ...queries.map((q, i) =>
      onSnapshot(
        q,
        options,
        (snap) => {
          if (!lists[i] || snap.docChanges().length > 0) changed = true;
          lists[i] = snap;
          schedule();
        },
        fail,
      ),
    ),
  ];

  function stop() {
    stopped = true;
    if (timer) clearTimeout(timer);
    for (const unsubscribe of unsubscribes) unsubscribe();
  }
  return stop;
}
