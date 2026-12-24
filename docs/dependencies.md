# Workspace dependencies

Tool pins: Node 26.10.0, pnpm 12.8.1, Rust 1.93.1. Exact JavaScript pins are in package.json files. Exact Rust pins are in workspace.dependencies. Lockfiles record transitive dependencies.

The integrator approved TypeScript 6.0.3 on 2026-10-03. Published svelte-check 4.7.8 (checked on 2026-11-09) declares TypeScript ^5.0.0 || ^6.0.0. TypeScript 7.0.2 is outside that range. The npm registry lists 6.0.3 as the latest stable 6.x release. Strict engine and peer checks remain enabled.

Metadata sources: https://registry.npmjs.org/<package>/<version> and https://crates.io/api/v1/crates/<crate>/<version>. Checked on 2026-10-03.

| Helper | Exact pin | Required Rust |
| --- | --- | --- |
| tailwindcss / @tailwindcss/vite | 4.3.5 | — |
| pngjs / @types/pngjs | 7.0.0 / 6.0.5 | — |
| tauri | 2.12.1 | 1.90 |
| tauri-build | 2.7.1 | 1.90 |
| axum | 0.8.9 | 1.80 |
| tokio | 1.53.1 | 1.71 |
| serde | 1.0.229 | 1.56 |
| serde_json | 1.0.151 | 1.71 |
| uuid | 1.27.0 | 1.89 |
| rand | 0.10.3 | 1.85 |
| reqwest | 0.13.5 | 1.85 |
| tokio-tungstenite | 0.30.0 | 1.85 |
| png | 0.18.1 | 1.73 |
| sha2 | 0.11.0 | 1.85 |
| base64 | 0.23.1 | 1.71 |
| futures-util | 0.3.34 | 1.71 |
| tempfile | 3.27.0 | 1.63 |

