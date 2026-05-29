# AGENTS.md

## Cursor Cloud specific instructions

### Repository state

- **`main`** currently contains only `README.md` (project name: **whis**). There is no `package.json`, application entrypoint, or test suite on this branch.
- **`origin/cursor/canonical-graph-interfaces-947d`** adds a small TypeScript package: canonical graph interfaces for voice routing (`src/canonical-graph.ts`). It is a library/types package, not a long-running server.

### Services

| Service | Required? | Notes |
|---------|-----------|--------|
| *(none)* | No | No dev server, database, or Docker Compose stack is defined in the repo. |

### Commands (when `package.json` is present)

From the repo root after `npm ci`:

| Task | Command |
|------|---------|
| Typecheck | `npm run typecheck` |

There is no `lint`, `test`, or `dev` script until they are added to `package.json`.

### Node.js

- Use the VM’s default Node (v22+). No `.nvmrc` or `engines` field is checked in yet.
- Prefer **`npm ci`** when `package-lock.json` exists (guarded in the VM update script).

### Branch workflow

If you need to work on the TypeScript interfaces before they land on `main`, check out `cursor/canonical-graph-interfaces-947d` or merge it locally. Do not assume `package.json` exists on `main` until that branch is merged.
