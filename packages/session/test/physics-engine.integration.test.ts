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
