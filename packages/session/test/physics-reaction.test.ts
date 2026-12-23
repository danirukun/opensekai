import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { HUMANOID_PARENTS, type AvatarPose, type AvatarRig, type Quat, type Transform, type Vec3 } from '@opensekai/contracts';
import { IDENTITY, multiplyQuat, normalize } from '../src/bone-offsets';
import {
    REACTING_BONES, REACTION_ANCHOR_STEP, REACTION_END_ANGLE, REACTION_END_DISTANCE, REACTION_END_TICKS, REACTION_FADE_SECONDS, REACTION_GAIN, REACTION_IMPULSE_MIN, REACTION_IMPULSE_STEPS,
    REACTION_MAX_ANGLE, REACTION_MAX_SECONDS, REACTION_MAX_STEP, REACTION_REHIT_SECONDS, REACTION_SPEED_MAX, REACTION_SPEED_MIN, REACTION_SPRING,
    angleBetween, angleOf, endReaction, findHits, followJoints, hitImpulse, hitReaction, jointsOf, limitAngle, reactionJoints, reactionOffsets, rotationOf, rotationVector, runCommands,
    scaleAngle, showReaction, springStep, stepReaction, trackedMotion, turnToward,
    type CharacterBody, type Motion, type Place, type ReactionCommand, type ReactionContact, type ReactionHit, type ReactionState, type StepInput,
} from '../src/physics/reaction';
import { skeletonOf } from '../src/skeleton';

// Physics slice 5, operation 3: the pure reaction module. The time of one step is 1/60 s, as in the stage.
const STEP = 1 / 60;
const RADIANS = Math.PI / 180;
const ZERO: Vec3 = [0, 0, 0];
const REST: Motion = { linear: ZERO, angular: ZERO };
const unit = (vector: Vec3): Vec3 => { const length = Math.hypot(...vector); return [vector[0] / length, vector[1] / length, vector[2] / length]; };
const times = (vector: Vec3, factor: number): Vec3 => [vector[0] * factor, vector[1] * factor, vector[2] * factor];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const turn = (axis: Vec3, degrees: number): Quat => rotationOf(times(unit(axis), degrees * RADIANS));
const conjugate = ([x, y, z, w]: Quat): Quat => [-x, -y, -z, w];
const axisOf = (rotation: Quat) => unit(rotationVector(rotation));
// A fixed series of numbers from 0 to 1 (mulberry32).
const series = (seed: number) => () => {
    seed = seed + 0x6d2b79f5 | 0;
    let value = Math.imul(seed ^ seed >>> 15, 1 | seed);
    value = value + Math.imul(value ^ value >>> 7, 61 | value) ^ value;
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
};
const anyTurn = (next: () => number, most: number): Quat => turn([next() - 0.5, next() - 0.5, next() - 0.4], next() * most);
const closeTo = (actual: readonly number[], expected: readonly number[], digits = 9) => actual.forEach((value, index) => expect(value).toBeCloseTo(expected[index]!, digits));

describe('the constants of the contract table', () => {
    it('has the start values', () => {
        expect([REACTION_SPRING, REACTION_IMPULSE_MIN, REACTION_SPEED_MIN, REACTION_SPEED_MAX, REACTION_IMPULSE_STEPS, REACTION_REHIT_SECONDS, REACTION_MAX_STEP, REACTION_GAIN]).toEqual([20, 0.5, 1, 2, 4, 0.2, 8, 2]);
        expect([REACTION_END_ANGLE, REACTION_END_DISTANCE, REACTION_END_TICKS, REACTION_MAX_SECONDS, REACTION_FADE_SECONDS]).toEqual([1, 0.01, 10, 0.5, 0.2]);
    });
    it('has 10 reacting bones, with 30° for the spine, the chest, and the neck, and 45° for the head and the arm bones', () => {
        expect(REACTING_BONES).toEqual(['spine', 'chest', 'neck', 'head', 'leftUpperArm', 'leftLowerArm', 'leftHand', 'rightUpperArm', 'rightLowerArm', 'rightHand']);
        expect(REACTION_MAX_ANGLE).toEqual({ spine: 30, chest: 30, neck: 30, head: 45, leftUpperArm: 45, leftLowerArm: 45, leftHand: 45, rightUpperArm: 45, rightLowerArm: 45, rightHand: 45 });
    });
});

describe('rotation helpers', () => {
    it('gives a rotation as its axis times its angle, the short way, and makes the rotation again', () => {
        closeTo(rotationVector(turn([0, 0, 1], 90)), [0, 0, Math.PI / 2]);
        closeTo(rotationVector(turn([0, 0, 1], 90).map(value => -value) as Quat), [0, 0, Math.PI / 2]);
        closeTo(rotationVector(turn([1, 0, 0], 270)), [-Math.PI / 2, 0, 0]);
        expect(rotationVector(IDENTITY)).toEqual([0, 0, 0]);
        closeTo(rotationOf([0, 0, 0]), IDENTITY);
        closeTo(rotationOf(rotationVector(turn([1, 2, 3], 77))), turn([1, 2, 3], 77));
        expect(angleOf(turn([1, 2, 3], 77))).toBeCloseTo(77, 9);
        expect(angleBetween(turn([0, 1, 0], 50), turn([0, 1, 0], 20))).toBeCloseTo(30, 9);
    });
});

