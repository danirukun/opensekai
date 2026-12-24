# 0004. UI kit from the public npm registry

Status: Proposed
Date: 2026-12-23
Owner: danirukun
Related: [oshi-connect-ui #13](https://github.com/oshi-connect/oshi-connect-ui/pull/13), [dependencies](../dependencies.md)

## Context

The editor uses the shared Svelte kit `@oshi-connect/ui`. Before this change, the kit was not on a package registry. Each worktree made a local dist snapshot in `.local/ui` with `scripts/bootstrap-ui.ts`, from a local checkout of `oshi-connect-ui`. `apps/desktop/package.json` referred to that snapshot with `file:../../.local/ui`. `scripts/ensure-ui.ts` compared the snapshot with a commit pin in `docs/dependencies.md` before each `pnpm build`.

This had these problems:

- A new worktree, a cloud agent, and the release workflow needed a checkout of the kit before `pnpm install`.
- The kit repository was private. The release workflow and cloud setup cloned it with the `OSHI_UI_TOKEN` secret. The workflow could not cache the clone, because this repository is public.
- The commit pin did not prove a clean source checkout. The snapshot hash only described the local files.

The kit repository is now public, and it uses the GNU GPL version 3, the same license as OpenSekai.

## Decision

- The kit publishes `@oshiconnect/ui` to the public npm registry (`registry.npmjs.org`) with public access. The npm organization is `oshiconnect`.
- OpenSekai depends on an exact version of the package (`0.2.0`), not on a range and not on a local path. The dependency is the pnpm alias `"@oshi-connect/ui": "npm:@oshiconnect/ui@0.2.0"`. The import path `@oshi-connect/ui` in the code and in the agent rules does not change.
- `pnpm-lock.yaml` records the integrity hash of the tarball. `pnpm install --frozen-lockfile` installs only that tarball.
- We remove the local snapshot path: `scripts/bootstrap-ui.ts`, `scripts/ensure-ui.ts`, their tests, the `ensure:ui` step of `pnpm build`, the UI kit step of `scripts/cloud-setup.sh`, and the clone step of the release workflow.
- A kit change gets to OpenSekai through a new kit version. One OpenSekai change then sets the new pin and the new lockfile.

## Options considered

- **Public npm registry (chosen).** Anyone can install the package without a token. The lockfile hash is the trust check. npm provenance can link a version to the workflow run that built it.
- **GitHub Packages.** The kit workflow was set up for it. Each install needs a token with `read:packages`, also for a public package. A cloud agent and each contributor would need that token. We did not choose it.
- **Git dependency on a commit.** pnpm can install from a Git commit. The kit then runs its `prepare` build at install time, and that needs the kit's build tools and a lifecycle script approval. We did not choose it.
- **Rename the imports to `@oshiconnect/ui`.** This changes 48 source files, the agent rules, and the constitution text that other products share. The alias gives the same package with no change to the imports. We did not choose it.
- **Keep the local snapshot.** It needs a kit checkout in each worktree and a token in automation. We did not choose it.

## Consequences

- A new worktree needs only `pnpm install`. Cloud setup and the release workflow do not need `OSHI_UI_TOKEN`. The secret can be removed from the repository after this change is on `main`.
- The trust boundary moves from a local checkout to the npm registry. The lockfile hash protects against a changed tarball. It does not protect against a bad version that we pin on purpose, so review the kit change before a pin change.
- A kit change that is on `main` of the kit is not in OpenSekai until it has a published version. Local work across both repositories can still use `pnpm link` for a short time. Do not commit a link or a `file:` path.
- The import check for agents uses `apps/desktop/node_modules/@oshi-connect/ui/dist/index.js`. pnpm does not hoist the package to the root `node_modules`.
- Tailwind scans the installed package (`@source "../node_modules/@oshi-connect/ui/dist"` in `apps/desktop/src/app.css`). Tailwind does not scan `node_modules` by default.
- pnpm 12 does not install a version that is younger than its minimum release age. `pnpm-workspace.yaml` excludes only `@oshiconnect/ui@0.2.0` from that check. A new kit version needs its own exclude line, or the pin change must wait until the release age has passed.
- The kit owns its publish route. Its Publish workflow needs an npm token or npm trusted publishing before the next version.

## Sources

- [pnpm `--frozen-lockfile`](https://pnpm.io/cli/install#--frozen-lockfile)
- [npm provenance](https://docs.npmjs.com/generating-provenance-statements)
- [Tailwind CSS `@source`](https://tailwindcss.com/docs/detecting-classes-in-source-files)
