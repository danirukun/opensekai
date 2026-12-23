// Research only: the start of a hit reaction at the contact (slice 5, operation 1). All bodies of the humanoid are
// kinematic and follow a tracked pose. A ball hits the head. After the step with the contact, the upper-body bodies become
// dynamic on spherical joints with gravity scale 0, get their tracked velocity, and get the impulse of the hit at the
// contact point. The pose spring of reaction.mjs then pulls them back. The script also measures a ball at rest on a hand,
// a hand that strikes a ball, a run of many launches, and the step time with 2 characters that react.
// Usage: node switch.mjs <path to rapier.mjs>
const now = () => (globalThis.performance ? performance.now() : preciseTime() * 1000);
const log = globalThis.console ? console.log.bind(console) : print;
const DT = 1 / 60, DEG = 180 / Math.PI, G = 9.81, BALL_RADIUS = 0.1, BALL_VOLUME = 4 / 3 * Math.PI * BALL_RADIUS ** 3;
// Start values of the slice 5 contract.
const WN = 20, IMPULSE_MIN = 0.5, SPEED_MIN = 1, IMPULSE_MAX = 40, END_ANGLE = 1, END_CM = 1, END_TICKS = 10, MAX_TICKS = 180, FADE_TICKS = 12;
const ID = { x: 0, y: 0, z: 0, w: 1 };
const mul = (a, b) => ({ x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w, w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z });
const conj = q => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });
const rot = (q, v) => { const p = mul(mul(q, { x: v[0], y: v[1], z: v[2], w: 0 }), conj(q)); return [p.x, p.y, p.z]; };
const rotvec = q => { const s = q.w < 0 ? -1 : 1, n = Math.hypot(q.x, q.y, q.z); if (n < 1e-9) return [0, 0, 0]; const angle = 2 * Math.atan2(n, q.w * s); return [q.x * s / n * angle, q.y * s / n * angle, q.z * s / n * angle]; };
const fromRotvec = v => { const angle = Math.hypot(...v); if (angle < 1e-12) return ID; const s = Math.sin(angle / 2) / angle; return { x: v[0] * s, y: v[1] * s, z: v[2] * s, w: Math.cos(angle / 2) }; };
const angleOf = q => Math.hypot(...rotvec(q)) * DEG;
const rx = a => ({ x: Math.sin(a / 2), y: 0, z: 0, w: Math.cos(a / 2) });
const vec = v => [v.x, v.y, v.z], obj = v => ({ x: v[0], y: v[1], z: v[2] });
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k], len = a => Math.hypot(...a);
const fix = (value, digits = 2) => +value.toFixed(digits);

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
const PARENT = Object.fromEntries(SEGMENTS.map(segment => [segment[0], segment[1]]));
const UPPER = SEGMENTS.map(segment => segment[0]).filter(name => name !== 'hips' && !/Leg|Foot/.test(name));
const MAX_ANGLE = name => (name === 'spine' || name === 'chest' || name === 'neck' ? 30 : 45);
const HALF = Math.SQRT1_2, AXIS_ROT = { y: ID, x: { x: 0, y: 0, z: HALF, w: HALF }, z: { x: HALF, y: 0, z: 0, w: HALF } };
// Collision groups: a character body collides with a ball only.
const LIMB = (1 << 16) | 4, BALL = (4 << 16) | 3, FLOOR = (2 << 16) | 4;

// The tracked pose, as in reaction.mjs: each upper-body joint turns about its X axis by amplitude * sin(2 pi hz t). The legs do not move.
function fk(t, hz, origin = [0, 0, 0], amplitude = 0.25) {
  const angle = amplitude * Math.sin(2 * Math.PI * hz * t), out = new Map();
  for (const [name, parent, center, , , , joint] of SEGMENTS) {
    if (!parent) { out.set(name, { q: ID, p: add(center, origin), center }); continue; }
    const up = out.get(parent), q = mul(up.q, rx(/Leg|Foot/.test(name) ? 0 : angle));
    const a = rot(up.q, sub(joint, up.center)), b = rot(q, sub(center, joint));
    out.set(name, { q, p: add(add(up.p, a), b), center });
  }
  return out;
}

function makeCharacter(RAPIER, world, origin) {
  const bodies = new Map();
  for (const [name, parent, center, half, radius, axis, joint] of SEGMENTS) {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(...add(center, origin)));
    const collider = world.createCollider(RAPIER.ColliderDesc.capsule(half, radius).setRotation(AXIS_ROT[axis]).setDensity(1000).setCollisionGroups(LIMB), body);
    bodies.set(name, { body, collider, center, parent, joint });
  }
  return { origin, bodies, state: 'calm', weight: 0, joints: [], hitTick: -1, startTick: -1, calmTicks: 0, previous: null, events: [] };
}
function makeBall(RAPIER, world, mass, gravityScale = 0) {
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, -50, 0).setGravityScale(gravityScale).setCcdEnabled(true).setCanSleep(false));
  // The contract uses the larger bounce of the two bodies; the limbs have restitution 0, so the rule is Max.
  const collider = world.createCollider(RAPIER.ColliderDesc.ball(BALL_RADIUS).setRestitution(0.3).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max)
    .setDensity(mass / BALL_VOLUME).setCollisionGroups(BALL).setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(0), body);
  return { body, collider, mass: body.mass() };
}