// R11 and the Norms: the spring.
describe('springStep', () => {
    const advance = (body: Place & Motion, motion: Motion): Place & Motion =>
        ({ position: add(body.position, times(motion.linear, STEP)), rotation: normalize(multiplyQuat(rotationOf(times(motion.angular, STEP)), body.rotation)), ...motion });
    it('gives dv = (wn² · e_p + 2 · wn · (v_t − v)) · dt and dw = (wn² · e_r + 2 · wn · (w_t − w)) · dt', () => {
        const body = { position: [1, 0, 0] as Vec3, rotation: IDENTITY, linear: [0, 2, 0] as Vec3, angular: [0, 0, 1] as Vec3 };
        const motion = springStep(body, { position: [1.5, 0, 0], rotation: turn([0, 1, 0], 90) }, { linear: [0, 5, 0], angular: [0, 0, 4] }, 0.01, 10);
        closeTo(motion.linear, [100 * 0.5 * 0.01, 2 + 20 * 3 * 0.01, 0]);
        closeTo(motion.angular, [0, 100 * Math.PI / 2 * 0.01, 1 + 20 * 3 * 0.01]);
    });
    it('brings a body to a target at rest with an overshoot of 1e-9 at most, and an error below 0.1 mm and 0.01° after 1 s', () => {
        let body: Place & Motion = { position: [0.1, 0, 0], rotation: turn([0, 0, 1], 30), ...REST };
        const target: Place = { position: [0, 0, 0], rotation: IDENTITY };
        for (let step = 0; step < 60; step++) {
            body = advance(body, springStep(body, target, REST, STEP));
            expect(body.position[0]).toBeGreaterThan(-1e-9);
            expect(rotationVector(body.rotation)[2]).toBeGreaterThan(-1e-9);
        }
        expect(Math.abs(body.position[0])).toBeLessThan(1e-4);
        expect(angleBetween(body.rotation, target.rotation)).toBeLessThan(0.01);
    });
    it('follows a target that moves and turns at a constant velocity with no steady error', () => {
        const tracked: Motion = { linear: [1, 0.5, 0], angular: [0, Math.PI / 2, 0] };
        const targetAt = (step: number): Place => ({ position: times(tracked.linear, step * STEP), rotation: rotationOf(times(tracked.angular, step * STEP)) });
        let body: Place & Motion = { ...targetAt(0), ...REST };
        let worst = 0;
        for (let step = 0; step < 180; step++) {
            body = advance(body, springStep(body, targetAt(step), tracked, STEP));
            if (step >= 120) worst = Math.max(worst, Math.hypot(...add(body.position, times(targetAt(step + 1).position, -1))), angleBetween(body.rotation, targetAt(step + 1).rotation) * RADIANS);
        }
        expect(worst).toBeLessThan(1e-9);
    });
    it('gives the velocity between two places', () => {
        const motion = trackedMotion({ position: [0, 1, 0], rotation: turn([0, 0, 1], 10) }, { position: [0.01, 1, 0], rotation: turn([0, 0, 1], 13) }, STEP);
        closeTo(motion.linear, [0.6, 0, 0]);
        closeTo(motion.angular, [0, 0, 3 * RADIANS * 60]);
    });
});

// R13 and the Norms: the limit, the weight, and the change in one tick.
describe('limitAngle, scaleAngle, and turnToward', () => {
    it('keeps the axis and limits the angle', () => {
        const limited = limitAngle(turn([1, 2, 3], 50), 30);
        expect(angleOf(limited)).toBeCloseTo(30, 9);
        closeTo(axisOf(limited), unit([1, 2, 3]));
        const small = turn([1, 2, 3], 29.9);
        expect(limitAngle(small, 30)).toBe(small);
        closeTo(axisOf(limitAngle(turn([1, 2, 3], 50).map(value => -value) as Quat, 45)), unit([1, 2, 3]));
    });
    it('multiplies the angle by the weight and keeps the axis', () => {
        const quarter = scaleAngle(turn([3, -1, 2], 40), 0.25);
        expect(angleOf(quarter)).toBeCloseTo(10, 9);
        closeTo(axisOf(quarter), unit([3, -1, 2]));
        closeTo(scaleAngle(turn([3, -1, 2], 40), 0), IDENTITY);
        const full = turn([3, -1, 2], 40);
        expect(scaleAngle(full, 1)).toBe(full);
    });
    it('moves a rotation toward another rotation by a largest angle, on the short way', () => {
        const from = turn([0, 1, 0], 10), to = multiplyQuat(turn([1, 0, 1], 20), from);
        const moved = turnToward(from, to, 8);
        expect(angleBetween(moved, from)).toBeCloseTo(8, 9);
        expect(angleBetween(moved, to)).toBeCloseTo(12, 9);
        expect(turnToward(from, to, 20)).toBe(to);
        expect(turnToward(from, to, 25)).toBe(to);
    });
});

// R13 and the Norms: the offset formula with fixed poses, as `offset-check.mjs` of the research has it.
describe('reactionOffsets', () => {
    const ARM = ['Shoulder', 'UpperArm', 'LowerArm', 'Hand'];
    const CHAIN = ['hips', 'spine', 'chest', 'upperChest', 'neck', 'head', ...ARM.map(bone => `left${bone}`), ...ARM.map(bone => `right${bone}`)];
    const worldOf = (locals: Record<string, Quat>, root: Quat) => {
        const bones: Record<string, { rotation: Quat }> = {};
        for (const bone of CHAIN) bones[bone] = { rotation: normalize(multiplyQuat(bone === 'hips' ? root : bones[HUMANOID_PARENTS[bone]!]!.rotation, locals[bone]!)) };
        return bones;
    };
    it('gives each bone with a body the rotation of its body, and each bone without a body the turn of its nearest ancestor body, within 0.001°', () => {
        let worst = 0;
        for (let seed = 1; seed <= 50; seed++) {
            const next = series(seed), root = anyTurn(next, 180);
            const locals = Object.fromEntries(CHAIN.map(bone => [bone, anyTurn(next, 180)]));
            const targets = worldOf(locals, root);
            // The upper chest and the shoulders have no body. The hips body does not react.
            const deltas = Object.fromEntries(REACTING_BONES.map(bone => [bone, anyTurn(next, 40)]));
            const simulated = Object.fromEntries(REACTING_BONES.map(bone => [bone, normalize(multiplyQuat(deltas[bone]!, targets[bone]!.rotation))]));
            const offsets = reactionOffsets(targets, simulated);
            expect(Object.keys(offsets).sort()).toEqual([...REACTING_BONES].sort());
            const shown = worldOf(Object.fromEntries(CHAIN.map(bone => [bone, offsets[bone] ? multiplyQuat(offsets[bone], locals[bone]!) : locals[bone]!])), root);
            for (const bone of CHAIN) {
                let above: string | undefined = bone;
                while (above !== undefined && !deltas[above]) above = HUMANOID_PARENTS[above];
                const expected = simulated[bone] ?? (above ? multiplyQuat(deltas[above]!, targets[bone]!.rotation) : targets[bone]!.rotation);
                worst = Math.max(worst, angleBetween(shown[bone]!.rotation, expected));
            }
        }
        expect(worst).toBeLessThan(0.001);
    });
    it('gives no offset to a body that is on its target, and to a bone that the skeleton does not have', () => {
        const targets = worldOf(Object.fromEntries(CHAIN.map(bone => [bone, turn([1, 1, 0], 20)])), IDENTITY);
        const offsets = reactionOffsets(targets, { head: targets.head!.rotation, jaw: turn([1, 0, 0], 10) });
        expect(Object.keys(offsets)).toEqual(['head']);
        expect(angleOf(offsets.head!)).toBeLessThan(1e-9);
    });
});

