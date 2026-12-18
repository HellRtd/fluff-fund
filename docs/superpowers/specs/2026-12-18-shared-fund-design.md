# Shared fund: design

Status: draft for the owner's approval, 18 Dec 2026.
Base spec: `2026-12-10-fluff-fund-design.md` and `2026-12-11-fluff-fund-upgrades-design.md`. Every rule there still binds: integer cents, two themes, WCAG 2.2 AA, sentence case, the motion split.
Rules: `docs/architecture.md` P1 to P11. This design reverses P10 and changes P9 (see Constraints).

Calls marked *(call)* were made while writing this design. The owner can overturn any of them.

## Intent

Today every goal, deposit and vault lives in one browser's localStorage (`fluff-fund/state@1`). A second device shows nothing, and a cleared browser loses everything except a downloaded backup.

The owner wants two things:

1. The same fund on every device that signs in. Losing a browser loses nothing.
2. A second person who sees the whole fund and changes it, within limits the owner sets.

## Decisions the owner made

| Question | Answer |
|---|---|
| Is the data only for the owner? | No. A second person sees it and changes it. |
| Do both change the same things? | Yes, one shared fund. The second account has limited access set by permissions. |
| How are permissions set? | Five on and off switches the owner controls: deposits, goals, vaults, savings rules, backups. |
| Must the app work with no internet? | No. Online only. |
| Which service holds the data? | Firebase (Google): Authentication, Cloud Firestore, Hosting, on the free Spark plan. |
| Real money figures now, or sharing first? | Sharing first. Income, fixed costs, vault balances and the spending list stay demo figures until the next project adds screens to enter them. |

## Goals

- The owner signs in on a phone and a laptop and sees the same numbers on both.
- A change by either person shows on the other's open screen within 2 seconds.
- The second person can do exactly what the owner's switches allow. The server refuses everything else, whatever the browser sends.
- Two deposits made at the same moment both apply. Each is checked against the fund as the other left it.
- The owner's existing local data moves into the shared fund on first sign-in, unchanged to the cent.

## Non-goals

- Offline use. While offline, the app shows the last data it received and blocks every change.
- More than two people. The data model allows more members later; the screens support one.
- Per-goal sharing. The second person sees every goal.
- Screens to enter income, fixed costs, vault balances and the spending list. They are the next project and will write straight to Firestore.
- Native apps, bank connections, notifications.

## Anti-goals

- A lost deposit. Two people changing money at once must never drop one change.
- A switch enforced only in the browser. A member who edits the page's code must still be refused.
- A service that stops after days without use. This ruled out Supabase's free plan, which pauses after about a week.
- A figure off by one cent after a round trip through the server.

## Approaches considered

| Approach | Trade | Outcome |
|---|---|---|
| Firebase | Sign-in, live database and server rules in one service. Free plan does not pause. Rules use Google's own language; leaving needs an export script. | Chosen by the owner. |
| Supabase | Standard Postgres; switches become SQL row rules; clean export. Free projects pause after about a week without use. | Rejected: the pause breaks a personal app opened every few days. |
| Own server (Node and SQLite) | Full control, no vendor. The owner runs backups, updates and sign-in. | Rejected: upkeep with no gain for two users. |
| Offline first sync | Works with no signal. Needs a merge rule for every field and late refusals of blocked changes. | Rejected with offline use. |

## Who can do what

There are two roles. The **owner** created the fund and can do everything. The **member** is the one invited person.

The member can always read the whole fund, including income and fixed costs, and can always download a backup. Each switch adds the right to change one area:

| Switch | Store actions it allows | Starts |
|---|---|---|
| Deposits | `quickFund` | On |
| Goals | `addGoal`, `deleteGoal`, `markPurchased`, `setPrimary`, `setAllocation`, `restoreAllocations`, `assignUnassigned`, `rebalance`, `setAutoSweep`, `setDiscretionaryBudget`, `toggleRedirect` | On |
| Vaults | `sealVault`, `unsealVault` | Off |
| Savings rules | `addRule`, `toggleRule`, `deleteRule`, `triggerRule` | Off |
| Backups | `restoreBackup`, `resetDemo` | Off |

*(call)* The budget, auto-sweep and ledger redirect actions sit under Goals, because each one changes how money splits across goals.

*(call)* A deposit also draws cash from vaults, and can clear a funded goal's allocation and the primary goal. The Deposits switch covers those writes when they come from a deposit.

Only the owner can invite, remove the member and change switches. A switch change applies to the member's next action, with no reload.

Screens hide or disable what the member cannot do, with a short reason ("The owner has turned off vault changes."). The server rules are the real check; the screens only save a refused round trip.

## How it works

### Sign-in

*(call)* Firebase Authentication with Google sign-in. Both people need a Google account. No passwords are stored by the app.

Before sign-in, the page shows the Fluff Fund name, one sentence on what signing in does, and a "Sign in with Google" button. The finance screens do not render until the fund loads.

### Invite

The owner opens a Sharing panel (owner only), types the member's email address and sets the switches. The member signs in with that Google account and joins the fund. The owner can remove the member; the member's next read or write is refused.

*(call)* Any other Google account can sign in, then sees "This Google account has no access to a fund. Ask the owner to invite you." It cannot read, write or create a fund, so it uses no Firestore quota.

