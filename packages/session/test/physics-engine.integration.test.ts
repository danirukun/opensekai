import { beforeAll, expect, it } from 'vitest';
import type { Quat, Vec3 } from '@opensekai/contracts';
import type { PhysicsEngine, PhysicsWorld } from '../src/physics/engine';
import type { BodySpec, Shape } from '../src/physics/plan';
import { loadRapierEngine } from '../src/physics/rapier-engine';

// Boundary: the real Rapier WASM module in Node, behind the engine interface (physics slice 2 R16, R23 to R25).
const STEP = 1 / 60, GRAVITY = 9.81;
const UPRIGHT: Quat = [0, 0, 0, 1];
let engine: PhysicsEngine;
beforeAll(async () => { engine = await loadRapierEngine(); });

const body = (id: string, shape: Shape, position: Vec3, extra: Partial<BodySpec> = {}): BodySpec =>
    ({ id, entityId: id, class: 'prop', kind: 'dynamic', shape, offset: [0, 0, 0], orientation: UPRIGHT, mass: 1, bounce: 0, friction: 0.5, angularDamping: 0, position, rotation: UPRIGHT, ...extra });
const box = (half: Vec3): Shape => ({ kind: 'box', half });
const ball = (radius: number): Shape => ({ kind: 'sphere', radius });
const worldOf = (...bodies: BodySpec[]): PhysicsWorld => {
    const world = engine.createWorld({ gravity: GRAVITY, stepSeconds: STEP, floor: { friction: 0.8, bounce: 0 } });
    world.setBodies(bodies);
    return world;
};
const run = (world: PhysicsWorld, steps: number, each?: (step: number) => void) => { for (let step = 0; step < steps; step++) { each?.(step); world.step(); } };
const speed = (world: PhysicsWorld, id: string) => Math.hypot(...world.read(id)!.linear);

it('a box falls and rests on the floor (Rapier WASM boundary)', () => {
    const world = worldOf(body('crate', box([0.5, 0.25, 0.5]), [0, 3, 0]));
    world.step();
    expect(world.read('crate')!.position[1]).toBeLessThan(3);
    run(world, 300);
    const rest = world.read('crate')!;
    expect(rest.position[1]).toBeCloseTo(0.25, 2);
    // The landing moves the box to the side: 2.6 cm for this wide box from 3 m. The solver gives its four corners unequal impulses.
    expect(Math.hypot(rest.position[0], rest.position[2])).toBeLessThan(0.05);
    expect(speed(world, 'crate')).toBeLessThan(0.001);
    world.free();
});

// Without a contact that the engine predicts, a body goes into a surface by as much as its travel in one step (10 cm at 6 m/s).
it('a prop that lands at 6 m/s does not go into the floor or into a Fixed prop (Rapier WASM boundary)', () => {
    const world = worldOf(body('crate', box([0.2, 0.2, 0.2]), [0, 2, 0]), body('ball', ball(0.15), [3, 2, 0], { bounce: 0.8 }),
        body('shelf', box([1, 0.05, 1]), [6, 0.5, 0], { kind: 'kinematic' }), body('upper', box([0.2, 0.2, 0.2]), [6, 2.5, 0]));
    let crate = Infinity, sphere = Infinity, upper = Infinity;
    run(world, 240, () => {
        crate = Math.min(crate, world.read('crate')!.position[1]);
        sphere = Math.min(sphere, world.read('ball')!.position[1]);
        upper = Math.min(upper, world.read('upper')!.position[1]);
    });
    expect(crate).toBeGreaterThan(0.2 - 0.01);
    expect(sphere).toBeGreaterThan(0.15 - 0.01);
    expect(upper).toBeGreaterThan(0.75 - 0.01);
    world.free();
});

it('a sphere bounces by its bounce value: the larger value of the two bodies (Rapier WASM boundary)', () => {
    // A drop of 1 m. With restitution e, the peak after the first bounce is e squared metres above the rest height.
    const peak = (bounce: number) => {
        const world = worldOf(body('ball', ball(0.1), [0, 1.1, 0], { bounce }));
        let hit = false, top = 0;
        run(world, 240, () => {
            const state = world.read('ball')!;
            if (state.linear[1] > 0) hit = true;
            if (hit) top = Math.max(top, state.position[1] - 0.1);
        });
        world.free();
        return top;
    };
    expect(peak(0.8)).toBeGreaterThan(0.55);
    expect(peak(0.8)).toBeLessThan(0.7);
    expect(peak(0.4)).toBeGreaterThan(0.1);
    expect(peak(0.4)).toBeLessThan(0.22);
    // The floor has bounce 0, so a prop with bounce 0 does not come up again.
    expect(peak(0)).toBeLessThan(0.01);
});

