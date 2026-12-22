import {buildPose, osc, type PoseEvaluator} from './helpers';

export type EmotePoseId =
  | 'emoteCat'
  | 'emoteCute'
  | 'emoteEnergetic'
  | 'emotePointFinger'
  | 'emoteRun'
  | 'emoteWalk'
  | 'emoteWaveArm'
  | 'emoteWaveHand'
  | 'emoteWaveHands'
  | 'emoteWhat';

export const EMOTE_POSES: Record<EmotePoseId, PoseEvaluator> = {
  // 1. Cat Emote: bouncy playful paw-waving cat stance with right leg lifted behind
  emoteCat: (elapsedMs, speed) => {
    const w = osc(elapsedMs, speed, 700);
    return buildPose({
      hips: [0, -18, 4 + w * 2],
      hipsPos: [0, Math.abs(w) * 0.015, 0],
      spine: [4, 10, -4],
      chest: [4, 12, -4],
      head: [4, -4, -10 + w * 4],
      leftArm: {shUp: 4, shFwd: 8, down: 56 + w * 6, fwd: 32, across: 24, twist: -36, elbow: 116 - w * 8, forearmTwist: 10, hand: [0, 0, 38 + w * 10], fingers: 'scratch'},
      rightArm: {shUp: 4, shFwd: 8, down: 56 - w * 6, fwd: 32, across: 24, twist: -36, elbow: 116 + w * 8, forearmTwist: 10, hand: [0, 0, 38 - w * 10], fingers: 'scratch'},
      leftLeg: {fwd: 2, spread: 2, turnout: 6, knee: 6},
      rightLeg: {fwd: -18, spread: 4, turnout: 10, knee: 96 + w * 6, footPitch: 38},
    });
  },

  // 2. Cute Emote: cheerful open-armed swaying cute gesture
  emoteCute: (elapsedMs, speed) => {
    const s = osc(elapsedMs, speed, 1000);
    return buildPose({
      hips: [0, 0, s * 4],
      spine: [2, 0, -s * 3],
      chest: [2, 0, -s * 3],
      head: [2, 0, -8 + s * 6],
      leftArm: {down: 44 + s * 6, fwd: 18, across: -4, twist: -14, elbow: 38, forearmTwist: -18, hand: [0, -10, -24 + s * 8], fingers: 'splayedOut'},
      rightArm: {down: 44 - s * 6, fwd: 18, across: -4, twist: -14, elbow: 38, forearmTwist: -18, hand: [0, -10, -24 - s * 8], fingers: 'splayedOut'},
      leftLeg: {fwd: 0, spread: 5, turnout: -2, knee: 4},
      rightLeg: {fwd: 0, spread: 5, turnout: -2, knee: 4},
    });
  },

  // 3. Energetic: pumping right fist high into the air with happy bounce!
  emoteEnergetic: (elapsedMs, speed) => {
    const p = osc(elapsedMs, speed, 650);
    return buildPose({
      hips: [0, -8, 3],
      hipsPos: [0, Math.max(0, p) * 0.03, 0],
      spine: [-4, 6, -4],
      chest: [-4, 4, -4],
      head: [-6, 0, -6 + p * 3],
      leftArm: {down: 54, fwd: 20, across: 18, twist: -30, elbow: 90, fingers: 'fist'},
      rightArm: {shUp: 16 + p * 4, down: -68 + p * 12, fwd: 18, across: 10, twist: -40, elbow: 22 - p * 12, forearmTwist: -20, fingers: 'fist'},
      leftLeg: {fwd: 0, spread: 14, turnout: 8, knee: 4 + Math.max(0, -p) * 8, footRoll: 12},
      rightLeg: {fwd: 0, spread: 14, turnout: 8, knee: 4 + Math.max(0, -p) * 8, footRoll: 12},
    });
  },

  // 4. Point Finger Emote: energetic pointing forward at camera with slight emphasis bob
  emotePointFinger: (elapsedMs, speed) => {
    const b = osc(elapsedMs, speed, 750);
    return buildPose({
      hips: [0, 10, 0],
      spine: [2 + b * 2, -8, 0],
      chest: [2 + b * 2, -8, 0],
      head: [0, 6, -3],
      leftArm: {down: 48, fwd: 4, across: -8, twist: 50, elbow: 100, fingers: 'fist'},
      rightArm: {shUp: 4, shFwd: 8 + b * 4, down: 4 - b * 4, fwd: 10, across: 78, twist: -10, elbow: 12 - b * 6, forearmTwist: 20, fingers: 'point1'},
      leftLeg: {fwd: 0, spread: 14, turnout: 8, knee: 4, footRoll: 12},
      rightLeg: {fwd: 0, spread: 14, turnout: 8, knee: 4, footRoll: 12},
    });
  },

  // 5. Run: energetic in-place running cycle with opposite arm/leg swing and bounce
  emoteRun: (elapsedMs, speed) => {
    const c = osc(elapsedMs, speed, 680);
    const s = osc(elapsedMs, speed, 680, Math.PI * 0.5);
    const lFwd = c * 42;
    const rFwd = -c * 42;
    const lKnee = Math.max(12, 54 - s * 42);
    const rKnee = Math.max(12, 54 + s * 42);
    return buildPose({
      hips: [10, -c * 8, 0],
      hipsPos: [0, -0.06 + Math.abs(c) * 0.04, 0],
      spine: [8, c * 8, 0],
      chest: [6, c * 8, 0],
      head: [-10, -c * 6, 0],
      leftArm: {shUp: 4, down: 68, fwd: -c * 40 + 10, across: 8, twist: 8, elbow: 96, forearmTwist: -8, fingers: 'fist'},
      rightArm: {shUp: 4, down: 68, fwd: c * 40 + 10, across: 8, twist: 8, elbow: 96, forearmTwist: -8, fingers: 'fist'},
      leftLeg: {fwd: lFwd, spread: 3, knee: lKnee, footPitch: Math.max(-10, -c * 20)},
      rightLeg: {fwd: rFwd, spread: 3, knee: rKnee, footPitch: Math.max(-10, c * 20)},
    });
  },

  // 6. Walk: natural in-place walking cycle with opposite arm/leg swing
  emoteWalk: (elapsedMs, speed) => {
    const c = osc(elapsedMs, speed, 1050);
    const s = osc(elapsedMs, speed, 1050, Math.PI * 0.5);
    const lFwd = c * 24;
    const rFwd = -c * 24;
    const lKnee = Math.max(4, 24 - s * 22);
    const rKnee = Math.max(4, 24 + s * 22);
    return buildPose({
      hips: [2, -c * 5, s * 2],
      hipsPos: [0, -0.02 + Math.abs(c) * 0.018, 0],
      spine: [2, c * 5, -s * 2],
      chest: [2, c * 5, 0],
      head: [-2, -c * 3, 0],
      leftArm: {down: 74, fwd: -c * 22 + 4, across: 2, twist: 6, elbow: 22 + Math.max(0, -c) * 14, fingers: 'idle'},
      rightArm: {down: 74, fwd: c * 22 + 4, across: 2, twist: 6, elbow: 22 + Math.max(0, c) * 14, fingers: 'idle'},
      leftLeg: {fwd: lFwd, spread: 2, knee: lKnee, footPitch: -c * 10},
      rightLeg: {fwd: rFwd, spread: 2, knee: rKnee, footPitch: c * 10},
    });
  },

  // 7. Wave Arm: big high overhead wave with whole right arm!
  emoteWaveArm: (elapsedMs, speed) => {
    const w = osc(elapsedMs, speed, 750);
    return buildPose({
      hips: [0, -4, 2],
      spine: [-2, 4, -4 + w * 2],
      chest: [-2, 4, -4 + w * 3],
      head: [-4, 0, -6 + w * 3],
      leftArm: {down: 72, fwd: 6, across: 2, twist: 8, elbow: 16, fingers: 'idle'},
      rightArm: {shUp: 16, down: -64 + w * 14, fwd: 10, across: 12, twist: -48, elbow: 30 + w * 14, forearmTwist: -24, hand: [0, w * 12, -8], fingers: 'open'},
      leftLeg: {fwd: 0, spread: 5, turnout: 4, knee: 3},
      rightLeg: {fwd: 0, spread: 5, turnout: 4, knee: 3},
    });
  },

  // 8. Wave Hand: cute close wave with right hand beside cheek
  emoteWaveHand: (elapsedMs, speed) => {
    const w = osc(elapsedMs, speed, 600);
    return buildPose({
      head: [2, 0, -5 + w * 2],
      leftArm: {down: 74, fwd: 6, across: 2, twist: 8, elbow: 16, fingers: 'idle'},
      rightArm: {shUp: 6, down: 42, fwd: 28, across: 22, twist: -64, elbow: 108 + w * 10, forearmTwist: -20, hand: [0, w * 18, -12], fingers: 'open'},
      leftLeg: {fwd: 0, spread: 4, turnout: 4, knee: 3},
      rightLeg: {fwd: 0, spread: 4, turnout: 4, knee: 3},
    });
  },

  // 9. Wave Hands: enthusiastic two-handed wave in front of chest/shoulders
  emoteWaveHands: (elapsedMs, speed) => {
    const w = osc(elapsedMs, speed, 620);
    return buildPose({
      spine: [-2, 0, w * 2],
      chest: [-2, 0, w * 3],
      head: [0, 0, -w * 4],
      leftArm: {shUp: 4, down: 52, fwd: 28, across: 22, twist: -56, elbow: 108 + w * 10, forearmTwist: -20, hand: [0, w * 16, -12], fingers: 'open'},
      rightArm: {shUp: 4, down: 52, fwd: 28, across: 22, twist: -56, elbow: 108 - w * 10, forearmTwist: -20, hand: [0, -w * 16, -12], fingers: 'open'},
      leftLeg: {fwd: 0, spread: 10, turnout: 6, knee: 4, footRoll: 8},
      rightLeg: {fwd: 0, spread: 10, turnout: 6, knee: 4, footRoll: 8},
    });
  },

  // 10. What Emote: animated puzzled shrug with palms turning up
  emoteWhat: (elapsedMs, speed) => {
    const s = osc(elapsedMs, speed, 1100);
    const amp = 0.5 + 0.5 * s;
    return buildPose({
      spine: [-2, 0, 0],
      head: [2, 0, 8 + amp * 6],
      leftArm: {shUp: 8 + amp * 6, down: 54 - amp * 6, fwd: 14, across: -14, twist: -48, elbow: 96, forearmTwist: -44 - amp * 10, hand: [0, -8, -18], fingers: 'open'},
      rightArm: {shUp: 8 + amp * 6, down: 54 - amp * 6, fwd: 14, across: -14, twist: -48, elbow: 96, forearmTwist: -44 - amp * 10, hand: [0, -8, -18], fingers: 'open'},
      leftLeg: {fwd: 0, spread: 8, turnout: 6, knee: 4},
      rightLeg: {fwd: 0, spread: 8, turnout: 6, knee: 4},
    });
  },
};