// Contacts of the last step between the ball and the bodies of one character. The normal of each entry points from the body to the ball.
function readContacts(world, ball, character) {
  const found = [], center = vec(ball.body.translation());
  for (const [name, entry] of character.bodies) {
    world.contactPair(ball.collider, entry.collider, (manifold, flipped) => {
      const count = manifold.numContacts();
      if (count === 0) return;
      let impulse = 0, dist = Infinity;
      for (let i = 0; i < count; i++) { impulse += manifold.contactImpulse(i); dist = Math.min(dist, manifold.contactDist(i)); }
      const raw = vec(manifold.normal()), solver = manifold.numSolverContacts();
      const point = solver > 0 ? vec(manifold.solverContactPoint(0)) : null;
      const toBall = sub(center, point ?? vec(entry.body.translation()));
      const sign = dot(raw, toBall) >= 0 ? 1 : -1;
      found.push({ name, impulse, dist, count, solver, flipped, rawSign: sign, normal: scale(raw, sign), point: point ?? sub(center, scale(raw, sign * BALL_RADIUS)) });
    });
  }
  return found;
}

function startReaction(RAPIER, world, character, tracked, tick) {
  for (const name of UPPER) {
    const entry = character.bodies.get(name), up = character.bodies.get(entry.parent);
    entry.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    entry.body.setGravityScale(0, true);
    entry.body.setLinvel(obj(tracked.get(name).v), true);
    entry.body.setAngvel(obj(tracked.get(name).w), true);
    const joint = world.createImpulseJoint(RAPIER.JointData.spherical(obj(sub(entry.joint, up.center)), obj(sub(entry.joint, entry.center))), up.body, entry.body, true);
    joint.setContactsEnabled(false);
    character.joints.push(joint);
  }
  character.state = 'reacting'; character.weight = 1; character.startTick = tick; character.calmTicks = 0; character.previous = null;
}
function endReaction(RAPIER, world, character, pose) {
  for (const joint of character.joints) world.removeImpulseJoint(joint, true);
  character.joints = [];
  for (const name of UPPER) {
    const body = character.bodies.get(name).body;
    body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    // No sweep: the body goes to its target with no velocity.
    body.setTranslation(obj(pose.get(name).p), true);
    body.setRotation(pose.get(name).q, true);
  }
  character.state = 'calm'; character.weight = 0; character.previous = null;
}
// The offsets of the design: D_b = S_b conj(T_b), O_b = conj(T_p) conj(D_a) D_b T_p. In this humanoid each parent has a body, so a = p.
function offsets(character, pose) {
  const D = new Map([['hips', ID]]), out = new Map();
  for (const name of UPPER) D.set(name, mul(character.bodies.get(name).body.rotation(), conj(pose.get(name).q)));
  for (const name of UPPER) {
    const parent = PARENT[name], Tp = pose.get(parent).q;
    const O = mul(mul(mul(conj(Tp), conj(D.get(parent))), D.get(name)), Tp);
    const v = rotvec(O), angle = len(v) * DEG, limit = MAX_ANGLE(name);
    const shown = angle < 1e-9 ? ID : fromRotvec(scale(v, Math.min(angle, limit) / angle * character.weight));
    out.set(name, { raw: angle, shown });
  }
  return out;
}