it('a prop rests on a Fixed prop (Rapier WASM boundary)', () => {
    const world = worldOf(body('shelf', box([1, 0.1, 1]), [0, 1, 0], { kind: 'kinematic' }), body('crate', box([0.2, 0.2, 0.2]), [0, 2, 0]));
    run(world, 300);
    expect(world.read('crate')!.position[1]).toBeCloseTo(1.3, 2);
    expect(speed(world, 'crate')).toBeLessThan(0.001);
    expect(world.read('shelf')!.position).toEqual([0, 1, 0]);
    world.free();
});

it('a Fixed prop that moves pushes a Dynamic prop (Rapier WASM boundary)', () => {
    const world = worldOf(body('pusher', box([0.2, 0.5, 0.5]), [-2, 0.5, 0], { kind: 'kinematic' }), body('crate', box([0.2, 0.2, 0.2]), [0, 0.2, 0]));
    run(world, 60);
    expect(Math.abs(world.read('crate')!.position[0])).toBeLessThan(0.001);
    // The pusher goes 3 m in 1 s through the place of the crate.
    run(world, 60, step => world.setTarget('pusher', [-2 + 3 * (step + 1) / 60, 0.5, 0], UPRIGHT));
    expect(world.read('pusher')!.position[0]).toBeCloseTo(1, 3);
    expect(world.read('crate')!.position[0]).toBeGreaterThan(1.3);
    world.free();
});

// The engine lets a body at rest sleep. A support that goes away must wake it.
it('a prop at rest falls when its Fixed support is removed or moves away (Rapier WASM boundary)', () => {
    const shelf = body('shelf', box([1, 0.1, 1]), [0, 1, 0], { kind: 'kinematic' }), crate = body('crate', box([0.2, 0.2, 0.2]), [0, 1.3, 0]);
    const removed = worldOf(shelf, crate);
    run(removed, 600);
    expect(removed.read('crate')!.position[1]).toBeCloseTo(1.3, 2);
    removed.setBodies([crate]);
    run(removed, 120);
    expect(removed.read('crate')!.position[1]).toBeCloseTo(0.2, 2);
    removed.free();
    const moved = worldOf(shelf, crate);
    run(moved, 600);
    moved.place('shelf', [10, 1, 0], UPRIGHT);
    run(moved, 120);
    expect(moved.read('crate')!.position[1]).toBeCloseTo(0.2, 2);
    moved.free();
});

// V12: a body at rest sleeps, and a body that only arrives does not wake it. Without the wake rule of the engine, the crate of
// these three cases stayed at x 0, inside the wall.
it('a prop at rest moves out of a Fixed body that arrives in one step, is put into it, or is made in it (Rapier WASM boundary)', () => {
    const crate = body('crate', box([0.2, 0.2, 0.2]), [0, 0.2, 0]), wall = body('wall', box([0.2, 0.5, 0.5]), [-2, 0.5, 0], { kind: 'kinematic' });
    // At this place the wall is 0.2 m inside the crate: its right face is at x 0.
    const inside: Vec3 = [-0.2, 0.5, 0];
    const cases: Record<string, (world: PhysicsWorld) => void> = {
        target: world => world.setTarget('wall', inside, UPRIGHT),
        place: world => world.place('wall', inside, UPRIGHT),
        made: world => world.setBodies([crate, { ...wall, id: 'second', position: inside }]),
    };
    for (const [name, disturb] of Object.entries(cases)) {
        const world = worldOf(crate, wall);
        run(world, 120);
        expect(world.read('crate')!.linear, name).toEqual([0, 0, 0]);
        disturb(world);
        let fastest = 0;
        run(world, 120, () => { fastest = Math.max(fastest, speed(world, 'crate')); });
        // The crate is out of the wall after 2 s, and the engine did not throw it: its largest speed is 0.19 m/s to 0.2 m/s.
        expect(world.read('crate')!.position[0], name).toBeGreaterThan(0.195);
        expect(world.read('crate')!.position[0], name).toBeLessThan(0.25);
        expect(fastest, name).toBeLessThan(0.5);
        world.free();
    }
});

// Slice 3 saw a prop at rest that moved one frame late when a patch moved a character into it.
it('a ball at rest moves in the first step after a character body is put into it (Rapier WASM boundary)', () => {
    const world = worldOf(body('ball', ball(0.1), [0, 0.1, 0]), body('hand', ball(0.2), [5, 0.1, 0], { class: 'character', kind: 'kinematic' }));
    run(world, 120);
    expect(world.read('ball')!.position[0]).toBe(0);
    // The centres are 0.2 m apart, and the sum of the radii is 0.3 m.
    world.place('hand', [0.2, 0.1, 0], UPRIGHT);
    // The first step moves the ball 1.3 cm away from the hand.
    world.step();
    expect(world.read('ball')!.position[0]).toBeLessThan(-0.01);
    run(world, 120);
    expect(world.read('ball')!.position[0]).toBeLessThan(-0.099);
    world.free();
});

