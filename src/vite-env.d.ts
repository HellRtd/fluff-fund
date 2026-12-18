/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** '1' in emulator builds and the emulator suites: Firebase talks to the local emulators only. */
  readonly VITE_FIREBASE_EMULATORS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