// One run: 1 or 2 characters, one ball for each. Returns the measurements of character 0.
//   target: the body that the ball is thrown at. gain, cap (N s), speedCap (m/s, a cap on the velocity change of the hit body),
//   spread (ticks over which the impulse is applied), maxTicks (the time limit after the last hit), impulseOn (false: the switch alone).
//   order: 'impulse-first' is the order of the contract (the impulse goes in after the step with the contact, and the pose spring acts on it
//   before the next step). 'spring-first' applies each part of the impulse after the pose spring of the next tick, immediately before the step.
function simulate(RAPIER, { hz = 0, mass = 1, speed = 6, gain = 1, source = 'manifold', characters = 1, launchTick = 240, relaunchEvery = 0, frames = 520, timing = false, facts = false,
  impulseOn = true, target = 'head', cap = IMPULSE_MAX, speedCap = null, spread = 1, maxTicks = MAX_TICKS, record = false, removeBall = false, endRule = true, ballFirst = false, originX = 0, order = 'impulse-first' }) {
  const world = new RAPIER.World({ x: 0, y: -G, z: 0 });
  world.timestep = DT;
  const events = new RAPIER.EventQueue(true);
  const people = [], balls = [];
  // ballFirst makes the ball collider before the character colliders, to see which collider a manifold puts first.
  if (ballFirst) balls.push(makeBall(RAPIER, world, mass));
  for (let c = 0; c < characters; c++) { people.push(makeCharacter(RAPIER, world, [originX + c * 1.6, 0, 0])); if (!ballFirst || c > 0) balls.push(makeBall(RAPIER, world, mass)); }
  const result = { ballMass: fix(balls[0].mass, 3), first: null, contactSteps: 0, passSteps: 0, peakDeg: 0, peakCm: 0, endKind: null, endMs: null, endOffsets: null, startJump: 0, startBone: '', startTravelCm: 0, fadeJump: 0, maxJump: 0,
    peakShown: 0, peakBone: '', reactions: 0, endedByRule: 0, endedByLimit: 0, finite: true, reactMs: [], calmMs: [], bodies: [], launches: 0, hitsByLaunch: [], tailDeg: 0, busyTicks: 0, lateShown: [], rows: [] };
  const flight = (1 - 2 * BALL_RADIUS) / speed;
  let hitsThisLaunch = 0, previousTravel = null;
  for (let frame = 0; frame < frames; frame++) {
    const started = timing ? now() : 0;
    const t = frame * DT;
    if (frame === launchTick || (relaunchEvery && frame > launchTick && (frame - launchTick) % relaunchEvery === 0)) {
      if (result.launches > 0) result.hitsByLaunch.push(hitsThisLaunch);
      hitsThisLaunch = 0; result.launches++;
      for (let c = 0; c < characters; c++) {
        // Aim at the place of the target body when the ball arrives.
        const aim = fk(t + flight, hz, people[c].origin).get(target).p;
        balls[c].body.setTranslation(obj(add(aim, [0, 0, 1])), true);
        balls[c].body.setLinvel({ x: 0, y: 0, z: -speed }, true);
        balls[c].body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      }
    }
    const before = balls.map(ball => vec(ball.body.linvel()));
    const poses = people.map(person => ({ at: fk(t, hz, person.origin), next: fk(t + DT, hz, person.origin) }));
    people.forEach((person, c) => {
      const { at, next } = poses[c];
      // The parts of an impulse that are not applied yet. The point moves with the body.
      const applyParts = late => {
        person.pending = (person.pending ?? []).filter(part => {
          if (part.late !== late) return true;
          const body = person.bodies.get(part.name).body;
          body.applyImpulseAtPoint(obj(part.impulse), obj(add(vec(body.translation()), rot(body.rotation(), part.local))), true);
          return --part.ticks > 0;
        });
      };
      applyParts(false);
      for (const [name, entry] of person.bodies) {
        if (person.state === 'calm' || !UPPER.includes(name)) {
          entry.body.setNextKinematicTranslation(obj(next.get(name).p));
          entry.body.setNextKinematicRotation(next.get(name).q);
          continue;
        }
        // The pose spring of reaction.mjs, with feed-forward. It acts on the velocity, so it does not depend on the mass.
        const q = entry.body.rotation(), w = vec(entry.body.angvel()), x = vec(entry.body.translation()), v = vec(entry.body.linvel());
        const error = rotvec(mul(next.get(name).q, conj(q))), wTrack = scale(rotvec(mul(next.get(name).q, conj(at.get(name).q))), 1 / DT);
        entry.body.setAngvel(obj([0, 1, 2].map(i => w[i] + (WN * WN * error[i] + 2 * WN * (wTrack[i] - w[i])) * DT)), true);
        const goal = next.get(name).p, vTrack = scale(sub(goal, at.get(name).p), 1 / DT);
        entry.body.setLinvel(obj([0, 1, 2].map(i => v[i] + (WN * WN * (goal[i] - x[i]) + 2 * WN * (vTrack[i] - v[i])) * DT)), true);
      }
      applyParts(true);
    });
    world.step(events);
    let force = null;
    events.drainContactForceEvents(event => { force ??= { totalForceMagnitude: event.totalForceMagnitude(), maxForceDirection: vec(event.maxForceDirection()) }; });
    people.forEach((person, c) => {
      const { at, next } = poses[c], ball = balls[c];
      const after = vec(ball.body.linvel()), momentum = ball.mass * len(sub(after, before[c]));
      const contacts = readContacts(world, ball, person).filter(contact => contact.impulse > 1e-9 || contact.dist < 0.002);
      if (contacts.length && c === 0) {
        result.contactSteps++;
        if (!result.first) {
          result.first = { tick: frame - launchTick, bodies: contacts.map(contact => contact.name).join('+'), manifold: fix(contacts.reduce((sum, contact) => sum + contact.impulse, 0), 3), momentum: fix(momentum, 3),
            expected: fix(ball.mass * 1.3 * speed, 3), solver: contacts[0].solver, count: contacts[0].count, dist: fix(contacts[0].dist, 4), flipped: contacts[0].flipped,
            closing: fix(-dot(before[c], contacts[0].normal), 2), ballAfter: fix(len(after), 2), forceEvent: force && { impulse: fix(force.totalForceMagnitude * DT, 3), maxForceDirection: force.maxForceDirection.map(value => fix(value, 2)) } };
          if (facts) {
            const head = person.bodies.get('head');
            world.contactPair(ball.collider, head.collider, (manifold, flipped) => { result.first.ballThenHead = { flipped, normal: vec(manifold.normal()).map(value => fix(value, 2)), solverContactPoint: manifold.numSolverContacts() ? vec(manifold.solverContactPoint(0)).map(value => fix(value, 3)) : null }; });
            world.contactPair(head.collider, ball.collider, (manifold, flipped) => { result.first.headThenBall = { flipped, normal: vec(manifold.normal()).map(value => fix(value, 2)) }; });
            result.first.headCenter = vec(head.body.translation()).map(value => fix(value, 3));
            result.first.ballCenter = vec(ball.body.translation()).map(value => fix(value, 3));
          }
        }
      }
      // The trigger rule of R6, on the reacting bodies only.
      const hit = contacts.filter(contact => UPPER.includes(contact.name)).sort((a, b) => b.impulse - a.impulse || a.dist - b.dist)[0];
      if (hit) {
        const impulse = source === 'manifold' ? contacts.reduce((sum, contact) => sum + contact.impulse, 0) : momentum;
        const closing = -dot(before[c], hit.normal);
        if (impulse >= IMPULSE_MIN && closing >= SPEED_MIN) {
          if (c === 0) { result.passSteps++; hitsThisLaunch++; }
          if (person.state === 'calm') {
            const tracked = new Map(UPPER.map(name => [name, { v: scale(sub(next.get(name).p, at.get(name).p), 1 / DT), w: scale(rotvec(mul(next.get(name).q, conj(at.get(name).q))), 1 / DT) }]));
            startReaction(RAPIER, world, person, tracked, frame);
            previousTravel = null;
            if (c === 0) {
              result.reactions++;
              if (facts) result.bodies = ['head', 'chest', 'lHand'].map(name => { const entry = person.bodies.get(name); return `${name} ${fix(entry.body.mass(), 2)} kg groups 0x${entry.collider.collisionGroups().toString(16)} dynamic ${entry.body.isDynamic()}`; });
            }
          }
          person.state = 'reacting'; person.hitTick = frame; person.calmTicks = 0;
          const body = person.bodies.get(hit.name).body;
          const size = Math.min(impulse * gain, cap, speedCap === null ? Infinity : speedCap * body.mass());
          if (impulseOn) {
            const part = scale(hit.normal, -size / spread), local = rot(conj(body.rotation()), sub(hit.point, vec(body.translation())));
            if (order === 'spring-first') person.pending.push({ name: hit.name, impulse: part, local, ticks: spread, late: true });
            else {
              body.applyImpulseAtPoint(obj(part), obj(hit.point), true);
              if (spread > 1) person.pending.push({ name: hit.name, impulse: part, local, ticks: spread - 1, late: false });
            }
          }
          if (removeBall) { ball.body.setTranslation({ x: 0, y: -50, z: 0 }, true); ball.body.setLinvel({ x: 0, y: 0, z: 0 }, true); }
        }
      }
      if (person.state === 'calm') return;
      // Errors of the bodies against the pose that they follow (the pose after this step).
      let worstDeg = 0, worstCm = 0;
      for (const name of UPPER) {
        const body = person.bodies.get(name).body;
        worstDeg = Math.max(worstDeg, angleOf(mul(next.get(name).q, conj(body.rotation()))));
        worstCm = Math.max(worstCm, len(sub(vec(body.translation()), next.get(name).p)) * 100);
      }
      const struck = person.bodies.get(target).body, travel = sub(vec(struck.translation()), next.get(target).p);
      const head = person.bodies.get('head').body, headDeg = angleOf(mul(next.get('head').q, conj(head.rotation()))), headCm = len(sub(vec(head.translation()), next.get('head').p)) * 100;
      if (!Number.isFinite(worstDeg + worstCm)) result.finite = false;
      const out = offsets(person, next);
      let jump = 0, jumpBone = '', shown = 0, shownBone = '';
      for (const name of UPPER) {
        const change = angleOf(person.previous ? mul(out.get(name).shown, conj(person.previous.get(name).shown)) : out.get(name).shown), size = angleOf(out.get(name).shown);
        if (change > jump) { jump = change; jumpBone = name; }
        if (size > shown) { shown = size; shownBone = name; }
      }
      person.previous = out;
      if (c === 0) {
        result.busyTicks++;
        if (record) result.rows.push(UPPER.map(name => person.bodies.get(name).body.rotation()));
        result.peakDeg = Math.max(result.peakDeg, headDeg); result.peakCm = Math.max(result.peakCm, headCm);
        result.maxJump = Math.max(result.maxJump, jump);
        if (shown > result.peakShown) { result.peakShown = shown; result.peakBone = shownBone; }
        if (frame - person.startTick < 12 && result.reactions === 1) {
          if (jump > result.startJump) { result.startJump = jump; result.startBone = jumpBone; }
          result.startTravelCm = Math.max(result.startTravelCm, len(sub(travel, previousTravel ?? [0, 0, 0])) * 100);
        }
        previousTravel = travel;
        if (person.state === 'fading') result.fadeJump = Math.max(result.fadeJump, jump);
        if (person.state === 'reacting' && frame - person.hitTick >= 30) { result.tailDeg = Math.max(result.tailDeg, worstDeg); result.lateShown.push(shown); }
      }
      if (person.state === 'reacting') {
        person.calmTicks = worstDeg <= END_ANGLE && worstCm <= END_CM ? person.calmTicks + 1 : 0;
        const byRule = endRule && person.calmTicks >= END_TICKS, byLimit = frame - person.hitTick >= maxTicks;
        if (byRule || byLimit) {
          person.state = 'fading';
          if (c === 0) {
            if (byRule) result.endedByRule++; else result.endedByLimit++;
            if (result.endKind === null) {
              result.endKind = byRule ? 'rule' : 'limit'; result.endMs = Math.round((frame - person.hitTick) * DT * 1000);
              result.endOffsets = { shown: fix(shown, 1), worstBodyDeg: fix(worstDeg, 1), worstBodyCm: fix(worstCm, 1) };
            }
          }
        }
      } else if (person.state === 'fading') {
        person.weight = Math.max(0, person.weight - 1 / FADE_TICKS);
        if (person.weight === 0) endReaction(RAPIER, world, person, next);
      }
    });
    if (timing) {
      const elapsed = now() - started;
      if (people.every(person => person.state !== 'calm')) result.reactMs.push(elapsed);
      else if (people.every(person => person.state === 'calm') && frame > 60) result.calmMs.push(elapsed);
    }
  }
  result.hitsByLaunch.push(hitsThisLaunch);
  for (const person of people) for (const entry of person.bodies.values()) { const p = entry.body.translation(), q = entry.body.rotation(); if (!Number.isFinite(p.x + p.y + p.z + q.x + q.y + q.z + q.w)) result.finite = false; }
  world.free();
  return result;
}

