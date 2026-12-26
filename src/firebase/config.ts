// The owner's Firebase web config. It names the project and is not a secret: firestore.rules guard the
// data. The owner fills the four fields at setup. Emulator builds (VITE_FIREBASE_EMULATORS=1) ignore
// them and talk to the local emulators only (architecture P10).
// Imports no Firebase code, so the sign-in gate can call isConfigured() from the entry chunk.

export const FIREBASE_CONFIG: { apiKey: string; authDomain: string; projectId: string; appId: string } = {
  apiKey: 'AIzaSyA9JbWl6RjXeP_a2uPxjM_jsD03JDvJP9M',
  authDomain: 'fluff-fund.firebaseapp.com',
  projectId: 'fluff-fund',
  appId: '1:390468871978:web:f11bb0b36c7520db41e053',
};

export const USE_EMULATORS: boolean = import.meta.env.VITE_FIREBASE_EMULATORS === '1';

/** The local emulators of `npm run test:emulator` and firebase.json. */
export const EMULATORS = {
  projectId: 'demo-fluff-fund',
  host: '127.0.0.1',
  authPort: 9099,
  firestorePort: 8080,
} as const;

/** True with emulators, or once every FIREBASE_CONFIG field is set. */
export function isConfigured(): boolean {
  return USE_EMULATORS || Object.values(FIREBASE_CONFIG).every((value) => value !== '');
}