it('a prop at rest stays at rest when no body is made, put at a place, or moved (Rapier WASM boundary)', () => {
    const world = worldOf(body('crate', box([0.2, 0.2, 0.2]), [0, 0.2, 0]), body('shelf', box([1, 0.1, 1]), [3, 1, 0], { kind: 'kinematic' }));
    run(world, 120);
    const rest = world.read('crate')!;
    expect(rest.linear).toEqual([0, 0, 0]);
    // A target that is the place of the body is not a move.
    run(world, 120, () => world.setTarget('shelf', [3, 1, 0], UPRIGHT));
    expect(world.read('crate')).toEqual(rest);
    world.free();
});

it('friction of a contact is the mean of the two bodies (Rapier WASM boundary)', () => {
    // Prop friction 0 and floor friction 0.8 give 0.4: the box loses 0.4 g of speed in each second.
    const world = worldOf(body('crate', box([0.2, 0.2, 0.2]), [0, 0.2, 0], { friction: 0 }));
    run(world, 30);
    world.setVelocity('crate', [4, 0, 0], [0, 0, 0]);
    run(world, 30);
    expect(world.read('crate')!.linear[0]).toBeCloseTo(4 - 0.4 * GRAVITY * 0.5, 1);
    world.free();
});

// Without continuous collision detection, the ball moves 5 m in a step and the shot moves 0.67 m in a step.
// A contact is not fully rigid: at 300 m/s a ball goes about 6 cm into a surface, so it can pass through a Fixed prop that is thinner.
// A ball that rolls on a level floor loses no speed in the engine. The spin loss of a body is the only thing that stops it.
it('a ball that rolls stops when its body has a spin loss, and rolls on without one (Rapier WASM boundary)', () => {
    const world = worldOf(body('free', ball(0.125), [0, 0.125, 0]), body('damped', ball(0.125), [0, 0.125, 3], { angularDamping: 1 }));
    run(world, 30);
    for (const id of ['free', 'damped']) world.setVelocity(id, [2, 0, 0], [0, 0, -16]);
    run(world, 1200);
    expect(world.read('free')!.position[0]).toBeGreaterThan(35);
    expect(speed(world, 'free')).toBeGreaterThan(1.9);
    // With a spin loss of 1 per second, a solid ball loses 2/7 of its speed per second: 7 m for a start at 2 m/s.
    expect(world.read('damped')!.position[0]).toBeGreaterThan(5);
    expect(world.read('damped')!.position[0]).toBeLessThan(7.5);
    expect(speed(world, 'damped')).toBeLessThan(0.02);
    world.free();
});

it('a small and fast Dynamic prop does not pass through the floor, or through a thin Fixed prop at 40 m/s (Rapier WASM boundary)', () => {
    const world = worldOf(body('ball', ball(0.02), [0, 5, 0]), body('sheet', box([1, 0.005, 1]), [5, 1, 0], { kind: 'kinematic' }), body('shot', ball(0.02), [5, 5, 0]));
    world.setVelocity('ball', [0, -300, 0], [0, 0, 0]);
    world.setVelocity('shot', [0, -40, 0], [0, 0, 0]);
    run(world, 120);
    expect(world.read('ball')!.position[1]).toBeCloseTo(0.02, 2);
    expect(world.read('shot')!.position[1]).toBeCloseTo(1.025, 2);
    world.free();
});

it('a character body collides only with a Dynamic prop (Rapier WASM boundary)', () => {
    const world = worldOf(
        // A dynamic character body: it ignores the floor and a Fixed prop.
        body('loose', ball(0.1), [0, 1, 0], { class: 'character' }),
        body('shelf', box([1, 0.1, 1]), [0, 0.5, 0], { kind: 'kinematic' }),
        // A kinematic character body holds a Dynamic prop.
        body('hand', ball(0.2), [5, 1, 0], { class: 'character', kind: 'kinematic' }),
        body('crate', box([0.1, 0.1, 0.1]), [5, 1.5, 0]),
    );
    run(world, 120);
    expect(world.read('loose')!.position[1]).toBeLessThan(-1);
    expect(world.read('crate')!.position[1]).toBeCloseTo(1.3, 2);
    world.free();
});