// The response of the hit alone: the same run with and without the impulse (the ball leaves after the contact, and the time limit is
// long), and the largest difference of a body rotation between the two runs. The follow error of the spring is in both runs.
function hitResponse(RAPIER, options) {
  const shared = { ...options, record: true, removeBall: true, endRule: false, maxTicks: 100000, frames: 500 };
  const withHit = simulate(RAPIER, shared).rows, without = simulate(RAPIER, { ...shared, impulseOn: false }).rows;
  let settle = null, quiet = 0, peak = 0;
  for (let i = 0; i < Math.min(withHit.length, without.length); i++) {
    const worst = Math.max(...withHit[i].map((q, index) => angleOf(mul(q, conj(without[i][index])))));
    peak = Math.max(peak, worst);
    quiet = worst <= END_ANGLE ? quiet + 1 : 0;
    if (worst > END_ANGLE) settle = null;
    else if (quiet >= END_TICKS && settle === null) settle = Math.round((i + 1 - END_TICKS) * DT * 1000);
  }
  return { peak: fix(peak, 1), settle };
}

// A ball at rest on a hand that does not move. The ball can move only up and down, so that it does not roll off the capsule.
function resting(RAPIER, mass) {
  const world = new RAPIER.World({ x: 0, y: -G, z: 0 });
  world.timestep = DT;
  const person = makeCharacter(RAPIER, world, [0, 0, 0]), ball = makeBall(RAPIER, world, mass, 1), hand = person.bodies.get('rHand');
  ball.body.setEnabledTranslations(false, true, false, true);
  ball.body.setTranslation({ x: hand.center[0], y: hand.center[1] + 0.03 + BALL_RADIUS + 0.001, z: hand.center[2] }, true);
  const pose = fk(0, 0);
  let maxManifold = 0, lastManifold = 0, maxClosing = 0, pass = 0, contactSteps = 0, maxEstimate = 0, maxRaw = 0;
  for (let frame = 0; frame < 600; frame++) {
    for (const [name, entry] of person.bodies) { entry.body.setNextKinematicTranslation(obj(pose.get(name).p)); entry.body.setNextKinematicRotation(pose.get(name).q); }
    const before = vec(ball.body.linvel());
    world.step();
    const after = vec(ball.body.linvel());
    const contact = readContacts(world, ball, person).filter(item => item.impulse > 1e-9 || item.dist < 0.002)[0];
    if (!contact) continue;
    contactSteps++;
    // The momentum estimate removes the gravity of the step: m |dv - g dt|.
    const estimate = mass * len(sub(sub(after, before), [0, -G * DT, 0])), raw = mass * len(sub(after, before)), closing = -dot(before, contact.normal);
    maxManifold = Math.max(maxManifold, contact.impulse); lastManifold = contact.impulse; maxClosing = Math.max(maxClosing, closing); maxEstimate = Math.max(maxEstimate, estimate); maxRaw = Math.max(maxRaw, raw);
    if (contact.impulse >= IMPULSE_MIN && closing >= SPEED_MIN) pass++;
  }
  const y = ball.body.translation().y;
  world.free();
  return { mass, contactSteps, mgdt: fix(mass * G * DT, 3), manifoldLast: fix(lastManifold, 3), manifoldMax: fix(maxManifold, 3), momentumNoGravityMax: fix(maxEstimate, 3), momentumRawMax: fix(maxRaw, 3), closingMax: fix(maxClosing, 3), passSteps: pass, ballSinksCm: fix((hand.center[1] + 0.03 + BALL_RADIUS - y) * 100, 2) };
}

