// Research only: step cost of Rapier (WASM) for N humanoid characters in three models.
//   kinematic: 17 kinematic capsules for each character that follow a pose (collision proxies only)
//   pinned:    kinematic hips, 16 dynamic bodies on spherical joints with position motors (active ragdoll, hips pinned)
//   free:      17 dynamic bodies with the same motors and no pin (active ragdoll that must balance by itself)
// One dynamic ball for each character is thrown at its chest again and again.
// Usage: node bench.mjs <path to rapier.mjs>
const now = () => (globalThis.performance ? performance.now() : preciseTime() * 1000);
const log = globalThis.console ? console.log.bind(console) : print;

const side = (sign, tag) => [
  [`${tag}UpperArm`, 'chest', [sign * 0.30, 1.38, 0], 0.11, 0.04, 'x', [sign * 0.17, 1.38, 0]],
  [`${tag}LowerArm`, `${tag}UpperArm`, [sign * 0.55, 1.38, 0], 0.10, 0.035, 'x', [sign * 0.43, 1.38, 0]],
  [`${tag}Hand`, `${tag}LowerArm`, [sign * 0.72, 1.38, 0], 0.03, 0.03, 'x', [sign * 0.67, 1.38, 0]],
  [`${tag}UpperLeg`, 'hips', [sign * 0.09, 0.68, 0], 0.17, 0.06, 'y', [sign * 0.09, 0.90, 0]],
  [`${tag}LowerLeg`, `${tag}UpperLeg`, [sign * 0.09, 0.28, 0], 0.15, 0.045, 'y', [sign * 0.09, 0.47, 0]],
  [`${tag}Foot`, `${tag}LowerLeg`, [sign * 0.09, 0.045, 0.05], 0.05, 0.04, 'z', [sign * 0.09, 0.09, 0]],
];
// name, parent, center, capsule half height, radius, capsule axis, joint position (rest, character space)
const SEGMENTS = [
  ['hips', null, [0, 0.95, 0], 0.05, 0.11, 'x', null],
  ['spine', 'hips', [0, 1.10, 0], 0.05, 0.10, 'x', [0, 1.02, 0]],
  ['chest', 'spine', [0, 1.28, 0], 0.07, 0.12, 'x', [0, 1.18, 0]],
  ['neck', 'chest', [0, 1.44, 0], 0.02, 0.04, 'y', [0, 1.40, 0]],
  ['head', 'neck', [0, 1.57, 0], 0.01, 0.10, 'y', [0, 1.48, 0]],
  ...side(-1, 'l'), ...side(1, 'r'),
];

const LIMB = (0x0001 << 16) | 0x0006, GROUND = (0x0002 << 16) | 0xffff, BALL = (0x0004 << 16) | 0xffff;
const HALF = Math.SQRT1_2;
const AXIS_ROT = { y: { x: 0, y: 0, z: 0, w: 1 }, x: { x: 0, y: 0, z: HALF, w: HALF }, z: { x: HALF, y: 0, z: 0, w: HALF } };

function build(RAPIER, model, count, substeps, iterations) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60 / substeps;
  world.numSolverIterations = iterations;
  world.createCollider(RAPIER.ColliderDesc.cuboid(200, 0.5, 200).setTranslation(0, -0.5, 0).setCollisionGroups(GROUND));
  const columns = Math.ceil(Math.sqrt(count));
  const characters = [];
  for (let c = 0; c < count; c++) {
    const origin = [(c % columns) * 1.6, 0, Math.floor(c / columns) * 1.6];
    const bodies = new Map(), joints = [], list = [];
    for (const [name, parent, center, half, radius, axis, joint] of SEGMENTS) {
      const dynamic = model === 'free' || (model === 'pinned' && parent !== null);
      const desc = (dynamic ? RAPIER.RigidBodyDesc.dynamic() : RAPIER.RigidBodyDesc.kinematicPositionBased())
        .setTranslation(origin[0] + center[0], center[1], origin[2] + center[2]);
      if (dynamic) desc.setLinearDamping(0.05).setAngularDamping(0.05);
      const body = world.createRigidBody(desc);
      world.createCollider(RAPIER.ColliderDesc.capsule(half, radius).setRotation(AXIS_ROT[axis]).setDensity(1000).setCollisionGroups(LIMB), body);
      bodies.set(name, { body, center });
      list.push({ body, rest: [origin[0] + center[0], center[1], origin[2] + center[2]], dynamic });
      if (model !== 'kinematic' && parent) {
        const up = bodies.get(parent);
        const a1 = { x: joint[0] - up.center[0], y: joint[1] - up.center[1], z: joint[2] - up.center[2] };
        const a2 = { x: joint[0] - center[0], y: joint[1] - center[1], z: joint[2] - center[2] };
        const made = world.createImpulseJoint(RAPIER.JointData.spherical(a1, a2), up.body, body, true);
        made.setContactsEnabled(false);
        joints.push(made);
      }
    }
    const ball = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(origin[0], 1.3, origin[2] + 1.2).setCcdEnabled(true));
    world.createCollider(RAPIER.ColliderDesc.ball(0.1).setRestitution(0.6).setDensity(80).setCollisionGroups(BALL), ball);
    characters.push({ origin, list, joints, ball, head: bodies.get('head').body, phase: c * 0.37 });
  }
  return { world, characters };
}