The UI dependency is the npm package `@oshiconnect/ui`, pinned to the exact version 0.2.0 in `apps/desktop/package.json` ([ADR 0004](adr/0004-ui-kit-from-public-npm.md)). The npm organization is `oshiconnect`. The dependency is a pnpm alias, `"@oshi-connect/ui": "npm:@oshiconnect/ui@0.2.0"`, so the code imports `@oshi-connect/ui` and pnpm installs the package at `apps/desktop/node_modules/@oshi-connect/ui`. The package is public on registry.npmjs.org. Its source is the public `oshi-connect/oshi-connect-ui` repository. Version 0.2.0 is kit commit f185ba05f56c8c0e2678c53b42c91b58a835c033 (`main`, the merge of oshi-connect-ui #13). It has ColorPicker, Button tooltip placements `top`, `bottom`, `bottom-end`, and `right`, a quieter ToastRegion with no status dot, the faster motion defaults of oshi-connect-ui #11 (the `--ds-ease-out` curve, the Button press scale, the Modal fade and scale, and toast timers that stop while the tab is hidden or the pointer is on a toast), and the eraser fix of oshi-connect-ui #12. The lockfile records the integrity hash of the tarball, so `pnpm install --frozen-lockfile` installs only that tarball. pnpm 12 does not install a version that is younger than its minimum release age. `pnpm-workspace.yaml` excludes only `@oshiconnect/ui@0.2.0` from that check (owner decision, 2026-12-24), because we published it and compared it with the tested tarball. All other packages keep the check. To change the kit, publish a new version from the kit repository. Then change the pin, the lockfile, and the release age exclude in one change, or wait until the release age has passed. Do not commit a `file:` path or a link to a local kit checkout. The UI kit uses the GNU GPL version 3, the same license as OpenSekai (owner decision, 2026-11-11). The release build installs the compiled kit from npm and bundles it. The UI kit repository must contain the GPLv3 license file and the matching `license` field in its `package.json`.

Only esbuild is approved for dependency lifecycle builds. The UI package has a `prepare` script, but pnpm does not run `prepare` for a registry tarball. Generated output lives in apps/desktop/src-tauri/resources/output and is mapped to output in Tauri resources. Native code resolves this from the app resource directory.

Task 2 uses url 2.5.8 as a direct Rust contract dependency. This version was already present in Cargo.lock through native dependencies. Use its WHATWG parser for source URLs and normalized loopback descriptors.

Task 6 uses tauri-plugin-global-shortcut 2.4.0 for native global keystrokes. It is the newest stable 2.x release (crates.io, checked on 2026-10-07). It depends on tauri 2 and works with the pinned tauri 2.12.1. The 3.0.0-alpha releases are pre-release and are not used.

The Blueprint input devices slice (BP-06, 2026-10-18) uses gilrs 0.11.2 (Apache-2.0 or MIT, Rust 1.84) for gamepads and midir 0.11.1 (MIT; coremidi 0.9.2 on macOS, Rust 1.75) for MIDI input. Both are target dependencies for macOS and Windows only, so a Linux build needs no udev or ALSA headers. gilrs uses its default `wgi` feature (Windows.Gaming.Input). Both were the newest stable releases on crates.io on 2026-10-18.

The JavaScript upgrade of 2026-11-09 moves each direct dependency to its latest stable release, except TypeScript (see above). three and @types/three go from 0.180.0 to 0.187.0. @pixiv/three-vrm 3.5.5 is still the latest release, and its MToon node bundle imports `transformedNormalView`, which three r187 removed. `patches/@pixiv__three-vrm@3.5.5.patch` replaces it with `normalView` in `lib/nodes/index.module.js` and `lib/nodes/index.cjs`. In r178 to r186, `transformedNormalView` returned `normalView`, so the shader is the same. The patch is the change of the open upstream pull request pixiv/three-vrm#1890. Remove the patch when a three-vrm release includes that change. @mediapipe/tasks-vision goes from 1.0.1 to 1.2.2. Version 1.2.2 has no `nosimd` WASM files, so `apps/desktop/src/tracking/models.json` lists four WASM files.

The lilToon on WebGPU slice (2026-11-19) uses `@mochiya/three-liltoon` 0.1.9 from the Git fork `github:danirukun/three-liltoon` (branch `webgpu`), pinned to commit 716557bd077748417d7bf9f80d7b9c2a1a14fa23 in `packages/renderer/package.json`. The npm release has only WebGL 2 materials. The fork adds the `webgpu` entry point: a TSL node material (`LilToonNodeMaterial`), the VRM loader hook (`enableLilToonNodeVRM`), and the lighting hooks that `CharacterLilToonMaterial` uses. The fork commits its `dist` build, so the install runs no build script. Its peer dependencies are three `>=0.180.0 <0.190.0` and, optional, @pixiv/three-vrm `>=3.4.0 <4`; this repository resolves them to three 0.187.0 and @pixiv/three-vrm 3.5.5. The package uses the MIT license (copyright 2026 Mochiya). It ports the shading of lilToon (lilxyzw), which also uses the MIT license. Replace the Git pin with an npm release when upstream publishes the WebGPU material.

The physical props slice 2 (2026-12-23) uses `@dimforge/rapier3d-compat` 0.21.0 (Apache-2.0) in `packages/session` for the rigid body simulation of the session ([ADR 0003](adr/0003-rigid-body-physics-in-the-session.md)). The package has no dependencies and no install script. Its JavaScript file contains the WASM module as base64 text, so the app serves no separate WASM file. Only `packages/session/src/physics/rapier-engine.ts` imports the package, and the physics stage loads that file with a dynamic import. The desktop build puts it in its own chunk (`rapier-engine-*.js`, 4.3 MB), which the session worker loads only when a scene has a physical prop. The OBS output bundle does not contain it. The lockfile also has version 0.12.0: `@types/three` 0.187.0 depends on it for types only, and no code imports it.