// A kinematic hand moves at 2 m/s into a ball at rest. The ball has gravity scale 0, so nothing holds it.
function strike(RAPIER, mass) {
  const world = new RAPIER.World({ x: 0, y: -G, z: 0 });
  world.timestep = DT;
  const person = makeCharacter(RAPIER, world, [0, 0, 0]), ball = makeBall(RAPIER, world, mass, 0), hand = person.bodies.get('rHand');
  ball.body.setTranslation({ x: hand.center[0], y: hand.center[1], z: hand.center[2] + 0.5 }, true);
  const pose = fk(0, 0);
  const out = { mass, contactSteps: 0, manifoldMax: 0, momentumMax: 0, ballClosingMax: 0, relativeClosingMax: 0, passSteps: 0, passWithRelativeSpeed: 0, ballSpeedAfter: 0 };
  for (let frame = 0; frame < 60; frame++) {
    for (const [name, entry] of person.bodies) {
      const p = name === 'rHand' ? add(pose.get(name).p, [0, 0, 2 * DT * (frame + 1)]) : pose.get(name).p;
      entry.body.setNextKinematicTranslation(obj(p)); entry.body.setNextKinematicRotation(pose.get(name).q);
    }
    const before = vec(ball.body.linvel());
    world.step();
    const after = vec(ball.body.linvel());
    const contact = readContacts(world, ball, person).filter(item => item.impulse > 1e-9 || item.dist < 0.002)[0];
    out.ballSpeedAfter = fix(len(after), 2);
    if (!contact) continue;
    out.contactSteps++;
    const momentum = mass * len(sub(after, before)), ballClosing = -dot(before, contact.normal), relative = -dot(sub(before, [0, 0, 2]), contact.normal);
    out.manifoldMax = Math.max(out.manifoldMax, fix(contact.impulse, 3)); out.momentumMax = Math.max(out.momentumMax, fix(momentum, 3));
    out.ballClosingMax = Math.max(out.ballClosingMax, fix(ballClosing, 2)); out.relativeClosingMax = Math.max(out.relativeClosingMax, fix(relative, 2));
    if (contact.impulse >= IMPULSE_MIN && ballClosing >= SPEED_MIN) out.passSteps++;
    if (contact.impulse >= IMPULSE_MIN && relative >= SPEED_MIN) out.passWithRelativeSpeed++;
  }
  world.free();
  return out;
}

