import {buildPose, osc, staticPose, type PoseEvaluator} from './helpers';

export const FACE_ONLY_POSES: Record<'rest' | 'selfie' | 'wave' | 'mic' | 'controller', PoseEvaluator> = {
  // Natural relaxed standing arms at sides
  rest: staticPose({
    leftArm: {down: 74, fwd: 6, across: 2, twist: 8, elbow: 16, hand: [0, 0, 4], fingers: 'idle'},
    rightArm: {down: 74, fwd: 6, across: 2, twist: 8, elbow: 16, hand: [0, 0, 4], fingers: 'idle'},
  }),

  // Selfie: right hand extended forward toward camera lens holding phone, left hand doing peace sign near cheek
  selfie: staticPose({
    leftArm: {shUp: 6, down: 52, fwd: 34, across: 26, twist: -58, elbow: 118, forearmTwist: -20, hand: [0, -8, -10], fingers: 'peace'},
    rightArm: {shUp: 6, shFwd: 8, down: 18, fwd: 28, across: 52, twist: -14, elbow: 26, forearmTwist: 18, hand: [0, 8, -14], fingers: 'hold1'},
  }),

  // Wave: right arm raised beside head waving smoothly, left arm relaxed
  wave: (elapsedMs, speed) => {
    const sway = osc(elapsedMs, speed, 850);
    return buildPose({
      leftArm: {down: 74, fwd: 6, across: 2, twist: 8, elbow: 16, hand: [0, 0, 4], fingers: 'idle'},
      rightArm: {
        shUp: 10,
        down: 12,
        fwd: 12,
        across: 18,
        twist: -72,
        elbow: 88 + sway * 16,
        forearmTwist: -10,
        hand: [0, sway * 14, -8],
        fingers: 'open',
      },
    });
  },

  // Mic: right hand holding microphone directly in front of mouth/chin, left arm relaxed near side
  mic: staticPose({
    leftArm: {down: 72, fwd: 10, across: 6, twist: 12, elbow: 22, hand: [0, 0, 6], fingers: 'idle'},
    rightArm: {shUp: 4, shFwd: 8, down: 56, fwd: 34, across: 40, twist: -34, elbow: 116, forearmTwist: -22, hand: [0, -10, -8], fingers: 'hold1'},
  }),

  // Controller: both hands holding a gamepad naturally in front of lower chest/stomach
  controller: staticPose({
    leftArm: {shFwd: 8, down: 68, fwd: 20, across: 16, twist: 14, elbow: 80, forearmTwist: -16, hand: [0, 14, -6], fingers: 'hold1'},
    rightArm: {shFwd: 8, down: 68, fwd: 20, across: 16, twist: 14, elbow: 80, forearmTwist: -16, hand: [0, 14, -6], fingers: 'hold1'},
  }),
};