const calmState = (bones: readonly string[], extra: Partial<ReactionState> = {}): ReactionState =>
    ({ bodies: bones.map(bone => ({ id: `hero:${bone}`, bone, offset: [0, 0, 0] })), joints: [], dynamic: true, weight: 1, target: 1, sinceHit: 0, close: 0, parts: [], shown: {}, hits: {}, ...extra });

// R13: the proof with `skeletonOf`, on the rigs of the skeleton vectors (`fixtures/pose/skeleton-vectors.json`).
describe('showReaction with skeletonOf', () => {
    const vectors = JSON.parse(readFileSync(fileURLToPath(new URL('../../../fixtures/pose/skeleton-vectors.json', import.meta.url)), 'utf8')) as { models: Record<string, { rig: AvatarRig }> };
    const vrm1 = vectors.models.vrm1!.rig;
    // The VRM 1 rig with the bones that have no body: an upper chest and two shoulders.
    const shoulders: AvatarRig = {
        ...vrm1,
        modelPositions: { ...vrm1.modelPositions, upperChest: [0.025, 1.25, -0.03], leftShoulder: [0.09, 1.31, -0.03], rightShoulder: [-0.04, 1.32, -0.03] },
        restPositions: { ...vrm1.restPositions, upperChest: [0, 0.1, 0], leftShoulder: [0.065, 0.06, 0], rightShoulder: [-0.065, 0.07, 0] },
    };
    const RIGS: Record<string, AvatarRig> = { 'VRM 1': vrm1, 'VRM 0': vectors.models.vrm0!.rig, 'VRM 1 with shoulders': shoulders, 'no chest': vectors.models.chestless!.rig, 'VRM 0, no chest': vectors.models.chestless0!.rig };
    const transform: Transform = { position: [1, 0, 2], rotation: turn([0, 1, 0], 70), scale: [1.2, 1.2, 1.2] };
    const poseOf = (next: () => number, offsets: readonly string[]): AvatarPose => ({
        avatarId: 'hero', expressions: {},
        baseBones: { spine: { rotation: anyTurn(next, 30), space: 'normalized' }, leftUpperArm: { rotation: anyTurn(next, 60), space: 'normalized' } },
        bones: Object.fromEntries(['hips', 'chest', 'upperChest', 'neck', 'head', 'leftShoulder', 'leftUpperArm', 'leftLowerArm', 'rightUpperArm', 'rightHand', 'leftUpperLeg']
            .map(bone => [bone, { rotation: anyTurn(next, 60), space: 'normalized' as const }])),
        root: { position: [0.3, 0, -0.2], rotation: turn([0, 1, 0], 40) },
        ...(offsets.length ? { boneOffsets: Object.fromEntries(offsets.map(bone => [bone, anyTurn(next, 25)])) } : {}),
    });
    const prove = (rig: AvatarRig, pose: AvatarPose, next: () => number) => {
        const first = skeletonOf(pose, rig, transform);
        if (!first.ok) throw new Error(first.reason);
        const targets = first.skeleton.bones, bones = REACTING_BONES.filter(bone => targets[bone]);
        const deltas = Object.fromEntries(bones.map(bone => [bone, anyTurn(next, 3)]));
        const rotations = Object.fromEntries(bones.map(bone => [bone, normalize(multiplyQuat(deltas[bone]!, targets[bone]!.rotation))]));
        const before = structuredClone(pose);
        const shown = showReaction(calmState(bones), { targets, rotations, pose, steps: 1 });
        expect(pose).toEqual(before);
        expect(shown.pose).not.toBe(pose);
        expect({ ...shown.pose, boneOffsets: undefined }).toEqual({ ...pose, boneOffsets: undefined });
        const second = skeletonOf(shown.pose, rig, transform);
        if (!second.ok) throw new Error(second.reason);
        let worst = 0;
        for (const [bone, frame] of Object.entries(second.skeleton.bones)) {
            let above: string | undefined = bone;
            while (above !== undefined && !deltas[above]) above = HUMANOID_PARENTS[above];
            const expected = rotations[bone] ?? (above ? multiplyQuat(deltas[above]!, targets[bone]!.rotation) : targets[bone]!.rotation);
            worst = Math.max(worst, angleBetween(frame.rotation, expected));
        }
        return { worst, bones, pose: shown.pose, targets };
    };
    it.each(Object.keys(RIGS))('gives each reacting bone of the %s rig the rotation of its body within 0.01°, with the weight 1 and below the limits', name => {
        for (let seed = 1; seed <= 20; seed++) {
            const next = series(seed);
            const { worst, bones } = prove(RIGS[name]!, poseOf(next, []), next);
            expect(bones.length).toBe(RIGS[name]!.modelPositions!.chest ? 10 : 9);
            expect(worst).toBeLessThan(0.01);
        }
    });
    it.each(Object.keys(RIGS))('does that on the %s rig also when the pose that came in has bone offsets', name => {
        for (let seed = 21; seed <= 40; seed++) {
            const next = series(seed);
            expect(prove(RIGS[name]!, poseOf(next, ['spine', 'chest', 'head', 'leftUpperArm', 'rightHand', 'leftShoulder', 'hips']), next).worst).toBeLessThan(0.01);
        }
    });
    it('keeps the bones without a body on the turn of their nearest ancestor body: the shoulders and the upper chest', () => {
        const next = series(7);
        const { targets, bones } = prove(shoulders, poseOf(next, ['leftShoulder']), next);
        expect(Object.keys(targets)).toEqual(expect.arrayContaining(['upperChest', 'leftShoulder', 'rightShoulder']));
        expect(bones).not.toContain('leftShoulder');
    });
    it('writes the spine offset of a rig without a chest to the chest offset when the pose has one, because that offset acts last', () => {
        const next = series(3), rig = RIGS['no chest']!;
        const withChest = poseOf(next, ['spine', 'chest']), shown = prove(rig, withChest, next).pose;
        expect(shown.boneOffsets!.spine).toEqual(withChest.boneOffsets!.spine);
        expect(shown.boneOffsets!.chest).not.toEqual(withChest.boneOffsets!.chest);
        const withSpine = poseOf(next, ['spine']), other = prove(rig, withSpine, next).pose;
        expect(other.boneOffsets!.chest).toBeUndefined();
        expect(other.boneOffsets!.spine).not.toEqual(withSpine.boneOffsets!.spine);
    });
});

