// Research only: how well a pinned active ragdoll (kinematic hips, motors on spherical joints) follows a moving target pose.
// Each joint gets the target angle A*sin(2*pi*f*t) about its X axis. The script reports, for the elbow and the spine joint,
// the RMS error, the lag (best shift of the target against the result), and the head height against the rest height (sag).
const RAPIER = (await import(process.argv[2])).default;
await RAPIER.init();
const side = (sign, tag) => [
  [`${tag}UpperArm`, 'chest', [sign * 0.30, 1.38, 0], 0.11, 0.04, 'x', [sign * 0.17, 1.38, 0]],
  [`${tag}LowerArm`, `${tag}UpperArm`, [sign * 0.55, 1.38, 0], 0.10, 0.035, 'x', [sign * 0.43, 1.38, 0]],
  [`${tag}Hand`, `${tag}LowerArm`, [sign * 0.72, 1.38, 0], 0.03, 0.03, 'x', [sign * 0.67, 1.38, 0]],
  [`${tag}UpperLeg`, 'hips', [sign * 0.09, 0.68, 0], 0.17, 0.06, 'y', [sign * 0.09, 0.90, 0]],
  [`${tag}LowerLeg`, `${tag}UpperLeg`, [sign * 0.09, 0.28, 0], 0.15, 0.045, 'y', [sign * 0.09, 0.47, 0]],
  [`${tag}Foot`, `${tag}LowerLeg`, [sign * 0.09, 0.045, 0.05], 0.05, 0.04, 'z', [sign * 0.09, 0.09, 0]],
];
const SEGMENTS = [
  ['hips', null, [0, 0.95, 0], 0.05, 0.11, 'x', null],
  ['spine', 'hips', [0, 1.10, 0], 0.05, 0.10, 'x', [0, 1.02, 0]],
  ['chest', 'spine', [0, 1.28, 0], 0.07, 0.12, 'x', [0, 1.18, 0]],
  ['neck', 'chest', [0, 1.44, 0], 0.02, 0.04, 'y', [0, 1.40, 0]],
  ['head', 'neck', [0, 1.57, 0], 0.01, 0.10, 'y', [0, 1.48, 0]],
  ...side(-1, 'l'), ...side(1, 'r'),
];
const HALF = Math.SQRT1_2;
const AXIS_ROT = { y: { x: 0, y: 0, z: 0, w: 1 }, x: { x: 0, y: 0, z: HALF, w: HALF }, z: { x: HALF, y: 0, z: 0, w: HALF } };
const twistX = (p, c) => { // angle about X of conj(p) * c
  const x = p.w * c.x - p.x * c.w - p.y * c.z + p.z * c.y, w = p.w * c.w + p.x * c.x + p.y * c.y + p.z * c.z;
  return 2 * Math.atan2(x, w);
};
function run({ stiffness, damping, substeps, hz, gravityScale, feedForward }) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60 / substeps;
  const bodies = new Map(), joints = new Map();
  for (const [name, parent, center, half, radius, axis, joint] of SEGMENTS) {
    const desc = (parent ? RAPIER.RigidBodyDesc.dynamic().setGravityScale(gravityScale) : RAPIER.RigidBodyDesc.kinematicPositionBased()).setTranslation(...center);
    const body = world.createRigidBody(desc);
    world.createCollider(RAPIER.ColliderDesc.capsule(half, radius).setRotation(AXIS_ROT[axis]).setDensity(1000).setCollisionGroups((1 << 16) | 2), body);
    bodies.set(name, { body, center });
    if (!parent) continue;
    const up = bodies.get(parent);
    const made = world.createImpulseJoint(RAPIER.JointData.spherical(
      { x: joint[0] - up.center[0], y: joint[1] - up.center[1], z: joint[2] - up.center[2] },
      { x: joint[0] - center[0], y: joint[1] - center[1], z: joint[2] - center[2] }), up.body, body, true);
    joints.set(name, { made, parent: up.body, child: body });
  }
  const amplitude = 0.25, omega = 2 * Math.PI * hz, frames = 600, warm = 180;
  const targets = [], series = { lLowerArm: [], spine: [] };
  for (let frame = 0; frame < warm + frames; frame++) {
    for (let sub = 0; sub < substeps; sub++) {
      const t = (frame + (sub + 1) / substeps) / 60, target = amplitude * Math.sin(omega * t), velocity = feedForward ? amplitude * omega * Math.cos(omega * t) : 0;
      for (const { made } of joints.values()) {
        made.rawSet.jointConfigureMotor(made.handle, RAPIER.JointAxis.AngX, target, velocity, stiffness, damping);
        made.rawSet.jointConfigureMotorPosition(made.handle, RAPIER.JointAxis.AngY, 0, stiffness, damping);
        made.rawSet.jointConfigureMotorPosition(made.handle, RAPIER.JointAxis.AngZ, 0, stiffness, damping);
      }
      world.step();
    }
    if (frame < warm) continue;
    targets.push(amplitude * Math.sin(omega * (frame + 1) / 60));
    for (const name of Object.keys(series)) { const joint = joints.get(name); series[name].push(twistX(joint.parent.rotation(), joint.child.rotation())); }
  }
  const degrees = 180 / Math.PI, report = {};
  for (const [name, actual] of Object.entries(series)) {
    const rms = Math.sqrt(actual.reduce((sum, value, i) => sum + (value - targets[i]) ** 2, 0) / actual.length) * degrees;
    let best = 0, bestScore = -Infinity;
    for (let shift = 0; shift <= 30; shift++) { let score = 0; for (let i = shift; i < actual.length; i++) score += actual[i] * targets[i - shift]; score /= actual.length - shift; if (score > bestScore) { bestScore = score; best = shift; } }
    const swing = (Math.max(...actual) - Math.min(...actual)) / 2 * degrees;
    report[name] = `rms ${rms.toFixed(1)} deg, lag ${Math.round(best * 1000 / 60)} ms, swing ${swing.toFixed(1)} of ${(amplitude * degrees).toFixed(1)} deg`;
  }
  const head = bodies.get('head').body.translation().y;
  world.free();
  return { head: +head.toFixed(2), ...report };
}
for (const gravityScale of [1, 0]) for (const hz of [0.5, 2]) for (const [stiffness, damping, substeps] of [[400, 40, 1], [3600, 120, 1], [3600, 120, 4]]) for (const feedForward of [false, true]) {
  const result = run({ stiffness, damping, substeps, hz, gravityScale, feedForward });
  console.log(`gravity ${gravityScale} | ${hz} Hz | k ${String(stiffness).padStart(4)} sub ${substeps} ff ${feedForward ? 'y' : 'n'} | head ${result.head} m (rest 1.57) | elbow: ${result.lLowerArm} | spine: ${result.spine}`);
}
