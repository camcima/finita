# Contributing to finita

Thanks for your interest in contributing! This document covers the basics.

## Prerequisites

- Node.js 22 or 24 for development, tests and builds; CI covers both
- Node.js 24 to cut a release
- pnpm (the version is pinned by `packageManager`; use [Corepack](https://nodejs.org/api/corepack.html) or `npm i -g pnpm`)
- On Windows, use [WSL](https://learn.microsoft.com/windows/wsl/): the release scripts spawn
  `pnpm` and `npm` without a shell, and the git hooks run multi-line `sh` commands

## Setup

```bash
git clone https://github.com/camcima/finita.git
cd finita
pnpm install
```

`pnpm install` also installs the git hooks (`prepare` runs `lefthook install`).

## Development workflow

```bash
pnpm test              # run the tests
pnpm run test:watch    # watch mode
pnpm run lint          # type check, then oxlint
pnpm run format        # format with oxfmt
pnpm run format:check  # check formatting without writing
pnpm run build         # build with tsup (ESM and CJS)
pnpm run verify:pack   # pack the tarballs and check them as a consumer would
```

CI and the release tooling rely on these scripts plus `test:coverage`, `release`, `release:tag`
and `prepare`; [RELEASING.md](./RELEASING.md#package-setup) lists all of them and the
devDependencies they need.

## Project Structure

```
src/
  index.ts                 # Barrel export
  MaybePromise.ts          # MaybePromise<T> = T | Promise<T> utility type
  Event.ts                 # Event implementation
  State.ts                 # State implementation
  Transition.ts            # Transition implementation
  StateCollection.ts       # Named collection of states
  Process.ts               # Process (workflow definition)
  Statemachine.ts          # Runtime state machine
  Dispatcher.ts            # Deferred event dispatcher
  interfaces/              # All TypeScript interfaces
  condition/               # Condition (guard) implementations
  observer/                # Observer implementations
  filter/                  # State and transition filters
  selector/                # Transition selection strategies
  mutex/                   # Locking implementations
  factory/                 # State machine factory pattern
  util/                    # SetupHelper, StateCollectionMerger
  graph/                   # Graph visualization builder
  error/                   # Custom error classes
tests/                     # Vitest test files
docs/                      # Component documentation
```

## Key Design Principles

- **Async-first**: All conditions, observers, and mutexes use `MaybePromise<T>` return types. Sync implementations work seamlessly -- `boolean` satisfies `MaybePromise<boolean>`.
- **Zero dependencies**: The library has no runtime dependencies. Keep it that way.
- **Port fidelity**: This library is a TypeScript port of [metabor/statemachine](https://github.com/Metabor/Statemachine). Maintain structural alignment with the original PHP library where reasonable.

## Git hooks

[Lefthook](https://github.com/evilmartians/lefthook) runs these checks:

- **pre-commit** (in parallel): `oxlint --deny-warnings` and `oxfmt --check` on staged files, plus
  `gitleaks git --pre-commit --staged --redact` when [gitleaks](https://github.com/gitleaks/gitleaks) is installed
- **commit-msg**: commitlint validates the message against Conventional Commits
- **pre-push**: gitleaks over the commits being pushed (`@{u}..HEAD`, or `origin/main..HEAD` for a new
  branch), when installed

Install gitleaks if you can; CI scanning does not replace catching a secret before it is pushed.

## Lint and format

[oxlint](https://oxc.rs/docs/guide/usage/linter) lints with the shared rule set in
`.oxlint/standard.json`, including type-aware rules, and
[oxfmt](https://oxc.rs/docs/guide/usage/formatter) formats in the shared style from
`.oxfmtrc.json`. Both files are copied from the camcima library standard, so change neither here.
Repo-specific lint settings go in `.oxlintrc.json`: turn a rule off only as narrowly as possible,
with the reason in a comment. Format ignores go in `.prettierignore`.

## TypeScript versions

Two TypeScript versions are installed. `tsc` is TypeScript 7 (the `@typescript/native` alias), so type
checks use it. The `typescript` package is an alias of Microsoft's `@typescript/typescript6`, because
tsup generates the `.d.ts` files through the compiler API, which TypeScript 7 does not ship. Go back to a
single `typescript` dependency once tsup supports TypeScript 7.

## Conventional Commits

Commit messages and **pull request titles** must follow
[Conventional Commits](https://www.conventionalcommits.org/). Pull requests are squash-merged and
the squash title is what feeds `CHANGELOG.md`, so the `pr-title` check enforces it.

```
<type>[optional scope]: <description>

[optional body]

[optional footer(s)]
```

Common types: `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `chore`, `build`, `ci`, `perf`.
`feat`, `fix`, `perf`, `revert`, `docs` and `refactor` appear in the changelog; the rest are hidden.
Type the title for what the change contains: a `fix:` that also adds public API undersells the release.

## Making changes

1. Create a feature branch from `main`.
2. Make your changes, with tests for any new or changed behavior.
3. Make sure `pnpm test`, `pnpm run lint` and `pnpm run format:check` pass.
4. Update the documentation if the public API changes.
5. Open a pull request. CI must pass (`ci-ok` is the required check, plus `pr-title`).

## Writing Tests

Tests use [Vitest](https://vitest.dev/) and live in the `tests/` directory. Each source module has a corresponding test file (e.g., `tests/core.test.ts`, `tests/condition.test.ts`).

When testing async behavior:

```typescript
// Async operations that should succeed
await sm.triggerEvent('approve');
expect(sm.getCurrentState().getName()).toBe('approved');

// Async operations that should throw
await expect(sm.triggerEvent('invalid')).rejects.toThrow(WrongEventForStateError);
```

## Code Style

- Code is formatted with [oxfmt](https://oxc.rs/docs/guide/usage/formatter) and linted with [oxlint](https://oxc.rs/docs/guide/usage/linter), including type-aware rules (see Lint and format)
- Use TypeScript strict mode
- Prefer `readonly` for constructor-assigned fields
- Use explicit return types on public methods
- Keep classes focused -- one responsibility per class
- Prefix intentionally unused parameters with `_` (e.g., `_subject`)
- No runtime dependencies

## Dependencies

- pnpm refuses packages published less than 7 days ago (`minimumReleaseAge`); Dependabot waits
  the same 7 days before opening a PR.
- Install scripts are denied by default. Allowing one means an `allowBuilds` entry in
  `pnpm-workspace.yaml` with a reason.
- Security advisories are scanned by OSV-Scanner and the scan blocks CI. Ignoring one needs a
  per-advisory `[[IgnoredVulns]]` entry in `osv-scanner.toml` with an `ignoreUntil` date at most
  90 days out and a reason.

## Releasing

Maintainers: see [RELEASING.md](./RELEASING.md). Releases are published by CI; nothing is
published from a laptop.

## License

By contributing, you agree that your contributions will be licensed under the project's license.