// R13, R15, R16: the shown offsets of a frame.
describe('showReaction', () => {
    const targets = Object.fromEntries(['hips', 'spine', 'chest', 'neck', 'head'].map(bone => [bone, { rotation: IDENTITY }]));
    const pose: AvatarPose = { avatarId: 'hero', bones: {}, expressions: {} };
    const show = (state: ReactionState, degrees: number, steps = 1) => showReaction(state, { targets, rotations: { head: turn([0, 0, 1], degrees) }, pose, steps });
    it('moves the shown offset by REACTION_MAX_STEP at most for each step of the frame', () => {
        const first = show(calmState(['head']), 20);
        expect(angleOf(first.state!.shown.head!)).toBeCloseTo(8, 9);
        expect(angleOf(first.pose.boneOffsets!.head!)).toBeCloseTo(8, 9);
        const second = show(first.state!, 20);
        expect(angleOf(second.state!.shown.head!)).toBeCloseTo(16, 9);
        expect(angleOf(show(second.state!, 20).state!.shown.head!)).toBeCloseTo(20, 9);
        expect(angleOf(show(calmState(['head']), 20, 2).state!.shown.head!)).toBeCloseTo(16, 9);
        expect(show(first.state!, 20, 0).state!.shown.head).toEqual(first.state!.shown.head);
    });
    it('limits the angle of the offset of a bone to its maximum, and multiplies it by the weight', () => {
        expect(angleOf(show(calmState(['head']), 60, 10).state!.shown.head!)).toBeCloseTo(45, 9);
        expect(angleOf(show(calmState(['head'], { weight: 0.5 }), 60, 10).state!.shown.head!)).toBeCloseTo(22.5, 9);
        const spine = showReaction(calmState(['spine']), { targets, rotations: { spine: turn([1, 0, 0], 50) }, pose, steps: 10 });
        expect(angleOf(spine.state!.shown.spine!)).toBeCloseTo(30, 9);
        closeTo(axisOf(spine.state!.shown.spine!), [1, 0, 0]);
    });
    it('gives the pose that came in, as the same object, while each body is on its target', () => {
        const still = show(calmState(['head']), 0);
        expect(still.pose).toBe(pose);
        expect(still.state).toEqual(calmState(['head']));
    });
    it('makes the character calm after the end only when each shown offset is zero', () => {
        const ended = calmState(['head'], { dynamic: false, weight: 0, target: 0, shown: { head: turn([0, 0, 1], 10) } });
        const first = show(ended, 30);
        expect(angleOf(first.state!.shown.head!)).toBeCloseTo(2, 9);
        expect(angleOf(first.pose.boneOffsets!.head!)).toBeCloseTo(2, 9);
        const second = show(first.state!, 30);
        expect(second.state).toBeNull();
        expect(second.pose).toBe(pose);
    });
});