it('sets the bodies from a list: keeps a body, makes a changed body again, and removes a body (Rapier WASM boundary)', () => {
    const crate = body('crate', box([0.2, 0.2, 0.2]), [0, 3, 0]), other = body('other', ball(0.1), [3, 3, 0]);
    const world = worldOf(crate, other);
    run(world, 10);
    const fallen = world.read('crate')!.position[1];
    expect(fallen).toBeLessThan(3);
    // The same key and another transform: the body keeps its state.
    world.setBodies([{ ...crate, position: [9, 9, 9] }, { ...other, mass: 5 }]);
    expect(world.read('crate')!.position[1]).toBe(fallen);
    expect(world.read('crate')!.mass).toBeCloseTo(1, 6);
    // Another key: a new body at the transform of the entry, without velocity.
    expect(world.read('other')).toMatchObject({ position: [3, 3, 0], linear: [0, 0, 0] });
    expect(world.read('other')!.mass).toBeCloseTo(5, 5);
    world.setBodies([other]);
    expect(world.read('crate')).toBeNull();
    world.step();
    world.free();
});

it('places a body without velocity, sets a velocity, and reads the state (Rapier WASM boundary)', () => {
    const half = Math.SQRT1_2;
    const world = worldOf(body('crate', box([0.2, 0.2, 0.2]), [0, 3, 0]));
    run(world, 20);
    world.place('crate', [1, 2, 3], [0, half, 0, half]);
    const placed = world.read('crate')!;
    expect(placed.position).toEqual([1, 2, 3]);
    placed.rotation.forEach((value, i) => expect(value).toBeCloseTo([0, half, 0, half][i]!, 6));
    expect(placed.linear).toEqual([0, 0, 0]);
    expect(placed.angular).toEqual([0, 0, 0]);
    world.setVelocity('crate', [1, 0, 0], [0, 2, 0]);
    expect(world.read('crate')).toMatchObject({ linear: [1, 0, 0], angular: [0, 2, 0] });
    // An unknown ID changes nothing and does not throw.
    world.place('nobody', [0, 0, 0], UPRIGHT);
    world.setTarget('nobody', [0, 0, 0], UPRIGHT);
    world.setVelocity('nobody', [0, 0, 0], [0, 0, 0]);
    expect(world.read('nobody')).toBeNull();
    world.free();
});

it('puts a shape at its offset and turns a capsule (Rapier WASM boundary)', () => {
    const half = Math.SQRT1_2;
    const world = worldOf(
        // The shape centre is 0.5 m above the body origin: the body origin rests 0.3 m below the floor contact of the box.
        body('offset', box([0.2, 0.2, 0.2]), [0, 2, 0], { offset: [0, 0.5, 0] }),
        // A capsule along X rests with its axis at the height of its radius.
        body('pole', { kind: 'capsule', radius: 0.1, halfHeight: 0.5 }, [5, 2, 0], { orientation: [0, 0, half, half] }),
        // A capsule without a half height is a sphere.
        body('round', { kind: 'capsule', radius: 0.1, halfHeight: 0 }, [8, 2, 0]),
    );
    run(world, 300);
    expect(world.read('offset')!.position[1]).toBeCloseTo(-0.3, 2);
    expect(world.read('pole')!.position[1]).toBeCloseTo(0.1, 2);
    expect(world.read('round')!.position[1]).toBeCloseTo(0.1, 2);
    world.free();
});

it('makes two worlds from one engine, and a new world after a world is free (Rapier WASM boundary)', () => {
    const first = worldOf(body('crate', box([0.2, 0.2, 0.2]), [0, 3, 0])), second = worldOf(body('crate', box([0.2, 0.2, 0.2]), [0, 5, 0]));
    first.step();
    first.free();
    second.step();
    expect(second.read('crate')!.position[1]).toBeLessThan(5);
    second.free();
});

// Slice 5 R5: the members for the hit reaction. A character body collides only with a Dynamic prop.
const NO_GRAVITY = 0;
const still = (...bodies: BodySpec[]): PhysicsWorld => {
    const world = engine.createWorld({ gravity: NO_GRAVITY, stepSeconds: STEP, floor: { friction: 0.8, bounce: 0 } });
    world.setBodies(bodies);
    return world;
};
const part = (id: string, shape: Shape, position: Vec3, extra: Partial<BodySpec> = {}) => body(id, shape, position, { class: 'character', kind: 'kinematic', ...extra });

it('changes the kind of a body, and the body keeps its mass and its collision class (Rapier WASM boundary)', () => {
    const world = worldOf(part('head', ball(0.1), [0, 2, 0], { mass: 5 }), body('crate', box([0.5, 0.1, 0.5]), [5, 0.1, 0]));
    run(world, 30);
    // A kinematic body does not fall. The engine reads its mass also while it is kinematic.
    expect(world.read('head')).toMatchObject({ position: [0, 2, 0], mass: 5 });
    world.setKind('head', 'dynamic', 0);
    run(world, 30);
    expect(world.read('head')).toMatchObject({ position: [0, 2, 0], mass: 5 });
    world.setKind('head', 'dynamic', 1);
    run(world, 30);
    const fell = world.read('head')!;
    expect(fell.mass).toBe(5);
    expect(fell.linear[1]).toBeCloseTo(-GRAVITY * 0.5, 2);
    // It keeps the class of a character body: it does not collide with the floor.
    run(world, 120);
    expect(world.read('head')!.position[1]).toBeLessThan(-1);
    // A body that becomes kinematic stays at its place, and it follows a target again.
    world.setKind('head', 'kinematic', 1);
    const at = world.read('head')!.position;
    run(world, 30);
    expect(world.read('head')!.position).toEqual(at);
    world.setTarget('head', [0, 2, 0], UPRIGHT);
    world.step();
    expect(world.read('head')!.position).toEqual([0, 2, 0]);
    world.setKind('nothing', 'dynamic', 0);
    world.free();
});

