# Set up Firebase for Fluff Fund

The owner does these 9 steps once. They put the fund in the owner's own Firebase project on the free Spark plan. No Cloud Functions and no billing account are needed.

You need a Google account, Node 22 and a clone of the repository with `npm install` run. The emulator tests need Java 25 or later, and the steps below do not.

The fund lives at `funds/main` in Firestore. Only the owner and one invited person can read or write it. The rules in `firestore.rules` enforce this on the server.

## 1. Create the project

1. Open the [Firebase console](https://console.firebase.google.com) and choose Add project.
2. Name it, for example `fluff-fund`. The console shows the project id under the name. Write it down.
3. Turn off Google Analytics when the console asks. The app sends no analytics (architecture P10).

## 2. Turn on Google sign-in

1. Open Build, then Authentication, then Get started.
2. Open Sign-in method, choose Google and switch it on.
3. Pick a support email and save.

The authorized domains already include `localhost` and the project's `firebaseapp.com` and `web.app` addresses. A custom domain needs adding under Authentication, Settings.

## 3. Create Firestore in asia-south1

1. Open Build, then Firestore Database, then Create database.
2. Choose the location `asia-south1` (Mumbai). The location cannot change later.
3. Start in production mode. Step 9 deploys the real rules.

## 4. Turn on Hosting

1. Open Build, then Hosting, then Get started.
2. Click through the console's instructions. `firebase.json` in the repository already holds the Hosting settings, so nothing else is needed here.

The site address is `https://<project id>.web.app`.

## 5. Copy the web config into the code

1. Open Project settings, then General, then Your apps.
2. Choose the web icon, name the app and register it. Leave Hosting unticked.
3. Copy four values from the `firebaseConfig` the console shows: `apiKey`, `authDomain`, `projectId` and `appId`.
4. Paste them into `FIREBASE_CONFIG` in `src/firebase/config.ts`.

An empty field leaves the app on its not-set-up screen. That screen names `src/firebase/config.ts`.

The web config is public by design. It names the project and grants no access. The security rules and Google sign-in protect the data, so the file is committed and shipped in the build.

## 6. Sign in once

1. Run `npm run dev` and open `http://localhost:5173`.
2. Choose Sign in with Google. The popup opens Google's sign-in page.
3. Sign in with the owner's Google account.

The app then shows "The fund could not be loaded. Check your connection and reload." This is expected. Production mode's default rules refuse every read, so the app's first read of the fund fails as it would offline. The sign-in still adds you to the project's user list.

## 7. Put your user id in the rules

1. Open Authentication, then Users in the console.
2. Copy the User UID of the owner's account. It is an opaque string of letters and digits.
3. Open `firestore.rules`. Replace `OWNER_UID_NOT_SET` in this line with the id, keeping the quotes:

```
function ownerUid() { return 'OWNER_UID_NOT_SET'; }
```

The id is not a secret, and the owner's email address stays out of the repository.

## 8. Check the rules

Run `npm run check:deploy`.

The command runs `scripts/emulator-rules.mjs --check`. It reads `firestore.rules` and exits 1 while the text `OWNER_UID_NOT_SET` remains. It prints `firestore.rules names an owner.` when the placeholder is gone. It does not check that the id is right, so copy it with care.

## 9. Deploy

1. Run `npm run build`.
2. Run `npx firebase login` once.
3. Run `npx firebase deploy --project <project id>`.

The deploy publishes the Firestore rules, the Firestore indexes and the files in `dist/` to Hosting. The `--project` flag is needed because `.firebaserc` names the emulator project `demo-fluff-fund`.

Open the site address and choose Sign in with Google with the owner's account. The first sign-in creates the fund from this browser's saved data, or from the demo data when it holds none. A browser that already has a fund on the server asks which copy to keep.

## Invite the other person

1. Choose the round account button in the header. It opens Sharing.
2. Type the person's email address under "Email of the person to invite" and choose Invite.
3. The person signs in with that Google account and joins the fund.
4. Use the five switches to set what they can change. Deposits and Goals start on. Vaults, Savings rules and Backups start off.
5. Choose Remove to end their access. A second press confirms it.

A switch applies to the person's next action with no reload.

## When something fails

| Screen or message | Cause | Fix |
|---|---|---|
| "Fluff Fund is not connected to Firebase yet." | `FIREBASE_CONFIG` has an empty field | Fill all four fields (step 5) |
| "This Google account has no access to a fund." | The account is not the owner and has no invite | Invite it from Sharing, or sign in as the owner |
| `npm run check:deploy` exits 1 | `firestore.rules` still holds `OWNER_UID_NOT_SET` | Paste the owner's id (step 7) |
| The sign-in popup reports an unauthorized domain | The address is missing from the authorized domains | Add it under Authentication, Settings |
| "The fund could not be loaded." | The connection dropped, or the rules are not deployed | Reload, then run step 9 |

## Test against the emulators

The emulator suites run on your machine and never touch the project. They need Java 25 or later (Temurin 25 in CI), because firebase-tools 16.0.1 requires it.

| Command | What it does |
|---|---|
| `npm run test:emulator` | Starts the Auth and Firestore emulators and runs the rules and writer tests |
| `npm run build:emulator` | Builds `dist-emulator/` for the emulators on project `demo-fluff-fund` |
| `npm run check:browser` | Runs the browser checks against the emulator build and the emulators |

The emulators use Firestore on port 8080 and Auth on port 9099. In an emulator build, `?as=owner`, `?as=member`, `?as=outsider` and `?as=none` sign in as a test identity. With no `?as=` the page signs in as the owner. `?as=none` signs out.
