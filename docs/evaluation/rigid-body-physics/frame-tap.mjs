// Evidence tool: reads the frames of the running app as a renderer client and records the transform of some entities.
// The saved scene (`scene_inspect`) has the input transform of a Dynamic prop; only the frame has the simulated place.
// The tap acknowledges each frame as a renderer does. Run it only when no OBS source uses the same output.
// Usage, from the repository root, with the app running:
//   node --import tsx docs/evaluation/rigid-body-physics/frame-tap.mjs <renderer descriptor json> <seconds> <entity ids, comma> [out.jsonl] [poses|offsets]
// It prints one summary line for each entity, and each sample goes to the JSON Lines file. With `poses`, each sample also has the avatar poses of the frame.
// With `offsets`, each sample has only the `boneOffsets` of each pose (the hit reaction of slice 5 is there) and the rotations of the arm bones of the pose (from `bones`, or from `baseBones` for an idle animation).
import { readFileSync, writeFileSync } from 'node:fs';
import { connectClient } from '../../../packages/browser-client/src/index.ts';

const [descriptorPath, seconds = '5', ids = '', out, extra] = process.argv.slice(2);
if (!descriptorPath || !ids) { console.error('Usage: frame-tap.mjs <descriptor.json> <seconds> <ids> [out.jsonl]'); process.exit(2); }
const wanted = ids.split(',');
const round = value => Math.round(value * 1e4) / 1e4;
const fine = value => Math.round(value * 1e7) / 1e7;
const ARM_BONES = ['leftShoulder', 'leftUpperArm', 'leftLowerArm', 'rightShoulder', 'rightUpperArm', 'rightLowerArm'];
// `offsets` mode: the bone offsets of each pose, and the arm bones that show whether the pose moves.
const offsetsOf = poses => Object.fromEntries((poses ?? []).filter(pose => pose.boneOffsets).map(pose => [pose.avatarId, Object.fromEntries(Object.entries(pose.boneOffsets).map(([bone, value]) => [bone, value.map(fine)]))]));
const armsOf = poses => Object.fromEntries((poses ?? []).map(pose => [pose.avatarId, Object.fromEntries(ARM_BONES.flatMap(bone => { const value = pose.bones?.[bone] ?? pose.baseBones?.[bone]; return value ? [[bone, value.rotation.map(round)]] : []; }))]));
const descriptor = JSON.parse(readFileSync(descriptorPath, 'utf8'));
const client = await connectClient(descriptor);
const samples = [];
const stop = client.onFrame(frame => {
  // The host sends the next frame after an acknowledgement. The tap draws nothing, so its times are 0 and its backend value has no meaning.
  // While the tap runs, `app_status` shows these acknowledgements for the output: do not read renderer facts from it then.
  const cameraId = frame.scene.outputs.find(output => output.id === descriptor.outputId)?.cameraId;
  if (cameraId) client.sendApplied({ outputId: descriptor.outputId, sessionId: frame.sessionId, sequence: frame.sequence, tick: frame.tick, revision: frame.scene.revision, cameraId, backend: 'webgl2', cpuMs: 0, gpuMs: null, warnings: [] });
  const places = {};
  for (const entity of frame.scene.entities) if (wanted.includes(entity.id)) places[entity.id] = { p: entity.transform.position.map(round), q: entity.transform.rotation.map(round) };
  samples.push({ tick: frame.tick, revision: frame.scene.revision, at: Date.now(), places, ...(extra === 'poses' ? { poses: frame.avatarPoses ?? null } : {}), ...(extra === 'offsets' ? { offsets: offsetsOf(frame.avatarPoses), arms: armsOf(frame.avatarPoses) } : {}) });
});
await new Promise(resolve => setTimeout(resolve, Number(seconds) * 1000));
stop();
client.close();
if (out) writeFileSync(out, samples.map(sample => JSON.stringify(sample)).join('\n') + '\n');
const ticks = samples.map(sample => sample.tick);
console.log(JSON.stringify({ frames: samples.length, firstTick: ticks[0], lastTick: ticks.at(-1), ticksWithoutFrame: ticks.length ? ticks.at(-1) - ticks[0] + 1 - new Set(ticks).size : 0 }));
for (const id of wanted) {
  const series = samples.flatMap(sample => sample.places[id] ? [{ tick: sample.tick, ...sample.places[id] }] : []);
  if (series.length === 0) { console.log(JSON.stringify({ id, frames: 0 })); continue; }
  const heights = series.map(sample => sample.p[1]);
  // A peak is a height above both neighbours by more than 1 mm of total rise: one for each bounce.
  let peaks = 0, low = heights[0], rising = false;
  const peakHeights = [];
  for (let i = 1; i < heights.length; i++) {
    if (heights[i] > heights[i - 1] + 1e-4) { if (!rising) low = heights[i - 1]; rising = true; }
    else if (heights[i] < heights[i - 1] - 1e-4 && rising) { rising = false; if (heights[i - 1] - low > 0.001) { peaks += 1; peakHeights.push(round(heights[i - 1])); } }
  }
  const last = series.at(-1), before = series.at(-2) ?? last;
  console.log(JSON.stringify({ id, frames: series.length, first: series[0].p, last: last.p, lastRotation: last.q, minY: Math.min(...heights), maxY: Math.max(...heights), bounces: peaks, peakHeights: peakHeights.slice(0, 8), movedInLastFrame: round(Math.hypot(...last.p.map((value, axis) => value - before.p[axis]))) }));
}
process.exit(0);
