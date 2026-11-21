# 0001: Monorepo with reusable packages

**Status:** accepted · 2026-11-17

**Context.** The skyline and the journal components are meant to be reused by
Faxtract, Kindling, PhoneGym and future projects. Keeping them inside the app would
mean copy-pasting later.

**Decision.** npm workspaces: `apps/web`, `packages/skyline`, `packages/ui`.
Packages ship TypeScript source; Next compiles them with `transpilePackages`.

**Consequences.** Zero build tooling for now. Publishing to other repos needs a
`tsup` build step later (TASKS M4).