*(call)* The rules name the owner by Firebase user id, an opaque string set once at setup. The owner's email stays out of the public repo.

### Data in Firestore

*(call)* One fund, stored in Firestore location `asia-south1` (Mumbai), the closest to Colombo. The location cannot change later.

- `funds/{fundId}`: profile, `primaryGoalId`, `redirectedIds`, `autoSweep`, `version`, `seededAt`, `ownerUid`.
- `funds/{fundId}/members/{uid}`: role, email, the five switches.
- `funds/{fundId}/goals/{goalId}`, `vaults/{vaultId}`, `ledger/{itemId}`, `rules/{ruleId}`: one document per item, with the fields `AppState` has today.
- `funds/{fundId}/activity/{id}`: who did what and when, written with each change.

Splitting items into their own documents lets the rules tell a deposit (a change to one goal's `savedCents`) from a goal edit, and keeps two people's edits to different goals from colliding.

Every amount stays integer cents. Other fields take the last write.

*(call)* A deposit runs as a Firestore transaction. It reads the goal and the vaults, runs `planDeposit`, and writes the result. If the other person changed any of them first, Firestore re-runs it on the new figures. The second of two deposits is then capped as a single deposit is today: at what the goal still needs, or refused when unsealed vaults lack the cash. No goal passes its target and no vault drops below Rs 0.

### What the server checks

*(call)* Security rules check three things on every write, on the free Spark plan:

1. The writer is the owner or the member. Nobody else reads or writes.
2. Each changed field sits in an area whose switch is on (the table in Who can do what). Owner-only actions refuse the member.
3. Money that moves between goals and vaults adds up. A goal's rise in `savedCents` equals the fall in vault `freeCashCents`, no vault drops below Rs 0, no sealed vault is drawn, and no goal passes its target. The rules read each goal and vault before and after the write; the fund has four vaults and no action adds one.

Other values (names, targets, allocations) are checked for type and range only: integer cents, never below 0. A member who edits the page's code could therefore set an odd allocation inside an area their switch opens, and could not create money. Re-running every store action on the server needs Cloud Functions, which needs the paid Blaze plan; that is out of scope.

### Live updates

The store listens to the fund with Firestore snapshot listeners and rebuilds `AppState` from them. The derived model, the 1 second interest tick and every component keep working from `AppState` as now. Store actions keep their pure plan, apply, commit shape (P2); commit becomes a Firestore write in place of a localStorage save.

### Undo

Today Undo restores a whole saved `AppState`. With two people, that would erase the other person's changes made in between.

*(call)* Undo now reverts only the fields the undone action changed. If the other person has changed one of those fields since, Undo is refused with "Undo is not possible. {Name} changed this since." A deposit's undo runs as a transaction that returns its own cents to the vaults they came from, even if the other person deposited since.

### Offline

*(call)* When the browser goes offline or Firestore reports cached data, a bar shows "Offline. Changes are paused until you reconnect." Every action is blocked; figures stay readable. Firestore must not queue writes while offline.

### First sign-in with local data

On the owner's first sign-in, if the browser holds `fluff-fund/state@1` and the fund is empty, the app uploads that state as the fund, then keeps the local copy unchanged. If both hold data, the app asks which to keep, with the goal count and total saved of each.

### Backups

Download backup stays, for both people. Restore needs the Backups switch and replaces the shared fund for both people, after a confirm that says so.

### Hosting

*(call)* Firebase Hosting serves the built app. The Firebase web config goes in the repo; it identifies the project and is not a secret. Security comes from the rules.

### Activity

A short list, newest first, shows each change with the person's name and time: "{Name} added Rs 5,000 to Leica. 10:42."

*(call)* The list is a record nobody can rewrite. Every member write adds one entry in the same batch, and the rules require it. Each entry carries the writer's user id, checked against the signed-in account. Nobody edits or deletes entries. The list shows the newest 100; older entries stay stored, a few kB a year.

## Constraints

- **P10 reverses.** The app talks to its own Firebase project and nothing else. The README's privacy line changes to say data is stored in the owner's Firebase project.
- **P9 changes.** *(call)* The Firebase SDK (Authentication and Firestore) loads in its own chunk after the sign-in screen paints. The first-load budget (250 kB gzip) stays. Today's first load is 236.8 kB.
- Security rules enforce every row of the switch table and the owner-only actions. *(call)* Each rule has a test that runs against the Firebase emulator in CI.
- `npm test`, the build, `check:budget`, `check:contrast`, `check:design` and `shoot.mjs` keep passing. `shoot.mjs` runs against the emulator, never the live project.
- The idle rules (P6) hold: an open, unchanged page does no work but the 1 second tick and Firestore's own connection.
- Cost: the free Spark plan. Two people stay far inside 50,000 reads and 20,000 writes a day.

## Left to the builder

- Document field names beyond those above, indexes, and the exact rule syntax.
- How the snapshot listeners map into the zustand store.
- The layout of the sign-in screen, Sharing panel, offline bar and activity list, within the design system.
- How CI starts the emulator and deploys.

## Owner steps outside the code

- Create the Firebase project with the owner's Google account, turn on Google sign-in, Firestore in `asia-south1`, and Hosting.
- Sign in once on the deployed app, copy the user id from the console's Authentication tab, and hand it to the builder for the rules.
- Give CI a deploy credential as a GitHub secret, or deploy by hand with `firebase deploy`.