it('a spherical joint holds two bodies at their anchors, and the two bodies do not collide (Rapier WASM boundary)', () => {
    // Two Dynamic props that overlap: without a joint they push each other away.
    const pair = () => [body('upper', ball(0.2), [0, 2, 0]), body('lower', ball(0.2), [0, 1.9, 0])];
    const apart = still(...pair());
    run(apart, 60);
    expect(apart.read('upper')!.position[1] - apart.read('lower')!.position[1]).toBeGreaterThan(0.39);
    apart.free();
    const world = still(...pair());
    world.setJoints([{ parent: 'upper', child: 'lower', parentAnchor: [0, -0.1, 0], childAnchor: [0, 0, 0] }]);
    run(world, 60);
    expect(world.read('upper')!.position[1] - world.read('lower')!.position[1]).toBeCloseTo(0.1, 4);
    // The joint holds the anchors together while a body moves and turns.
    world.setVelocity('lower', [1, 0, 0], [0, 0, 3]);
    let gap = 0;
    run(world, 120, () => {
        const upper = world.read('upper')!, lower = world.read('lower')!;
        const [x, y, z, w] = upper.rotation, down = [-2 * (x * y - w * z) * 0.1, -(1 - 2 * (x * x + z * z)) * 0.1, -2 * (y * z + w * x) * 0.1];
        gap = Math.max(gap, Math.hypot(upper.position[0] + down[0]! - lower.position[0], upper.position[1] + down[1]! - lower.position[1], upper.position[2] + down[2]! - lower.position[2]));
    });
    expect(gap).toBeLessThan(0.005);
    expect(Math.hypot(...world.read('upper')!.linear)).toBeGreaterThan(0.1);
    // The same list changes nothing. An empty list removes the joint, and the bodies collide again.
    world.setJoints([{ parent: 'upper', child: 'lower', parentAnchor: [0, -0.1, 0], childAnchor: [0, 0, 0] }]);
    world.step();
    world.setJoints([]);
    world.setVelocity('upper', [0, 0, 0], [0, 0, 0]);
    world.setVelocity('lower', [0, 0, 0], [0, 0, 0]);
    run(world, 60);
    const upper = world.read('upper')!.position, lower = world.read('lower')!.position;
    expect(Math.hypot(upper[0] - lower[0], upper[1] - lower[1], upper[2] - lower[2])).toBeGreaterThan(0.39);
    world.free();
});

it('moves the anchors of a joint that exists when the list has new anchors for its pair of bodies (Rapier WASM boundary)', () => {
    const upper = part('upper', ball(0.1), [0, 2, 0]), lower = body('lower', ball(0.1), [0, 1.7, 0]);
    const joint = (parentAnchor: Vec3, childAnchor: Vec3 = [0, 0, 0]) => [{ parent: 'upper', child: 'lower', parentAnchor, childAnchor }];
    const world = worldOf(upper, lower);
    world.setJoints(joint([0, -0.3, 0]));
    run(world, 60);
    expect(world.read('lower')!.position[1]).toBeCloseTo(1.7, 3);
    // Slice 5 R8: the anchor in the parent body moves, and the joint takes the child to the new place.
    world.setJoints(joint([0.2, -0.3, 0]));
    run(world, 60);
    const moved = world.read('lower')!.position;
    expect(moved[0]).toBeCloseTo(0.2, 3);
    expect(moved[1]).toBeCloseTo(1.7, 3);
    // The anchor in the child body moves: the origin of the child is then 0.1 m below the anchor of the parent.
    world.setJoints(joint([0.2, -0.3, 0], [0, 0.1, 0]));
    run(world, 60);
    const lowered = world.read('lower')!.position;
    expect(lowered[0]).toBeCloseTo(0.2, 3);
    expect(lowered[1]).toBeCloseTo(1.6, 3);
    // The pair has one joint: an empty list lets the body fall.
    world.setJoints([]);
    run(world, 30);
    expect(world.read('lower')!.position[1]).toBeLessThan(1.5);
    world.free();
});

