import {buildPose, osc, staticPose, type ArmSpec, type PoseEvaluator} from './helpers';

export type LayerPoseId =
  | 'layerLaughDown'
  | 'layerLaughUp'
  | 'layerLookAway'
  | 'layerLookAwayAngry'
  | 'layerNodOnce'
  | 'layerNodTwice'
  | 'layerShakeBody'
  | 'layerShakeHead'
  | 'layerSurprise'
  | 'layerSwingBody'
  | 'layerTiltNeck'
  | 'layerTurnLeft'
  | 'layerTurnRight';

// Relaxed arms included so layer poses look natural when selected as Idle or unmasked;
// overlay masking (`defaultMask: ['head', 'body']`) cleanly strips them when layered over an idle.
const RELAXED_ARM: ArmSpec = {down: 74, fwd: 6, across: 2, twist: 8, elbow: 16, fingers: 'idle'};

export const LAYER_POSES: Record<LayerPoseId, PoseEvaluator> = {
  // 1. Laugh Down: chuckling forward with head pitched slightly down and bouncing chest/shoulders
  layerLaughDown: (elapsedMs, speed) => {
    const b = osc(elapsedMs, speed, 420);
    return buildPose({
      spine: [7 + b * 3, 0, 0],
      chest: [7 + b * 3.5, 0, 0],
      neck: [5 + b * 2, 0, 0],
      head: [9 + b * 3, 0, 0],
      leftArm: {shUp: 6 + b * 4, down: 72, fwd: 10, elbow: 22, fingers: 'idle'},
      rightArm: {shUp: 6 + b * 4, down: 72, fwd: 10, elbow: 22, fingers: 'idle'},
    });
  },

  // 2. Laugh Up: hearty laugh leaning slightly back with head tilted up and rhythmic shoulder shake
  layerLaughUp: (elapsedMs, speed) => {
    const b = osc(elapsedMs, speed, 420);
    return buildPose({
      spine: [-4 + b * 2.5, 0, 0],
      chest: [-4 + b * 3, 0, 0],
      neck: [-4 + b * 2, 0, 0],
      head: [-8 + b * 2.5, 0, 0],
      leftArm: {shUp: 8 + b * 4, down: 70, fwd: 6, elbow: 20, fingers: 'idle'},
      rightArm: {shUp: 8 + b * 4, down: 70, fwd: 6, elbow: 20, fingers: 'idle'},
    });
  },

  // 3. Look Away: shy/casual glance away to the side
  layerLookAway: staticPose({
    spine: [0, -6, 0],
    chest: [0, -8, 0],
    neck: [2, -14, 0],
    head: [4, -22, 4],
    leftArm: RELAXED_ARM,
    rightArm: RELAXED_ARM,
  }),

  // 4. Look Away Angry: haughty head turn away with chin slightly up
  layerLookAwayAngry: staticPose({
    spine: [-2, -8, 0],
    chest: [-4, -10, 0],
    neck: [-2, -16, -2],
    head: [-6, -26, -6],
    leftArm: RELAXED_ARM,
    rightArm: RELAXED_ARM,
  }),

  // 5. Nod Once: smooth single affirmative nod cycle
  layerNodOnce: (elapsedMs, speed) => {
    const t = ((elapsedMs * speed) % 1200) / 1200;
    const pulse = t < 0.5 ? Math.sin(t * 2 * Math.PI) : 0;
    return buildPose({
      chest: [pulse * 4, 0, 0],
      neck: [pulse * 8, 0, 0],
      head: [pulse * 18, 0, 0],
      leftArm: RELAXED_ARM,
      rightArm: RELAXED_ARM,
    });
  },

  // 6. Nod Twice: quick double affirmative nod cycle
  layerNodTwice: (elapsedMs, speed) => {
    const t = ((elapsedMs * speed) % 1400) / 1400;
    const pulse = t < 0.7 ? Math.max(0, Math.sin(t * (2 / 0.7) * 2 * Math.PI)) : 0;
    return buildPose({
      chest: [pulse * 3, 0, 0],
      neck: [pulse * 7, 0, 0],
      head: [pulse * 16, 0, 0],
      leftArm: RELAXED_ARM,
      rightArm: RELAXED_ARM,
    });
  },

  // 7. Shake Body: quick shudder / shiver across shoulders and torso
  layerShakeBody: (elapsedMs, speed) => {
    const s = osc(elapsedMs, speed, 280);
    return buildPose({
      spine: [2, s * 5, s * 3],
      chest: [3, s * 7, s * 4],
      neck: [2, -s * 4, -s * 2],
      head: [4, -s * 5, -s * 3],
      leftArm: {shUp: 8, down: 72, fwd: 10, across: 6, elbow: 24, fingers: 'idle'},
      rightArm: {shUp: 8, down: 72, fwd: 10, across: 6, elbow: 24, fingers: 'idle'},
    });
  },

  // 8. Shake Head: clear "no" head shake side to side
  layerShakeHead: (elapsedMs, speed) => {
    const s = osc(elapsedMs, speed, 700);
    return buildPose({
      neck: [0, s * 10, 0],
      head: [0, s * 22, -s * 3],
      leftArm: RELAXED_ARM,
      rightArm: RELAXED_ARM,
    });
  },

  // 9. Surprise: startled jolt back with raised shoulders and slight crouch
  layerSurprise: (elapsedMs, speed) => {
    const t = ((elapsedMs * speed) % 1400) / 1400;
    const jolt = Math.exp(-t * 4) * Math.sin(Math.min(1, t * 4) * Math.PI * 0.5);
    const amp = 0.4 + 0.6 * jolt;
    return buildPose({
      hips: [0, 0, 0],
      hipsPos: [0, -0.05 * amp, -0.02 * amp],
      spine: [-6 * amp, 0, 0],
      chest: [-8 * amp, 0, 0],
      head: [-6 * amp, 0, 0],
      leftArm: {shUp: 14 * amp, down: 60, fwd: 18, across: 8, twist: -30, elbow: 62, fingers: 'splayedOut'},
      rightArm: {shUp: 14 * amp, down: 60, fwd: 18, across: 8, twist: -30, elbow: 62, fingers: 'splayedOut'},
    });
  },

  // 10. Swing Body: happy rhythmic side-to-side torso & shoulder sway
  layerSwingBody: (elapsedMs, speed) => {
    const s = osc(elapsedMs, speed, 1600);
    return buildPose({
      spine: [0, s * 6, s * 7],
      chest: [0, s * 8, s * 8],
      neck: [0, -s * 3, -s * 4],
      head: [0, -s * 4, -s * 6],
      leftArm: {down: 70, fwd: 8 + s * 6, across: 2, elbow: 18, fingers: 'idle'},
      rightArm: {down: 70, fwd: 8 - s * 6, across: 2, elbow: 18, fingers: 'idle'},
    });
  },

  // 11. Tilt Neck: cute inquisitive head tilt
  layerTiltNeck: staticPose({
    neck: [2, 0, -10],
    head: [4, 2, -18],
    leftArm: RELAXED_ARM,
    rightArm: RELAXED_ARM,
  }),

  // 12. Turn Left: turn upper body and head to character's left (+Y)
  layerTurnLeft: staticPose({
    spine: [0, 12, 0],
    chest: [0, 14, 0],
    neck: [0, 14, 0],
    head: [0, 18, 0],
    leftArm: RELAXED_ARM,
    rightArm: RELAXED_ARM,
  }),

  // 13. Turn Right: turn upper body and head to character's right (-Y)
  layerTurnRight: staticPose({
    spine: [0, -12, 0],
    chest: [0, -14, 0],
    neck: [0, -14, 0],
    head: [0, -18, 0],
    leftArm: RELAXED_ARM,
    rightArm: RELAXED_ARM,
  }),
};
