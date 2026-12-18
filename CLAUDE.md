# Fluff Fund: rules for every change

1. `docs/architecture.md` binds every change. The owner made it the rule on 18 Dec 2026.
2. Read principles P1 to P11 and the checklist at the end of that file before writing code.
3. A change that cannot follow a principle stops. The owner decides, and the architecture doc is amended in an earlier commit. Code never runs ahead of the doc.
4. Every plan names, per task, the principles it touches. Every review checks the diff against them.
5. `docs/design-system/README.md` binds every screen. `npm run check:design` must pass.
6. Every push keeps CI green: `npm test`, `npm run build`, `check:budget`, `check:contrast`, `check:design` and the quick browser group.
