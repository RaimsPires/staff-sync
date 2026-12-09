# Branch inventory (2026-12-09)

All commits by TechShin0bi. Nothing pushed; backup tags created (`backup/*-2026-12-09`, 6 tags incl. `backup/origin-*`).

| Branch | Last commit | Ahead of main | Behind main | Merged into main? | Disposition |
|---|---|---|---|---|---|
| main (c1edd0e) | 2026-10-19 | 0 | 0 | base | Base. Chosen because it is the only trunk (no master/develop). Local main has diverged from origin/main by 1 commit each way. |
| mobile-ui (60cde5d) | 2026-10-23 | 5 | 0 | no | Already an ancestor of ui-backend-merge, so already merged transitively. Skipped. |
| ui-backend-merge (8e8e0b8) | 2026-12-09 | 9 | 0 | no | Merged first (7df2fd9). Superset of all local work. |
| origin/main (fd0a2d2 "init mobile") | 2026-10-19 | 1 | 1 | n/a | Merged second (2c0c106). Early Expo scaffold. |
| origin/mobile-ui, origin/ui-backend-merge | — | — | — | — | Identical to local tips. |

## Merge order
main -> ui-backend-merge (includes mobile-ui) -> origin/main.

## Conflicts
- `mobile/package.json` (content): origin/main is an older scaffold; kept the ui-backend-merge side for both hunks (expo-location, expo-notifications, react-hook-form, libphonenumber-js, etc. would otherwise be lost). Trivial.
- `mobile/yarn.lock` (add/add): kept ui-backend-merge version rather than regenerate (regeneration needs an install, forbidden in the read-only audit). **Follow-up: run `yarn install` in Phase 2 to verify lockfile consistency.**
- No logic conflicts. Final tree is byte-identical to `ui-backend-merge` (`git diff ui-backend-merge HEAD` is empty), i.e. origin/main added nothing.

## Skipped / needs decision
None. Decision for you: local `main` and `origin/main` have diverged; origin/main's "init mobile" is superseded. Suggest eventually fast-forwarding main to this branch via PR.

## Build status of integration/all-branches
| Check | Result |
|---|---|
| backend `import staffsync.main` | OK |
| alembic heads | 1 head (0005), no divergence |
| admin `next typegen && tsc --noEmit` | pass |
| admin `eslint` | 0 errors, 1 warning |
| mobile `tsc --noEmit` | pass |
| mobile `expo lint` | 0 errors, 15 warnings |
