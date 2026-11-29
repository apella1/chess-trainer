# ADR 0005: The Web App Lives in the Monorepo (No Submodules)

## Status
Accepted (2026-11-29)

## Context
ADR 0001 put every service in one repository. In practice, `web/` was its own git repository
(its remote was a generic `react-vite-tailwind-shadcn-template` repo). The root repository
recorded it as a gitlink (mode 160000) without a `.gitmodules` entry. As a result:

- A fresh `git clone` produced an empty `web/`, so `docker compose up --build` failed from a clean
  checkout. That broke AGENTS rule 7.
- Every UI change needed two commits: one inside `web/`, then a "bump submodule" commit in the
  root. That contradicted ADR 0001's "one commit for cross-cutting changes."

## Decision
`web/` is folded into the root repository with a subtree merge (`git merge -s ours` followed by
`git read-tree --prefix=web/`). This keeps the full web commit history, reachable through the
merge commit. The root repository is the only repository. Submodules are not used anywhere in
this project.

## Rationale
- Restores the cold-checkout guarantee.
- One commit can now change a DTO, its TypeScript type, and the UI together, which is what
  AGENTS §3.1 requires.
- Keeping history (rather than copying files) preserves `git log -- web/` and blame.

## Consequences
- Path-based history does not cross the subtree prefix. For web history from before the merge,
  look at the merge's second parent with the path minus its `web/` prefix, for example
  `git log 210f498^2 -- src/pages/SessionsPage.tsx`. Use `git log -- web/...` for history after
  the merge.
- The old standalone web remote is no longer pushed to. Leave it archived; do not delete it.
- Contributors with an existing checkout must remove the nested `web/.git` directory (or re-clone)
  after pulling the merge.