function run(RAPIER, model, count, substeps, iterations, stiffness = 400, damping = 40, frames = 600, warm = 120) {
  const { world, characters } = build(RAPIER, model, count, substeps, iterations);
  const axes = [RAPIER.JointAxis.AngX, RAPIER.JointAxis.AngY, RAPIER.JointAxis.AngZ];
  const total = [], write = [], solve = [], read = [];
  let sink = 0;
  for (let frame = 0; frame < warm + frames; frame++) {
    const t = frame / 60;
    let tw = 0, ts = 0, tr = 0;
    for (let sub = 0; sub < substeps; sub++) {
      const a = now();
      for (const character of characters) {
        const sway = Math.sin(t * 1.3 + character.phase), half = sway * 0.1;
        const rotation = { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
        for (const item of character.list) {
          if (item.dynamic) continue;
          item.body.setNextKinematicTranslation({ x: item.rest[0] + sway * 0.04, y: item.rest[1], z: item.rest[2] });
          item.body.setNextKinematicRotation(rotation);
        }
        for (let j = 0; j < character.joints.length; j++) {
          const target = 0.25 * Math.sin(t * 2 + j + character.phase);
          // rapier3d-compat 0.21.0 gives a spherical joint back as a generic joint without the motor methods; the raw call is there.
          const joint = character.joints[j];
          joint.rawSet.jointConfigureMotorPosition(joint.handle, axes[0], target, stiffness, damping);
          joint.rawSet.jointConfigureMotorPosition(joint.handle, axes[1], 0, stiffness, damping);
          joint.rawSet.jointConfigureMotorPosition(joint.handle, axes[2], 0, stiffness, damping);
        }
        if (sub === 0 && (frame + Math.floor(character.phase * 40)) % 90 === 0) {
          character.ball.setTranslation({ x: character.origin[0], y: 1.3, z: character.origin[2] + 1.5 }, true);
          character.ball.setLinvel({ x: 0, y: 1.5, z: -6 }, true);
        }
      }
      const b = now();
      world.step();
      const c = now();
      tw += b - a; ts += c - b;
    }
    const d = now();
    for (const character of characters) {
      // The session must read each simulated body back to make a pose; a kinematic proxy needs only the props.
      if (model !== 'kinematic') for (const item of character.list) { const p = item.body.translation(), q = item.body.rotation(); sink += p.y + q.w; }
      const p = character.ball.translation(); sink += p.y;
    }
    tr = now() - d;
    if (frame >= warm) { write.push(tw); solve.push(ts); read.push(tr); total.push(tw + ts + tr); }
  }
  const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
  const p95 = values => [...values].sort((x, y) => x - y)[Math.floor(values.length * 0.95)];
  const heads = characters.map(character => character.head.translation().y);
  const result = {
    model, characters: count, bodies: world.bodies.len(), joints: world.impulseJoints.len(), substeps, iterations, stiffness,
    meanMs: +mean(total).toFixed(3), p95Ms: +p95(total).toFixed(3), maxMs: +Math.max(...total).toFixed(3),
    writeMs: +mean(write).toFixed(3), solveMs: +mean(solve).toFixed(3), readMs: +mean(read).toFixed(3),
    headMinM: +Math.min(...heads).toFixed(2), headMaxM: +Math.max(...heads).toFixed(2), finite: Number.isFinite(sink),
  };
  world.free();
  return result;
}

export async function main(RAPIER, counts = [2, 12, 24, 48, 96]) {
  await RAPIER.init();
  log(`rapier ${RAPIER.version()}`);
  const rows = [];
  for (const [substeps, iterations, stiffness, damping] of [[1, 4, 400, 40], [2, 4, 400, 40], [1, 4, 3600, 120], [4, 4, 3600, 120]])
    for (const model of ['kinematic', 'pinned', 'free']) {
      if (model === 'kinematic' && stiffness !== 400) continue;
      for (const count of counts) {
        const row = run(RAPIER, model, count, substeps, iterations, stiffness, damping);
        rows.push(row);
        log(JSON.stringify(row));
      }
    }
  return rows;
}

if (globalThis.process?.argv?.[2]) main((await import(process.argv[2])).default);