it('makes a joint again after one of its bodies was made again, and ignores a joint of an unknown body (Rapier WASM boundary)', () => {
    const upper = part('upper', ball(0.1), [0, 2, 0]), lower = body('lower', ball(0.1), [0, 1.7, 0]);
    const joints = [{ parent: 'upper', child: 'lower', parentAnchor: [0, -0.3, 0] as Vec3, childAnchor: [0, 0, 0] as Vec3 }, { parent: 'upper', child: 'nothing', parentAnchor: [0, 0, 0] as Vec3, childAnchor: [0, 0, 0] as Vec3 }];
    const world = worldOf(upper, lower);
    world.setJoints(joints);
    run(world, 60);
    expect(world.read('lower')!.position[1]).toBeCloseTo(1.7, 3);
    // A new mass makes the body again, and the engine removes its joint. The same list gives the joint again.
    world.setBodies([upper, { ...lower, mass: 2 }]);
    world.setJoints(joints);
    run(world, 60);
    expect(world.read('lower')!.position[1]).toBeCloseTo(1.7, 3);
    world.setJoints([]);
    run(world, 30);
    expect(world.read('lower')!.position[1]).toBeLessThan(1.6);
    world.free();
});

it('an impulse at a point of a body gives the linear and the angular velocity of that impulse (Rapier WASM boundary)', () => {
    const radius = 0.5, mass = 2;
    const world = still(body('globe', ball(radius), [0, 2, 0], { mass }));
    world.step();
    // At the centre: only a linear velocity, impulse / mass.
    world.applyImpulse('globe', [0, 0, 4], [0, 2, 0]);
    let read = world.read('globe')!;
    read.linear.forEach((value, axis) => expect(value).toBeCloseTo([0, 0, 2][axis]!, 6));
    expect(Math.hypot(...read.angular)).toBeLessThan(1e-6);
    // At the top, along X: the same linear change, and a spin about -Z of r × J / I with I = 2/5 · m · r².
    world.setVelocity('globe', [0, 0, 0], [0, 0, 0]);
    world.applyImpulse('globe', [1, 0, 0], [0, 2 + radius, 0]);
    read = world.read('globe')!;
    read.linear.forEach((value, axis) => expect(value).toBeCloseTo([0.5, 0, 0][axis]!, 6));
    read.angular.forEach((value, axis) => expect(value).toBeCloseTo([0, 0, -radius / (0.4 * mass * radius * radius)][axis]!, 5));
    world.applyImpulse('nothing', [1, 0, 0], [0, 0, 0]);
    world.free();
});

it('a prop that hits a kinematic character body gives one contact with a point, a normal toward the prop, and the impulse of the momentum change (Rapier WASM boundary)', () => {
    // The body is a hand: a sphere 0.1 m from its bone, so the centre of the shape is not the origin of the body.
    const hand = part('hero:hand', ball(0.05), [0, 1.5, 0], { offset: [0.1, 0, 0] });
    for (const [mass, velocity] of [[1, 8], [0.3, 6], [5, 12]] as const) {
        const world = still(hand, body('ball', ball(0.1), [0.1, 1.5, 1], { mass, bounce: 0.5 }));
        world.setVelocity('ball', [0, 0, -velocity], [0, 0, 0]);
        expect(world.contacts()).toEqual([]);
        let total = 0, steps = 0, before = world.read('ball')!.linear, change = 0;
        const points: Vec3[] = [], normals: Vec3[] = [];
        run(world, 60, () => {
            const now = world.read('ball')!.linear;
            // The momentum change of the prop in the last step, along Z. The world has no gravity.
            const moved = mass * (now[2] - before[2]);
            before = now;
            const contacts = world.contacts();
            expect(contacts.length).toBeLessThanOrEqual(1);
            if (!contacts.length) { expect(Math.abs(moved)).toBeLessThan(1e-6); return; }
            const contact = contacts[0]!;
            expect(contact).toMatchObject({ propId: 'ball', bodyId: 'hero:hand' });
            if (contact.impulse === 0) return;
            steps += 1;
            total += contact.impulse;
            change += moved;
            points.push(contact.point);
            normals.push(contact.normal);
        });
        // The prop left: no contact stays in the list.
        expect(world.contacts()).toEqual([]);
        expect(world.read('ball')!.linear[2]).toBeGreaterThan(0.4 * velocity);
        expect(steps).toBeGreaterThanOrEqual(1);
        expect(steps).toBeLessThanOrEqual(3);
        expect(total / change).toBeCloseTo(1, 2);
        expect(total).toBeCloseTo(mass * (world.read('ball')!.linear[2] + velocity), 2);
        for (const normal of normals) normal.forEach((value, axis) => expect(value).toBeCloseTo([0, 0, 1][axis]!, 3));
        // The point is between the two spheres, at the surface of the hand: 0.05 m from its centre toward the prop.
        for (const point of points) { expect(Math.hypot(point[0] - 0.1, point[1] - 1.5)).toBeLessThan(0.005); expect(point[2]).toBeGreaterThan(0.03); expect(point[2]).toBeLessThan(0.07); }
        world.free();
    }
});

