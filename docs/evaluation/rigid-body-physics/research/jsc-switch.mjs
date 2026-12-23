// Entry for the JavaScriptCore shell: the step time of switch.mjs. esbuild makes one file from it (see run.sh).
import './jsc-shims.js';
import RAPIER from './node_modules/@dimforge/rapier3d-compat/dist/rapier.mjs';
import { main } from './switch.mjs';
main(RAPIER, 'timing').catch(error => print('ERR ' + error + ' ' + (error && error.stack)));