const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
const p95 = values => [...values].sort((a, b) => a - b)[Math.floor(values.length * 0.95)];
function timingRows(RAPIER) {
  const react = [], calm = [];
  for (let i = 0; i < 12; i++) {
    const r = simulate(RAPIER, { hz: 0.5, mass: 1, speed: 8, gain: 4, characters: 2, timing: true, frames: 480 });
    if (i < 2) continue; // warm-up
    react.push(...r.reactMs); calm.push(...r.calmMs);
  }
  log(`2 characters that react (20 dynamic bodies, 20 joints, 14 kinematic bodies, 2 balls; spring, step, contacts, offsets): mean ${fix(mean(react), 3)} ms, p95 ${fix(p95(react), 3)} ms, max ${fix(Math.max(...react), 3)} ms over ${react.length} ticks`);
  log(`2 calm characters (34 kinematic bodies, 2 balls; targets, step, contacts): mean ${fix(mean(calm), 3)} ms, p95 ${fix(p95(calm), 3)} ms, max ${fix(Math.max(...calm), 3)} ms over ${calm.length} ticks`);
}

const row = r => `head ${fix(r.peakDeg, 1)} deg ${fix(r.peakCm, 1)} cm | largest shown offset ${fix(r.peakShown, 1)} deg (${r.peakBone}) | end ${r.endKind} ${r.endMs} ms, shown ${r.endOffsets?.shown} deg, body error ${r.endOffsets?.worstBodyDeg} deg ${r.endOffsets?.worstBodyCm} cm`
  + ` | jump start ${fix(r.startJump, 1)} deg (${r.startBone}), ${fix(r.startTravelCm, 1)} cm; fade ${fix(r.fadeJump, 2)} deg | contacts ${r.contactSteps}/${r.passSteps} | finite ${r.finite}`;