it('gives the normal from the character body toward the prop for each side, and one contact for each body that the prop touches (Rapier WASM boundary)', () => {
    for (const side of [1, -1]) {
        const world = still(part('hero:head', ball(0.1), [0, 1.5, 0]), body('ball', ball(0.1), [side, 1.5, 0]));
        world.setVelocity('ball', [-6 * side, 0, 0], [0, 0, 0]);
        const normals: Vec3[] = [];
        run(world, 30, () => { for (const contact of world.contacts()) if (contact.impulse > 0) normals.push(contact.normal); });
        expect(normals.length).toBeGreaterThanOrEqual(1);
        for (const normal of normals) normal.forEach((value, axis) => expect(value).toBeCloseTo([side, 0, 0][axis]!, 3));
        world.free();
    }
    // A wide prop touches a lower arm and a hand in one step.
    const world = still(part('hero:arm', ball(0.05), [-0.1, 1.5, 0]), part('hero:hand', ball(0.05), [0.1, 1.5, 0]), body('crate', box([0.3, 0.1, 0.1]), [0, 1.5, 0.5]));
    world.setVelocity('crate', [0, 0, -5], [0, 0, 0]);
    const touched = new Set<string>();
    run(world, 30, () => {
        const contacts = world.contacts().filter(contact => contact.impulse > 0);
        if (contacts.length === 2) for (const contact of contacts) { touched.add(contact.bodyId); expect(contact.propId).toBe('crate'); expect(contact.normal[2]).toBeCloseTo(1, 3); }
    });
    expect([...touched].sort()).toEqual(['hero:arm', 'hero:hand']);
    world.free();
});

it('lists no contact of a prop with the floor, with a Fixed prop, or with another prop, and no contact of a prop on its way (Rapier WASM boundary)', () => {
    const world = worldOf(
        body('shelf', box([0.5, 0.1, 0.5]), [0, 1, 0], { kind: 'kinematic' }), body('onShelf', ball(0.1), [0, 1.5, 0]), body('onFloor', ball(0.1), [3, 0.5, 0]),
        body('onProp', ball(0.1), [3, 1, 0]), part('hero:head', ball(0.1), [6, 1, 0]), body('near', ball(0.1), [6, 1, 0.5]),
    );
    // `near` flies past the head at 0.1 m from its surface. The engine has a pair for it, but the pair is not a contact.
    world.setKind('near', 'dynamic', 0);
    world.setVelocity('near', [0, 0, 0], [0, 0, 0]);
    world.place('near', [6, 1, 0.3], UPRIGHT);
    run(world, 120, () => expect(world.contacts()).toEqual([]));
    expect(world.read('onShelf')!.position[1]).toBeCloseTo(1.2, 2);
    expect(world.read('onFloor')!.position[1]).toBeCloseTo(0.1, 2);
    expect(world.read('onProp')!.position[1]).toBeGreaterThan(0.25);
    world.free();
});

it('lists the contact of a prop with a character body that is dynamic, and a prop at rest on a body has the impulse of its weight in a step (Rapier WASM boundary)', () => {
    const world = worldOf(part('hero:hand', box([0.2, 0.05, 0.2]), [0, 1, 0]), body('crate', box([0.1, 0.1, 0.1]), [0, 1.16, 0], { mass: 10 }));
    run(world, 120);
    const rest = world.contacts();
    expect(rest.length).toBe(1);
    expect(rest[0]!.impulse).toBeCloseTo(10 * GRAVITY * STEP, 1);
    rest[0]!.normal.forEach((value, axis) => expect(value).toBeCloseTo([0, 1, 0][axis]!, 3));
    world.setKind('hero:hand', 'dynamic', 0);
    world.step();
    const moving = world.contacts();
    expect(moving.length).toBe(1);
    expect(moving[0]).toMatchObject({ propId: 'crate', bodyId: 'hero:hand' });
    expect(moving[0]!.normal[1]).toBeCloseTo(1, 3);
    world.free();
});