// R6 and the Norms: the trigger rule.
describe('findHits', () => {
    const contact = (extra: Partial<ReactionContact> = {}): ReactionContact => ({ propId: 'ball', bodyId: 'hero:head', point: [0, 1.5, 0.1], normal: [0, 0, 1], impulse: 1, ...extra });
    const reacting = new Map([['hero:head', 'hero'], ['hero:leftHand', 'hero'], ['guest:head', 'guest']]);
    const toward = (speed: number, propId = 'ball') => new Map<string, Vec3>([[propId, [0, 0, -speed]]]);
    const hitsOf = (contacts: ReactionContact[], velocities = toward(3), states = new Map<string, ReactionState>()) => findHits(contacts, reacting, velocities, states, STEP);
    it('needs an impulse of REACTION_IMPULSE_MIN or more', () => {
        expect(hitsOf([contact({ impulse: 0.5 })])).toEqual([{ ...contact({ impulse: 0.5 }), entityId: 'hero' }]);
        expect(hitsOf([contact({ impulse: 0.499 })])).toEqual([]);
    });
    it('needs a prop that moved toward the body, along the normal, at REACTION_SPEED_MIN or more before the step', () => {
        expect(hitsOf([contact()], toward(1)).length).toBe(1);
        expect(hitsOf([contact()], toward(0.999))).toEqual([]);
        expect(hitsOf([contact()], toward(-3))).toEqual([]);
        expect(hitsOf([contact()], new Map<string, Vec3>([['ball', [5, 5, -0.5]]]))).toEqual([]);
        expect(hitsOf([contact({ normal: unit([1, 0, 1]) })], new Map<string, Vec3>([['ball', [-1, 0, -1]]])).length).toBe(1);
        expect(hitsOf([contact()], toward(3, 'crate'))).toEqual([]);
    });
    it('takes the contacts of one prop on one character together: the sum of the impulses, and the body and the point of the largest', () => {
        const hand = contact({ bodyId: 'hero:leftHand', point: [0.6, 1.3, 0], normal: [0, 1, 0], impulse: 0.2 });
        expect(hitsOf([hand, contact({ impulse: 0.3 })])).toEqual([{ ...contact({ impulse: 0.5 }), entityId: 'hero' }]);
        expect(hitsOf([contact({ impulse: 0.3 }), hand])).toEqual([{ ...contact({ impulse: 0.5 }), entityId: 'hero' }]);
        expect(hitsOf([contact({ impulse: 0.3 }), contact({ bodyId: 'guest:head', impulse: 0.3 })])).toEqual([]);
        const two = hitsOf([contact(), contact({ bodyId: 'guest:head' }), contact({ propId: 'crate' })], new Map<string, Vec3>([['ball', [0, 0, -3]], ['crate', [0, 0, -3]]]));
        expect(two.map(hit => [hit.propId, hit.entityId])).toEqual([['ball', 'hero'], ['ball', 'guest'], ['crate', 'hero']]);
    });
    it('does not count a contact on a body that does not react (V1), or on a character whose bodies are not in the list', () => {
        expect(hitsOf([contact({ bodyId: 'hero:leftFoot' })])).toEqual([]);
        expect(hitsOf([contact({ impulse: 0.3 }), contact({ bodyId: 'hero:leftFoot', impulse: 0.3 })])).toEqual([]);
    });
    it('gives one hit of a prop on a character in REACTION_REHIT_SECONDS', () => {
        const states = (steps: Record<string, number>) => new Map([['hero', calmState(['head'], { hits: steps })]]);
        expect(REACTION_REHIT_SECONDS / STEP).toBeCloseTo(12, 9);
        expect(hitsOf([contact()], toward(3), states({ ball: 11 }))).toEqual([]);
        expect(hitsOf([contact()], toward(3), states({ ball: 12 })).length).toBe(1);
        expect(hitsOf([contact()], toward(3), states({ crate: 0 })).length).toBe(1);
        expect(hitsOf([contact({ bodyId: 'guest:head' })], toward(3), states({ ball: 0 })).length).toBe(1);
    });
    it('counts the hits of a prop whose ID is a member name of an object as it counts each other prop', () => {
        const states = (steps: Record<string, number>) => new Map([['hero', calmState(['head'], { hits: steps })]]);
        for (const propId of ['constructor', 'toString', 'hasOwnProperty', '__proto__']) {
            const one = [contact({ propId })];
            expect(hitsOf(one, toward(3, propId), states({})).length).toBe(1);
            expect(hitsOf(one, toward(3, propId), states({ ball: 0 })).length).toBe(1);
            expect(hitsOf(one, toward(3, propId), states(Object.fromEntries([[propId, 11]])))).toEqual([]);
            expect(hitsOf(one, toward(3, propId), states(Object.fromEntries([[propId, 12]]))).length).toBe(1);
        }
    });
});

// A character with a hips body, 7 reacting bodies, and a leg body. The upper chest and the left shoulder have no body.
const BODIES: CharacterBody[] = ['hips', 'spine', 'chest', 'neck', 'head', 'leftUpperArm', 'leftLowerArm', 'leftHand', 'leftUpperLeg'].map(bone => ({ id: `hero:${bone}`, bone, offset: bone === 'head' ? [0, 0.1, 0] : [0, 0, 0] }));
const TARGETS: Record<string, Place> = Object.fromEntries(Object.entries({
    hips: [0, 1, 0], spine: [0, 1.1, 0], chest: [0, 1.25, 0], neck: [0, 1.45, 0], head: [0, 1.55, 0], leftUpperArm: [0.2, 1.4, 0], leftLowerArm: [0.45, 1.4, 0], leftHand: [0.7, 1.4, 0], leftUpperLeg: [0.1, 0.9, 0],
} as Record<string, Vec3>).map(([bone, position]) => [bone, { position, rotation: IDENTITY }]));
const REACTING = ['spine', 'chest', 'neck', 'head', 'leftUpperArm', 'leftLowerArm', 'leftHand'];
const HIT: ReactionHit = { entityId: 'hero', propId: 'ball', bodyId: 'hero:head', point: [0, 1.65, 0.1], normal: [0, 0, 1], impulse: 1 };
const HEAD_MASS = 5;
const hit = (state: ReactionState | null, extra: Partial<Parameters<typeof hitReaction>[1]> = {}) =>
    hitReaction(state, { hit: HIT, reaction: 1, body: { ...TARGETS.head!, mass: HEAD_MASS }, bodies: BODIES, before: TARGETS, targets: TARGETS, stepSeconds: STEP, ...extra });
const inputOf = (state: ReactionState, moved: Record<string, Partial<Place & Motion>> = {}): StepInput['bodies'] =>
    Object.fromEntries(state.bodies.map(({ id, bone }) => [id, { state: { ...TARGETS[bone]!, ...REST, ...moved[bone] }, target: TARGETS[bone]!, next: TARGETS[bone]! }]));
const step = (state: ReactionState, moved: Record<string, Partial<Place & Motion>> = {}, reaction = 1) => stepReaction(state, { bodies: inputOf(state, moved), targets: TARGETS, reaction, stepSeconds: STEP });
const steps = (state: ReactionState, count: number, moved: Record<string, Partial<Place & Motion>> = {}) => { for (let index = 0; index < count; index++) state = step(state, moved).state; return state; };
const AWAY = { head: { rotation: turn([1, 0, 0], 5) } };
const kinds = (commands: readonly ReactionCommand[]) => commands.map(command => command.kind);

