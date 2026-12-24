// Entry for the JavaScriptCore shell: step cost for 2, 24, and 96 characters. esbuild makes one file from it (see run.sh).
import './jsc-shims.js';
import RAPIER from './node_modules/@dimforge/rapier3d-compat/dist/rapier.mjs';
import { main } from './bench.mjs';
main(RAPIER, [2, 24, 96]).catch(error => print('ERR ' + error + ' ' + (error && error.stack)));
