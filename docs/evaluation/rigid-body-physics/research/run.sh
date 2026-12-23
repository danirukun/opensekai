#!/bin/sh
# Reruns the rigid body research. Needs a node_modules with @dimforge/rapier3d-compat@0.21.0 next to these files
# (a symlink to a folder outside the repository is enough) and esbuild 0.28.2 on PATH.
# Usage: ./run.sh > results.txt
set -eu
cd "$(dirname "$0")"
RAPIER=./node_modules/@dimforge/rapier3d-compat/dist/rapier.mjs
JSC=/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc
echo "# $(sysctl -n machdep.cpu.brand_string), macOS $(sw_vers -productVersion), Node $(node --version), esbuild $(esbuild --version), $(date +%Y-%m-%d)"
echo "# load averages at start: $(sysctl -n vm.loadavg)"
echo "## bench.mjs, V8 (Node), 2 12 24 48 96 characters"
node bench.mjs "$RAPIER"
echo "## bench.mjs, JavaScriptCore (jsc shell), 2 24 96 characters"
esbuild jsc-main.mjs --bundle --format=esm --outfile=jsc-bundle.mjs --log-level=warning
"$JSC" -m jsc-bundle.mjs
echo "## fidelity.mjs, V8 (Node)"
node fidelity.mjs "$RAPIER"
echo "## reaction.mjs, V8 (Node)"
node reaction.mjs "$RAPIER"
echo "## switch.mjs, V8 (Node)"
echo "# load averages: $(sysctl -n vm.loadavg)"
node switch.mjs "$RAPIER"
echo "## switch.mjs step time, JavaScriptCore (jsc shell)"
echo "# load averages: $(sysctl -n vm.loadavg)"
esbuild jsc-switch.mjs --bundle --format=esm --outfile=jsc-bundle.mjs --log-level=warning
"$JSC" -m jsc-bundle.mjs