export async function main(RAPIER, only = null) {
  await RAPIER.init();
  log(`rapier ${RAPIER.version()}, pose spring wn ${WN} rad/s, ball radius ${BALL_RADIUS} m, restitution 0.3 with the Max rule, CCD on, gravity scale 0 for a launched ball`);
  if (only === 'timing') { log('--- 8. step time ---'); timingRows(RAPIER); return; }
  const MOTIONS = [[0, 'no motion'], [0.5, '0.5 Hz'], [2, '2 Hz']], BALLS = [0.3, 1, 5], SPEEDS = [6, 12];

  log('--- API facts at the first contact (1 kg at 6 m/s, no motion) ---');
  const facts = simulate(RAPIER, { hz: 0, mass: 1, speed: 6, gain: 1, facts: true, originX: 0.5 });
  log(`head collider made before the ball collider, character at x 0.5: ${JSON.stringify(facts.first)}`);
  log(`ball collider made before the head collider: ${JSON.stringify(simulate(RAPIER, { hz: 0, mass: 1, speed: 6, gain: 1, facts: true, originX: 0.5, ballFirst: true }).first)}`);
  log(`after setBodyType(Dynamic): ${facts.bodies.join(' | ')}; the groups before the change are 0x${LIMB.toString(16)}`);

  log('--- 1. impulse of the first contact against a kinematic body (N s) ---');
  log('expected = m * (1 + 0.3) * speed for a body that does not move. tick = steps after the launch. closing = ball speed toward the body before the step.');
  for (const [hz, label] of MOTIONS) for (const mass of BALLS) for (const speed of SPEEDS) {
    const f = simulate(RAPIER, { hz, mass, speed, gain: 1 }).first;
    log(f ? `${label} ${mass} kg at ${speed} m/s | body ${f.bodies} tick ${f.tick} | manifold ${f.manifold} | ball momentum change ${f.momentum} | expected ${f.expected} | force event x dt ${f.forceEvent ? f.forceEvent.impulse : 'none'} | closing ${f.closing} m/s | ball leaves at ${f.ballAfter} m/s`
      : `${label} ${mass} kg at ${speed} m/s | no contact`);
  }

  log('--- 2 to 5. reaction that starts at the contact (impulse from the manifold, cap 40 N s, time limit 3 s) ---');
  log('head = largest head angle and distance from its target. largest shown offset = the largest bone offset that goes out (after the angle limit and the weight).');
  log('end = rule (1 deg and 1 cm for 10 ticks) or limit, the time after the last hit, the largest shown offset and the worst body error at that moment.');
  log('jump = largest change of a shown offset in one tick: start (first 12 ticks, with the bone and the travel of the hit body in one tick), fade (weight 1 to 0 in 0.2 s).');
  log('contacts = steps with a contact / steps that pass the trigger rule of R6. hit alone = difference to the same run with no impulse.');
  for (const gain of [1, 4]) for (const [hz, label] of MOTIONS) for (const mass of BALLS) for (const speed of SPEEDS) {
    const r = simulate(RAPIER, { hz, mass, speed, gain });
    if (!r.reactions) { log(`gain ${gain} ${label} ${mass} kg at ${speed} m/s | no reaction (contacts ${r.contactSteps}, pass ${r.passSteps})`); continue; }
    const response = hitResponse(RAPIER, { hz, mass, speed, gain });
    log(`gain ${gain} ${label} ${mass} kg at ${speed} m/s | ${row(r)} | hit alone: peak ${response.peak} deg, below 1 deg after ${response.settle} ms`);
  }

  log('--- the switch alone: bodies become dynamic at the contact and get no impulse (1 kg at 8 m/s) ---');
  for (const [hz, label] of MOTIONS) { const r = simulate(RAPIER, { hz, mass: 1, speed: 8, impulseOn: false }); log(`${label} | ${row(r)}`); }

  log('--- the phase of a 0.5 Hz motion at the launch (1 kg at 8 m/s, gain 4): 0, 45, 90, 135 degrees ---');
  for (const shift of [0, 15, 30, 45]) { const r = simulate(RAPIER, { hz: 0.5, mass: 1, speed: 8, gain: 4, launchTick: 240 + shift, frames: 600 }); log(`phase ${shift * 3} deg | ${row(r)} | worst body error 0.5 s or more after the hit ${fix(r.tailDeg, 1)} deg`); }

  log('--- softer starts (gain 4): a cap on the velocity change of the hit body, an impulse in 4 equal parts (1 for each tick), and the order of the impulse and the pose spring ---');
  log('impulse first = the order of the contract: the pose spring acts on the new velocity before the body moves (2 * wn * dt = 0.67). spring first = each part goes in after the pose spring, immediately before the step.');
  const SOFT = [['cap 40 N s', {}], ['speed cap 4 m/s', { speedCap: 4 }], ['speed cap 2 m/s', { speedCap: 2 }], ['speed cap 2 m/s, 4 parts', { speedCap: 2, spread: 4 }],
    ['speed cap 2 m/s, spring first', { speedCap: 2, order: 'spring-first' }], ['speed cap 2 m/s, spring first, 4 parts', { speedCap: 2, spread: 4, order: 'spring-first' }],
    ['speed cap 1 m/s, spring first', { speedCap: 1, order: 'spring-first' }], ['speed cap 1 m/s, spring first, 4 parts', { speedCap: 1, spread: 4, order: 'spring-first' }],
    ['speed cap 1 m/s, spring first, 8 parts', { speedCap: 1, spread: 8, order: 'spring-first' }]];
  for (const [hz, label] of [[0, 'no motion'], [0.5, '0.5 Hz']]) for (const [mass, speed] of [[1, 8], [5, 12]]) for (const [name, extra] of SOFT) {
    const r = simulate(RAPIER, { hz, mass, speed, gain: 4, ...extra }), response = hitResponse(RAPIER, { hz, mass, speed, gain: 4, ...extra });
    log(`${label} ${mass} kg at ${speed} m/s, ${name} | ${row(r)} | hit alone: peak ${response.peak} deg, below 1 deg after ${response.settle} ms`);
  }

  log('--- a hit on a hand (0.28 kg), no motion, gain 4 ---');
  for (const [mass, speed] of [[1, 8], [5, 12]]) for (const [name, extra] of [['cap 40 N s', {}], ['speed cap 2 m/s', { speedCap: 2 }], ['speed cap 2 m/s, spring first, 4 parts', { speedCap: 2, spread: 4, order: 'spring-first' }], ['speed cap 1 m/s, spring first, 4 parts', { speedCap: 1, spread: 4, order: 'spring-first' }]]) {
    const r = simulate(RAPIER, { hz: 0, mass, speed, gain: 4, target: 'lHand', ...extra });
    log(r.reactions ? `${mass} kg at ${speed} m/s, ${name} | first contact ${r.first.bodies} ${r.first.manifold} N s | ${row(r)}` : `${mass} kg at ${speed} m/s, ${name} | no reaction (contacts ${r.contactSteps}, first ${JSON.stringify(r.first)})`);
  }

  log('--- time limit 0.5 s in place of 3 s (1 kg at 8 m/s, gain 4) ---');
  for (const [hz, label] of [[0.5, '0.5 Hz, phase 90 deg'], [2, '2 Hz']]) for (const maxTicks of [180, 30]) {
    const r = simulate(RAPIER, { hz, mass: 1, speed: 8, gain: 4, launchTick: hz === 0.5 ? 270 : 240, maxTicks, frames: 600 });
    log(`${label}, limit ${fix(maxTicks * DT, 1)} s | ${row(r)} | ticks not calm ${r.busyTicks}`);
  }

  log('--- impulse source: momentum change of the ball (gain 4), for comparison with the manifold rows ---');
  for (const [hz, label] of MOTIONS) for (const [mass, speed] of [[0.3, 6], [1, 6], [5, 12]]) {
    const r = simulate(RAPIER, { hz, mass, speed, gain: 4, source: 'momentum' });
    log(r.reactions ? `${label} ${mass} kg at ${speed} m/s | head ${fix(r.peakDeg, 1)} deg ${fix(r.peakCm, 1)} cm | end ${r.endKind} ${r.endMs} ms | contacts ${r.contactSteps}/${r.passSteps}` : `${label} ${mass} kg at ${speed} m/s | no reaction`);
  }

  log('--- 6. ball at rest on a hand that does not move (600 steps, gravity on, sleep off, the ball moves only up and down) ---');
  for (const mass of [1, 10, 1000]) log(JSON.stringify(resting(RAPIER, mass)));

  log('--- 7. kinematic hand at 2 m/s into a ball at rest (ball gravity scale 0) ---');
  for (const mass of [1, 1000]) log(JSON.stringify(strike(RAPIER, mass)));

  log('--- 9. many launches: 1 kg at 8 m/s, gain 4, 18000 ticks (5 minutes). The interval is 127 ticks (2.12 s), so the phase of the motion changes ---');
  const LONG = [['limit 3 s', { maxTicks: 180 }], ['limit 0.5 s', { maxTicks: 30 }], ['limit 0.5 s, speed cap 2 m/s, spring first, 4 parts', { maxTicks: 30, speedCap: 2, spread: 4, order: 'spring-first' }]];
  for (const [name, extra] of LONG) for (const [hz, label] of MOTIONS) {
    const r = simulate(RAPIER, { hz, mass: 1, speed: 8, gain: 4, relaunchEvery: 127, frames: 18000, ...extra });
    const hits = r.hitsByLaunch, missed = hits.filter(count => count === 0).length, double = hits.filter(count => count > 1).length;
    log(`${name}, ${label} | launches ${r.launches}, with no hit ${missed}, with more than 1 hit ${double} | reactions ${r.reactions}, ended by the rule ${r.endedByRule}, by the limit ${r.endedByLimit} | not calm ${fix(r.busyTicks / (18000 - 240) * 100, 0)}% of the time`
      + ` | shown offset 0.5 s or more after a hit: ${r.lateShown.length ? `mean ${fix(mean(r.lateShown), 1)} deg, max ${fix(Math.max(...r.lateShown), 1)} deg` : 'no sample'} | largest head angle ${fix(r.peakDeg, 1)} deg | largest jump ${fix(r.maxJump, 1)} deg | finite ${r.finite}`);
  }

  log('--- 8. step time ---');
  timingRows(RAPIER);
}

if (globalThis.process?.argv?.[2]) main((await import(process.argv[2])).default);