it('a character body that is dynamic has the mass of its plan entry for `read` and for an impulse (Rapier WASM boundary, slice 5 R5)', () => {
    const radius = 0.1, mass = 5;
    const world = still(part('hero:head', ball(radius), [0, 1.5, 0], { mass }), body('crate', box([0.1, 0.1, 0.1]), [5, 1.5, 0], { mass: 3 }));
    // The mass is that of the plan before a step, in each kind, immediately after a change of the kind, and after a step.
    expect(world.read('hero:head')!.mass).toBe(mass);
    for (const kind of ['dynamic', 'kinematic', 'dynamic'] as const) {
        world.setKind('hero:head', kind, 0);
        expect(world.read('hero:head')!.mass).toBe(mass);
        world.step();
        expect(world.read('hero:head')!.mass).toBe(mass);
    }
    // At the centre: impulse / mass. At the top, along X: the same linear change, and a spin about -Z of r × J / I with I = 2/5 · m · r².
    world.applyImpulse('hero:head', [0, 0, 10], [0, 1.5, 0]);
    let read = world.read('hero:head')!;
    read.linear.forEach((value, axis) => expect(value).toBeCloseTo([0, 0, 2][axis]!, 5));
    expect(Math.hypot(...read.angular)).toBeLessThan(1e-6);
    world.setVelocity('hero:head', [0, 0, 0], [0, 0, 0]);
    world.applyImpulse('hero:head', [1, 0, 0], [0, 1.5 + radius, 0]);
    read = world.read('hero:head')!;
    read.linear.forEach((value, axis) => expect(value).toBeCloseTo([0.2, 0, 0][axis]!, 5));
    read.angular.forEach((value, axis) => expect(value).toBeCloseTo([0, 0, -radius / (0.4 * mass * radius * radius)][axis]!, 3));
    // The same with no step after the change of the kind, in the two directions.
    world.setKind('hero:head', 'kinematic', 0);
    world.setKind('hero:head', 'dynamic', 0);
    world.setVelocity('hero:head', [0, 0, 0], [0, 0, 0]);
    world.applyImpulse('hero:head', [0, 0, 10], world.read('hero:head')!.position);
    expect(world.read('hero:head')!.linear[2]).toBeCloseTo(2, 5);
    // A prop has no scale: a change of its kind keeps its mass in the engine, and an impulse gives impulse / mass.
    world.setKind('crate', 'kinematic', 1);
    world.setKind('crate', 'dynamic', 0);
    world.step();
    world.setVelocity('crate', [0, 0, 0], [0, 0, 0]);
    world.applyImpulse('crate', [0, 0, 3], [5, 1.5, 0]);
    expect(world.read('crate')).toMatchObject({ mass: 3 });
    expect(world.read('crate')!.linear[2]).toBeCloseTo(1, 5);
    world.free();
});

it('a prop does not push a character body that is dynamic, and the contact has its impulse (Rapier WASM boundary, slice 5 R5)', () => {
    // A ball of 1 kg at 8 m/s hits a body of 5 kg at its centre. `prop` is the same body as a Dynamic prop, which has no scale.
    const hit = (target: BodySpec) => {
        const world = still(target, body('ball', ball(0.1), [0, 1.5, 1], { bounce: 0.5 }));
        world.setKind(target.id, 'dynamic', 0);
        world.setVelocity('ball', [0, 0, -8], [0, 0, 0]);
        let impulse = 0, fastest = 0;
        run(world, 60, () => {
            for (const contact of world.contacts()) impulse += contact.impulse;
            fastest = Math.max(fastest, Math.hypot(...world.read(target.id)!.linear));
        });
        const result = { impulse, fastest, ball: world.read('ball')!.linear[2] };
        world.free();
        return result;
    };
    const scaled = hit(part('hero:head', ball(0.1), [0, 1.5, 0], { mass: 5 })), prop = hit(body('head', ball(0.1), [0, 1.5, 0], { mass: 5 }));
    // Measured: the ball comes back at 4.0 m/s, the contact has an impulse of 12.0 N·s, and the body gets 0.0024 m/s.
    // The same body as a prop gets 2 m/s, and the ball goes on at 2 m/s.
    expect(scaled.impulse).toBeCloseTo(scaled.ball + 8, 2);
    expect(scaled.fastest).toBeLessThan(0.005);
    expect(scaled.ball).toBeGreaterThan(3.9);
    expect(prop.fastest).toBeCloseTo(2, 2);
});

it('a character body that is dynamic and moves pushes a prop at rest, and keeps its velocity (Rapier WASM boundary, slice 5 R5)', () => {
    const world = still(part('hero:hand', ball(0.05), [0, 1.5, 0], { mass: 0.13 }), body('ball', ball(0.1), [0, 1.5, 0.5]));
    world.setKind('hero:hand', 'dynamic', 0);
    world.setVelocity('hero:hand', [0, 0, 3], [0, 0, 0]);
    run(world, 30);
    const hand = world.read('hero:hand')!, pushed = world.read('ball')!;
    // Measured: the hand of 0.13 kg and the ball of 1 kg (bounce 0) go on together at 2.977 m/s. With the plan mass in the
    // engine, the momentum of the hand gives 0.35 m/s.
    expect(pushed.linear[2]).toBeGreaterThan(2.9);
    expect(hand.linear[2]).toBeGreaterThan(2.9);
    expect(pushed.position[2]).toBeGreaterThan(1.5);
    world.free();
});