// R8.
describe('reactionJoints', () => {
    it('joins each reacting body to the body of its nearest ancestor bone that has a body, with the child anchor at the child origin', () => {
        const joints = reactionJoints(BODIES, TARGETS);
        expect(joints.map(joint => [joint.child, joint.parent])).toEqual([
            ['hero:spine', 'hero:hips'], ['hero:chest', 'hero:spine'], ['hero:neck', 'hero:chest'], ['hero:head', 'hero:neck'],
            ['hero:leftUpperArm', 'hero:chest'], ['hero:leftLowerArm', 'hero:leftUpperArm'], ['hero:leftHand', 'hero:leftLowerArm'],
        ]);
        for (const joint of joints) expect(joint.childAnchor).toEqual([0, 0, 0]);
        closeTo(joints[2]!.parentAnchor, [0, 0.2, 0]);
        closeTo(joints[4]!.parentAnchor, [0.2, 0.15, 0]);
    });
    it('gives the parent anchor in the frame of the parent body', () => {
        const turned = { ...TARGETS, chest: { position: TARGETS.chest!.position, rotation: turn([0, 0, 1], 90) } };
        closeTo(reactionJoints(BODIES, turned).find(joint => joint.child === 'hero:neck')!.parentAnchor, [0.2, 0, 0]);
    });
    it('joins the neck and an upper arm to the spine on a character without a chest body', () => {
        const joints = reactionJoints(BODIES.filter(body => body.bone !== 'chest'), TARGETS);
        expect(joints.filter(joint => joint.parent === 'hero:spine').map(joint => joint.child)).toEqual(['hero:neck', 'hero:leftUpperArm']);
    });
    it('gives the joints of each character whose bodies are dynamic', () => {
        const { state } = hit(null);
        expect(jointsOf([state, null, undefined, { ...state, dynamic: false }])).toEqual(state.joints);
    });    // V4. The left shoulder has no body: when it goes up, the arm moves with it in the frame of the chest.
    const shrug = (up: number): Record<string, Place> => ({
        ...TARGETS, ...Object.fromEntries(['leftUpperArm', 'leftLowerArm', 'leftHand'].map(bone => [bone, { ...TARGETS[bone]!, position: TARGETS[bone]!.position.map((value, axis) => axis === 1 ? value + up : value) as Vec3 }])),
    });
    it('followJoints moves the anchor of a joint to the origin of its child target, and keeps each other joint', () => {
        const joints = reactionJoints(BODIES, TARGETS), next = followJoints(joints, shrug(0.05));
        closeTo(next[4]!.parentAnchor, [0.2, 0.2, 0]);
        expect(next[4]).toMatchObject({ parent: 'hero:chest', child: 'hero:leftUpperArm', childAnchor: [0, 0, 0] });
        next.forEach((joint, index) => { if (index !== 4) expect(joint).toBe(joints[index]); });
        // The list that came in does not change.
        closeTo(joints[4]!.parentAnchor, [0.2, 0.15, 0]);
    });
    it('followJoints gives the list that came in when no anchor is more than REACTION_ANCHOR_STEP from its place', () => {
        const joints = reactionJoints(BODIES, TARGETS);
        expect(followJoints(joints, TARGETS)).toBe(joints);
        expect(followJoints(joints, shrug(REACTION_ANCHOR_STEP / 2))).toBe(joints);
        expect(followJoints(joints, shrug(REACTION_ANCHOR_STEP * 2))).not.toBe(joints);
        // A character that moves as one part keeps its anchors: an anchor is in the frame of the parent target.
        const quarter = turn([0, 1, 0], 90);
        const moved = Object.fromEntries(Object.entries(TARGETS).map(([bone, { position: [x, y, z] }]) => [bone, { position: [z + 3, y, -x] as Vec3, rotation: quarter }]));
        expect(followJoints(joints, moved)).toBe(joints);
        // A bone without a target keeps its joint.
        expect(followJoints(joints, { hips: TARGETS.hips! })).toBe(joints);
    });
    it('stepReaction gives the joints the anchors of the targets at the end of the step, and asks for the joint list only then', () => {
        const { state } = hit(null);
        const stay = step(state);
        expect(stay.joints).toBe(false);
        expect(stay.state.joints).toBe(state.joints);
        const result = stepReaction(stay.state, { bodies: inputOf(stay.state), targets: shrug(0.05), reaction: 1, stepSeconds: STEP });
        expect(result.joints).toBe(true);
        closeTo(jointsOf([result.state])[4]!.parentAnchor, [0.2, 0.2, 0]);
        // The next step with the same targets has no new anchor.
        expect(stepReaction(result.state, { bodies: inputOf(result.state), targets: shrug(0.05), reaction: 1, stepSeconds: STEP }).joints).toBe(false);
    });
});

// R9 and the Norms: the maximum and the parts of the impulse.
describe('the impulse of a hit', () => {
    it('is the contact impulse times the gain and the reaction setting, against the normal', () => {
        closeTo(hitImpulse({ normal: [0, 0, 1], impulse: 1 }, HEAD_MASS, 1), [0, 0, -REACTION_GAIN]);
        closeTo(hitImpulse({ normal: [0, 0, 1], impulse: 1 }, HEAD_MASS, 0.5), [0, 0, -1]);
        closeTo(hitImpulse({ normal: unit([1, 1, 0]), impulse: 1 }, HEAD_MASS, 2), times(unit([1, 1, 0]), -4));
    });
    it('is the mass of the body times REACTION_SPEED_MAX times the reaction setting at most', () => {
        closeTo(hitImpulse({ normal: [0, 0, 1], impulse: 4.99 }, HEAD_MASS, 1), [0, 0, -9.98]);
        closeTo(hitImpulse({ normal: [0, 0, 1], impulse: 5.01 }, HEAD_MASS, 1), [0, 0, -HEAD_MASS * REACTION_SPEED_MAX]);
        closeTo(hitImpulse({ normal: [0, 0, 1], impulse: 30000 }, HEAD_MASS, 0.5), [0, 0, -5]);
        closeTo(hitImpulse({ normal: [0, 0, 1], impulse: 30000 }, HEAD_MASS, 2), [0, 0, -20]);
    });
    it('goes to the body in REACTION_IMPULSE_STEPS equal parts, one in each step, each after the pose spring of that step', () => {
        let state = hit(null).state;
        for (let index = 0; index < REACTION_IMPULSE_STEPS; index++) {
            const result = step(state);
            expect(kinds(result.commands)).toEqual([...REACTING.map(() => 'setVelocity'), 'applyImpulse']);
            expect(result.commands.at(-1)).toEqual({ kind: 'applyImpulse', id: 'hero:head', impulse: [0, 0, -REACTION_GAIN / REACTION_IMPULSE_STEPS], point: HIT.point });
            state = result.state;
        }
        expect(kinds(step(state).commands)).toEqual(REACTING.map(() => 'setVelocity'));
    });
    it('moves the point of a later part with the body', () => {
        const { state } = step(hit(null).state);
        const moved = step(state, { head: { position: [1, 1.55, 0], rotation: turn([0, 1, 0], 90) } }).commands.at(-1)!;
        expect(moved.kind).toBe('applyImpulse');
        // The point was 0.1 m above and 0.1 m in front of the head bone. A quarter turn about Y puts the front at +X.
        closeTo((moved as Extract<ReactionCommand, { kind: 'applyImpulse' }>).point, [1.1, 1.65, 0]);
    });
});

// R7, R10, R14 to R17 and the Norms: each state change.
describe('the states of a reaction', () => {
    it('starts a reaction on a calm character: each reacting body becomes dynamic with gravity scale 0, at the velocity of its tracked motion (R7)', () => {
        const before = { ...TARGETS, head: { position: [-0.01, 1.55, 0] as Vec3, rotation: turn([0, 0, 1], -3) } };
        const { state, commands, joints } = hit(null, { before });
        expect(state.bodies.map(body => body.bone)).toEqual(REACTING);
        expect(state).toMatchObject({ dynamic: true, weight: 1, target: 1, sinceHit: 0, close: 0, shown: {}, hits: { ball: 0 }, joints: reactionJoints(BODIES, TARGETS) });
        expect(joints).toBe(true);
        expect(kinds(commands)).toEqual(REACTING.flatMap(() => ['setKind', 'setVelocity']));
        expect(commands[0]).toEqual({ kind: 'setKind', id: 'hero:spine', bodyKind: 'dynamic', gravityScale: 0 });
        expect(commands[1]).toEqual({ kind: 'setVelocity', id: 'hero:spine', linear: [0, 0, 0], angular: [0, 0, 0] });
        // The head: the linear velocity is that of its centre of mass, 0.1 m above the bone.
        const head = commands[7] as Extract<ReactionCommand, { kind: 'setVelocity' }>;
        expect(head.id).toBe('hero:head');
        closeTo(head.angular, [0, 0, 3 * RADIANS * 60]);
        closeTo(head.linear, [(0.01 - 0.1 * Math.sin(3 * RADIANS)) * 60, (0.1 - 0.1 * Math.cos(3 * RADIANS)) * 60, 0]);
    });
    it('keeps one impulse part of the hit, with the contact point in the frame of the hit body', () => {
        const { state } = hit(null, { body: { position: [0, 1.55, 0], rotation: turn([0, 1, 0], 90), mass: HEAD_MASS } });
        expect(state.parts.length).toBe(1);
        expect(state.parts[0]).toMatchObject({ id: 'hero:head', left: REACTION_IMPULSE_STEPS });
        closeTo(state.parts[0]!.impulse, [0, 0, -REACTION_GAIN / REACTION_IMPULSE_STEPS]);
        closeTo(state.parts[0]!.local, [-0.1, 0.1, 0]);
    });
    it('adds a hit to a reaction: the impulse, the weight target 1, and a new time limit (R10)', () => {
        const fading = steps(hit(null).state, REACTION_END_TICKS + 3);
        expect(fading).toMatchObject({ target: 0, dynamic: true });
        expect(fading.weight).toBeCloseTo(1 - 4 / 12, 9);
        const again = hit(fading, { hit: { ...HIT, propId: 'crate' } });
        expect(again.commands).toEqual([]);
        expect(again.joints).toBe(false);
        expect(again.state).toMatchObject({ target: 1, sinceHit: 0, close: 0, dynamic: true, weight: fading.weight, hits: { crate: 0 } });
        expect(again.state.parts.length).toBe(1);
        expect(step(again.state, AWAY).state.weight).toBeCloseTo(1 - 3 / 12, 9);
        expect(steps(again.state, 4, AWAY).weight).toBe(1);
        expect(hit(steps(hit(null).state, 2), { hit: { ...HIT, propId: 'crate' } }).state.parts.map(part => part.left)).toEqual([2, 4]);
    });
    it('sets the weight target to 0 when each body was near its target for REACTION_END_TICKS steps (R14)', () => {
        const state = hit(null).state;
        expect(steps(state, REACTION_END_TICKS - 1)).toMatchObject({ target: 1, weight: 1, close: REACTION_END_TICKS - 1 });
        expect(steps(state, REACTION_END_TICKS)).toMatchObject({ target: 0, close: REACTION_END_TICKS });
        const late = steps(step(steps(state, 5), AWAY).state, REACTION_END_TICKS - 1);
        expect(late).toMatchObject({ target: 1, close: REACTION_END_TICKS - 1 });
        expect(step(late).state.target).toBe(0);
    });
    it('reads a body as near at REACTION_END_ANGLE and REACTION_END_DISTANCE, and as not near above them', () => {
        const state = hit(null).state;
        const turned = (degrees: number) => step(state, { head: { rotation: turn([1, 0, 0], degrees) } }).state.close;
        const moved = (metres: number) => step(state, { leftHand: { position: [0.7 + metres, 1.4, 0] } }).state.close;
        expect([turned(0.99), turned(1.01), moved(0.0099), moved(0.0101)]).toEqual([1, 0, 1, 0]);
    });
    it('sets the weight target to 0 when REACTION_MAX_SECONDS passed since the last hit (R14)', () => {
        const limit = REACTION_MAX_SECONDS / STEP;
        expect(limit).toBeCloseTo(30, 9);
        const state = hit(null).state;
        expect(steps(state, 30, AWAY)).toMatchObject({ target: 1, weight: 1, sinceHit: 30, close: 0 });
        expect(steps(state, 31, AWAY)).toMatchObject({ target: 0, sinceHit: 31 });
        // V5: the time counts from the last hit.
        expect(steps(hit(steps(state, 20, AWAY)).state, 30, AWAY).target).toBe(1);
    });
    it('moves the weight to its target at the rate 1 / REACTION_FADE_SECONDS, and ends the reaction at the weight 0 (R15)', () => {
        expect(REACTION_FADE_SECONDS / STEP).toBeCloseTo(12, 9);
        let state = steps(hit(null).state, 30, AWAY);
        const weights: number[] = [];
        for (let index = 0; index < 11; index++) {
            const result = step(state, AWAY);
            expect(kinds(result.commands)).toEqual(REACTING.map(() => 'setVelocity'));
            expect(result.joints).toBe(false);
            state = result.state;
            weights.push(state.weight);
        }
        closeTo(weights, Array.from({ length: 11 }, (_, index) => (11 - index) / 12));
        const end = step(state, AWAY);
        expect(end.state).toMatchObject({ dynamic: false, weight: 0, target: 0, parts: [] });
        expect(end.joints).toBe(true);
        expect(end.commands).toEqual(REACTING.flatMap(bone => [{ kind: 'setKind', id: `hero:${bone}`, bodyKind: 'kinematic', gravityScale: 1 }, { kind: 'place', id: `hero:${bone}`, ...TARGETS[bone]! }]));
        expect(jointsOf([end.state])).toEqual([]);
        expect(step(end.state)).toEqual({ state: end.state, commands: [], joints: false });
    });
    it('starts again from an end that left a shown offset, and keeps that offset', () => {
        const shown = { head: turn([0, 0, 1], 20) };
        const again = hit(calmState(['head'], { dynamic: false, weight: 0, target: 0, shown }));
        expect(again.state).toMatchObject({ dynamic: true, weight: 1, target: 1, shown });
        expect(again.joints).toBe(true);
        expect(kinds(again.commands)).toEqual(REACTING.flatMap(() => ['setKind', 'setVelocity']));
    });
    it('makes a character calm at once (R17): the bodies become kinematic at their targets', () => {
        const state = hit(null).state;
        expect(endReaction(state, TARGETS)).toEqual(REACTING.flatMap(bone => [{ kind: 'setKind', id: `hero:${bone}`, bodyKind: 'kinematic', gravityScale: 1 }, { kind: 'place', id: `hero:${bone}`, ...TARGETS[bone]! }]));
        expect(endReaction({ ...state, dynamic: false }, TARGETS)).toEqual([]);
        // A body without a target only changes its kind.
        expect(kinds(endReaction(state, { head: TARGETS.head! }))).toEqual([...REACTING.slice(0, 3).map(() => 'setKind'), 'setKind', 'place', ...REACTING.slice(4).map(() => 'setKind')]);
    });
    it('sets the weight target to 0 when the reaction setting is 0 (V3)', () => {
        const state = hit(null).state;
        expect(step(state, AWAY, 0).state).toMatchObject({ target: 0, dynamic: true });
        expect(step(state, AWAY, 0).state.weight).toBeCloseTo(11 / 12, 9);
    });
    it('counts the steps since the hit of each prop, and drops the count after REACTION_REHIT_SECONDS', () => {
        const state = hit(null).state;
        expect(steps(state, 11, AWAY).hits).toEqual({ ball: 11 });
        expect(steps(state, 12, AWAY).hits).toEqual({});
    });
    it('gives each reacting body the velocities of the pose spring at its centre of mass (R11)', () => {
        const state = hit(null).state;
        const next = { position: [0.01, 1.55, 0] as Vec3, rotation: turn([0, 0, 1], -3) };
        const bodies = { ...inputOf(state), 'hero:head': { state: { ...TARGETS.head!, ...REST }, target: TARGETS.head!, next } };
        const head = stepReaction(state, { bodies, targets: TARGETS, reaction: 1, stepSeconds: STEP }).commands.find(command => command.id === 'hero:head') as Extract<ReactionCommand, { kind: 'setVelocity' }>;
        const centre = (place: Place): Place => ({ ...place, position: add(place.position, [-0.1 * Math.sin(angleOf(place.rotation) * -RADIANS), 0.1 * Math.cos(angleOf(place.rotation) * RADIANS), 0]) });
        const expected = springStep({ ...centre(TARGETS.head!), ...REST }, centre(TARGETS.head!), trackedMotion(centre(TARGETS.head!), centre(next), STEP), STEP);
        closeTo(head.linear, expected.linear);
        closeTo(head.angular, expected.angular);
        expect(head.linear[0]).toBeCloseTo((0.01 + 0.1 * Math.sin(3 * RADIANS)) * 60 * 2 * REACTION_SPRING * STEP, 9);
    });
    it('applies the commands to the world in their order', () => {
        const calls: unknown[][] = [];
        const world = { setKind: (...values: unknown[]) => calls.push(['setKind', ...values]), setVelocity: (...values: unknown[]) => calls.push(['setVelocity', ...values]), applyImpulse: (...values: unknown[]) => calls.push(['applyImpulse', ...values]), place: (...values: unknown[]) => calls.push(['place', ...values]) };
        runCommands(world, [
            { kind: 'setKind', id: 'a', bodyKind: 'dynamic', gravityScale: 0 }, { kind: 'setVelocity', id: 'a', linear: [1, 2, 3], angular: [4, 5, 6] },
            { kind: 'applyImpulse', id: 'a', impulse: [0, 0, 1], point: [1, 1, 1] }, { kind: 'place', id: 'a', position: [7, 8, 9], rotation: IDENTITY },
        ]);
        expect(calls).toEqual([['setKind', 'a', 'dynamic', 0], ['setVelocity', 'a', [1, 2, 3], [4, 5, 6]], ['applyImpulse', 'a', [0, 0, 1], [1, 1, 1]], ['place', 'a', [7, 8, 9], IDENTITY]]);
    });
});
