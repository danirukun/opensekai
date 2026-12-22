import {buildPose, osc, staticPose, type PoseEvaluator} from './helpers';

export type IdlePoseId =
  | 'idleAngryHandsOnWaist'
  | 'idleAngryFistsFront'
  | 'idleBoyishRightHandOnNeck'
  | 'idleBraveHandOnChest'
  | 'idleCalmHandsOnBack'
  | 'idleCalmHandsOnFront'
  | 'idleCat'
  | 'idleClassyLeftHandOnWaist'
  | 'idleConcernRightHandFront'
  | 'idleCry'
  | 'idleCuteHandsOnFront'
  | 'idleCuteHandsStickOut'
  | 'idleCuteLeaningForward'
  | 'idleDeny'
  | 'idleEnergeticRightFistUp'
  | 'idleEnergeticRightHandPeace'
  | 'idleEnergeticFlex'
  | 'idleFedUpSlouching'
  | 'idleFedUpRightHandOnFace'
  | 'idleGeneric'
  | 'idleLaugh'
  | 'idlePitiableRightHandOnBackHead'
  | 'idlePointFinger'
  | 'idleSexyRightHandPointyFinger'
  | 'idleSexyPose'
  | 'idleSexyLeanForward'
  | 'idleStressHandsOnBackHead'
  | 'idleSurpriseHandsOpenFront'
  | 'idleThink'
  | 'idleWhat';

const STAND_L = {fwd: 0, spread: 4, turnout: 4, knee: 3, footPitch: 0};
const STAND_R = {fwd: 0, spread: 4, turnout: 4, knee: 3, footPitch: 0};
const WIDE_L = {fwd: 0, spread: 14, turnout: 8, knee: 4, footPitch: 0, footRoll: 12};
const WIDE_R = {fwd: 0, spread: 14, turnout: 8, knee: 4, footPitch: 0, footRoll: 12};
const NEAT_L = {fwd: 0, spread: 1, turnout: 2, knee: 2, footPitch: 0};
const NEAT_R = {fwd: 0, spread: 1, turnout: 2, knee: 2, footPitch: 0};

export const IDLE_POSES: Record<IdlePoseId, PoseEvaluator> = {
  // 1. Angry, Hands On Waist: wide stance, both fists planted on waist, elbows flared out
  idleAngryHandsOnWaist: staticPose({
    hips: [0, 0, 0],
    spine: [4, 0, 0],
    chest: [4, 0, 0],
    head: [4, 0, 0],
    leftArm: {shUp: 4, down: 46, fwd: 4, across: -10, twist: 52, elbow: 102, forearmTwist: 12, hand: [0, 0, -18], fingers: 'fist'},
    rightArm: {shUp: 4, down: 46, fwd: 4, across: -10, twist: 52, elbow: 102, forearmTwist: 12, hand: [0, 0, -18], fingers: 'fist'},
    leftLeg: WIDE_L,
    rightLeg: WIDE_R,
  }),

  // 2. Angry, Fists Front: both clenched fists raised tightly in front of chest
  idleAngryFistsFront: staticPose({
    spine: [5, 0, 0],
    chest: [5, 0, 0],
    head: [5, 0, 0],
    leftArm: {shUp: 4, shFwd: 8, down: 62, fwd: 28, across: 30, twist: -20, elbow: 108, forearmTwist: -22, hand: [0, -10, 6], fingers: 'fist'},
    rightArm: {shUp: 4, shFwd: 8, down: 62, fwd: 28, across: 30, twist: -20, elbow: 108, forearmTwist: -22, hand: [0, -10, 6], fingers: 'fist'},
    leftLeg: {fwd: 2, spread: 9, turnout: 6, knee: 5},
    rightLeg: {fwd: 2, spread: 9, turnout: 6, knee: 5},
  }),

  // 3. Boyish, Right Hand On Neck: right arm raised out/back so right hand touches back of neck
  idleBoyishRightHandOnNeck: staticPose({
    hips: [0, -6, -2],
    spine: [0, 4, 2],
    chest: [-2, 4, 2],
    head: [4, -4, 6],
    leftArm: {down: 74, fwd: 4, across: 0, twist: 6, elbow: 14, fingers: 'idle'},
    rightArm: {shUp: 12, shFwd: -4, down: -16, fwd: 4, across: -14, twist: -122, elbow: 124, forearmTwist: 12, hand: [0, -6, 12], fingers: 'idle'},
    leftLeg: {fwd: 0, spread: 6, turnout: 6, knee: 2},
    rightLeg: {fwd: 4, spread: 6, turnout: 8, knee: 4},
  }),

  // 4. Brave, Hand On Chest: right hand resting cleanly over upper chest, left arm out confidently
  idleBraveHandOnChest: staticPose({
    hips: [0, 6, 0],
    spine: [-3, -4, 0],
    chest: [-4, -4, 0],
    head: [-4, 2, 0],
    leftArm: {down: 62, fwd: 4, across: -8, twist: 8, elbow: 20, hand: [0, 0, 8], fingers: 'open'},
    rightArm: {shUp: 2, shFwd: 8, down: 62, fwd: 24, across: 40, twist: 26, elbow: 106, forearmTwist: 18, hand: [0, -8, 12], fingers: 'open'},
    leftLeg: WIDE_L,
    rightLeg: WIDE_R,
  }),

  // 5. Calm, Hands On Back: upright neat stance, both arms folded gently behind lower back
  idleCalmHandsOnBack: staticPose({
    spine: [-2, 0, 0],
    chest: [-2, 0, 0],
    leftArm: {shFwd: -8, down: 68, fwd: -22, across: -14, twist: 36, elbow: 62, forearmTwist: 16, hand: [0, 10, 8], fingers: 'idle'},
    rightArm: {shFwd: -8, down: 68, fwd: -22, across: -14, twist: 36, elbow: 62, forearmTwist: 16, hand: [0, 10, 8], fingers: 'idle'},
    leftLeg: NEAT_L,
    rightLeg: NEAT_R,
  }),

  // 6. Calm, Hands On Front: upright modest stance, hands lightly clasped in front of lower belly
  idleCalmHandsOnFront: staticPose({
    spine: [2, 0, 0],
    head: [3, 0, 0],
    leftArm: {shFwd: 6, down: 68, fwd: 20, across: 24, twist: 26, elbow: 52, forearmTwist: 12, hand: [0, 8, 8], fingers: 'idle'},
    rightArm: {shFwd: 6, down: 68, fwd: 22, across: 26, twist: 24, elbow: 54, forearmTwist: 14, hand: [0, 8, 8], fingers: 'idle'},
    leftLeg: NEAT_L,
    rightLeg: NEAT_R,
  }),

  // 7. Cat: playful side turn, right knee lifted/bent behind, both cat paws near chin/cheeks
  idleCat: staticPose({
    hips: [0, -18, 4],
    spine: [4, 10, -4],
    chest: [4, 12, -4],
    head: [4, -4, -10],
    leftArm: {shUp: 4, shFwd: 8, down: 56, fwd: 32, across: 24, twist: -34, elbow: 116, forearmTwist: 10, hand: [0, 0, 38], fingers: 'scratch'},
    rightArm: {shUp: 4, shFwd: 8, down: 56, fwd: 32, across: 24, twist: -34, elbow: 116, forearmTwist: 10, hand: [0, 0, 38], fingers: 'scratch'},
    leftLeg: {fwd: 2, spread: 2, turnout: 6, knee: 6},
    rightLeg: {fwd: -16, spread: 4, turnout: 10, knee: 92, footPitch: 36},
  }),

  // 8. Classy, Left Hand On Waist: graceful stance, left hand on hip, right arm relaxed down
  idleClassyLeftHandOnWaist: staticPose({
    hips: [0, 6, 4],
    spine: [-2, -4, -3],
    chest: [-2, -4, -2],
    head: [0, 2, -4],
    leftArm: {shUp: 2, down: 48, fwd: 4, across: -8, twist: 52, elbow: 100, forearmTwist: 14, hand: [0, 0, -16], fingers: 'idle'},
    rightArm: {down: 74, fwd: 8, across: 4, twist: 8, elbow: 18, fingers: 'idle'},
    leftLeg: {fwd: 0, spread: 4, turnout: 6, knee: 2},
    rightLeg: {fwd: 4, spread: 3, turnout: 10, knee: 6},
  }),

  // 9. Concern, Right Hand Front: gentle worried posture, right hand near collarbone/chest, left hand tucked near waist
  idleConcernRightHandFront: staticPose({
    hips: [0, -12, 0],
    spine: [4, 8, 2],
    chest: [4, 8, 2],
    head: [8, -4, 6],
    leftArm: {down: 68, fwd: 18, across: 22, twist: 26, elbow: 70, forearmTwist: 14, fingers: 'idle'},
    rightArm: {shUp: 2, shFwd: 8, down: 60, fwd: 28, across: 36, twist: -16, elbow: 110, forearmTwist: 16, hand: [0, -6, 12], fingers: 'idle'},
    leftLeg: NEAT_L,
    rightLeg: {fwd: 3, spread: 2, turnout: 4, knee: 6},
  }),

  // 10. Cry: hunched slightly with both hands raised right over eyes and soft sobbing motion
  idleCry: (elapsedMs, speed) => {
    const sob = osc(elapsedMs, speed, 900);
    return buildPose({
      spine: [8 + sob * 1.5, 0, 0],
      chest: [8 + sob * 2, 0, 0],
      head: [14 + sob * 2, 0, sob * 2],
      leftArm: {shUp: 6 + sob * 2, shFwd: 10, down: 54, fwd: 36, across: 30, twist: -38, elbow: 122, forearmTwist: -20, hand: [0, -8, 12], fingers: 'fist'},
      rightArm: {shUp: 6 + sob * 2, shFwd: 10, down: 54, fwd: 36, across: 30, twist: -38, elbow: 122, forearmTwist: -20, hand: [0, -8, 12], fingers: 'fist'},
      leftLeg: {fwd: 0, spread: 2, turnout: -4, knee: 6},
      rightLeg: {fwd: 0, spread: 2, turnout: -4, knee: 6},
    });
  },

  // 11. Cute, Hands On Front: both hands raised cheerfully near chest/shoulders, palms forward
  idleCuteHandsOnFront: staticPose({
    spine: [-2, 0, 0],
    chest: [-2, 0, 0],
    head: [2, 0, -6],
    leftArm: {shUp: 2, down: 56, fwd: 26, across: 18, twist: -52, elbow: 106, forearmTwist: -18, hand: [0, 8, -14], fingers: 'open'},
    rightArm: {shUp: 2, down: 56, fwd: 26, across: 18, twist: -52, elbow: 106, forearmTwist: -18, hand: [0, 8, -14], fingers: 'open'},
    leftLeg: NEAT_L,
    rightLeg: NEAT_R,
  }),

  // 12. Cute, Hands Stick Out: arms angled out from sides, elbows bent, hands flipped cheerfully outward
  idleCuteHandsStickOut: staticPose({
    spine: [2, 0, 0],
    head: [2, 0, -5],
    leftArm: {down: 50, fwd: 14, across: -6, twist: -10, elbow: 42, forearmTwist: -14, hand: [0, -12, -26], fingers: 'splayedOut'},
    rightArm: {down: 50, fwd: 14, across: -6, twist: -10, elbow: 42, forearmTwist: -14, hand: [0, -12, -26], fingers: 'splayedOut'},
    leftLeg: {fwd: 0, spread: 4, turnout: -3, knee: 4},
    rightLeg: {fwd: 0, spread: 4, turnout: -3, knee: 4},
  }),

  // 13. Cute, Leaning Forward: feet planted vertically while torso leans forward looking up at camera
  idleCuteLeaningForward: staticPose({
    hips: [8, 0, 0],
    spine: [14, 0, 0],
    chest: [12, 0, 0],
    neck: [-12, 0, 0],
    head: [-16, 0, -6],
    leftArm: {down: 54, fwd: -12, across: -14, twist: -12, elbow: 20, hand: [0, -8, -18], fingers: 'open'},
    rightArm: {down: 54, fwd: -12, across: -14, twist: -12, elbow: 20, hand: [0, -8, -18], fingers: 'open'},
    leftLeg: {fwd: 10, spread: 6, turnout: 4, knee: 6, footPitch: -4},
    rightLeg: {fwd: 10, spread: 6, turnout: 4, knee: 6, footPitch: -4},
  }),

  // 14. Deny: turned slightly with both open hands waving defensively in front of chest/lower face
  idleDeny: (elapsedMs, speed) => {
    const sway = osc(elapsedMs, speed, 700);
    return buildPose({
      hips: [0, 14, 0],
      spine: [-2, -8, 0],
      chest: [-2, -8, 0],
      head: [2, -4, 4 + sway * 3],
      leftArm: {shUp: 4, down: 58, fwd: 34, across: 24 + sway * 8, twist: -46, elbow: 98, forearmTwist: 12, hand: [0, sway * 10, -20], fingers: 'open'},
      rightArm: {shUp: 4, down: 58, fwd: 34, across: 24 - sway * 8, twist: -46, elbow: 98, forearmTwist: 12, hand: [0, -sway * 10, -20], fingers: 'open'},
      leftLeg: {fwd: 4, spread: 6, turnout: 6, knee: 6},
      rightLeg: {fwd: -2, spread: 6, turnout: 6, knee: 4},
    });
  },

  // 15. Energetic, Right Fist Up: triumphant wide stance, right arm raised high with fist
  idleEnergeticRightFistUp: staticPose({
    hips: [0, -8, 3],
    spine: [-4, 6, -4],
    chest: [-4, 4, -4],
    head: [-6, 0, -6],
    leftArm: {down: 64, fwd: 6, across: -6, twist: 14, elbow: 36, fingers: 'fist'},
    rightArm: {shUp: 16, down: -66, fwd: 18, across: 10, twist: -40, elbow: 24, forearmTwist: -20, hand: [0, 0, 4], fingers: 'fist'},
    leftLeg: WIDE_L,
    rightLeg: WIDE_R,
  }),

  // 16. Energetic, Right Hand Peace: cheerful wide stance, right hand giving peace sign beside face
  idleEnergeticRightHandPeace: staticPose({
    hips: [0, -6, 3],
    spine: [-2, 4, -3],
    chest: [-2, 4, -3],
    head: [-2, 0, -8],
    leftArm: {down: 58, fwd: 4, across: -10, twist: 4, elbow: 20, hand: [0, 0, -10], fingers: 'open'},
    rightArm: {shUp: 10, down: 16, fwd: 20, across: 22, twist: -68, elbow: 110, forearmTwist: -22, hand: [0, -10, -12], fingers: 'peace'},
    leftLeg: WIDE_L,
    rightLeg: WIDE_R,
  }),

  // 17. Energetic, Flex: strong-arm pose — right bicep flexed, left hand on hip
  idleEnergeticFlex: staticPose({
    hips: [0, -6, 0],
    spine: [-3, 6, 0],
    chest: [-3, 6, 0],
    head: [0, -4, -4],
    leftArm: {down: 48, fwd: 4, across: -8, twist: 50, elbow: 100, fingers: 'fist'},
    rightArm: {shUp: 8, down: 8, fwd: 16, across: 10, twist: -66, elbow: 118, forearmTwist: -40, hand: [0, 0, 14], fingers: 'fist'},
    leftLeg: WIDE_L,
    rightLeg: WIDE_R,
  }),

  // 18. Fed Up, Slouching: heavy weary slouch forward, shoulders slumped, arms hanging limply forward
  idleFedUpSlouching: staticPose({
    hips: [4, 0, 0],
    spine: [10, 0, 0],
    chest: [12, 0, 0],
    neck: [8, 0, 0],
    head: [10, 0, 0],
    leftArm: {shUp: -8, shFwd: 14, down: 72, fwd: 22, across: 2, twist: 14, elbow: 18, fingers: 'idle'},
    rightArm: {shUp: -8, shFwd: 14, down: 72, fwd: 22, across: 2, twist: 14, elbow: 18, fingers: 'idle'},
    leftLeg: {fwd: 6, spread: 4, turnout: 2, knee: 8, footPitch: -4},
    rightLeg: {fwd: 6, spread: 4, turnout: 2, knee: 8, footPitch: -4},
  }),

  // 19. Fed Up, Right Hand On Face: exasperated facepalm, right hand over forehead/eyes
  idleFedUpRightHandOnFace: staticPose({
    hips: [0, -6, -3],
    spine: [6, 4, 3],
    chest: [6, 4, 2],
    head: [10, 4, 8],
    leftArm: {down: 74, fwd: 8, across: 4, twist: 10, elbow: 18, fingers: 'idle'},
    rightArm: {shUp: 4, shFwd: 10, down: 50, fwd: 38, across: 32, twist: -44, elbow: 124, forearmTwist: -18, hand: [0, -10, 14], fingers: 'open'},
    leftLeg: {fwd: 0, spread: 5, turnout: 4, knee: 3},
    rightLeg: {fwd: 4, spread: 6, turnout: 6, knee: 6},
  }),

  // 20. Generic: clean natural standing idle
  idleGeneric: staticPose({
    hips: [0, 0, 0],
    spine: [0, 0, 0],
    chest: [-1, 0, 0],
    leftArm: {down: 74, fwd: 6, across: 2, twist: 8, elbow: 14, fingers: 'idle'},
    rightArm: {down: 74, fwd: 6, across: 2, twist: 8, elbow: 14, fingers: 'idle'},
    leftLeg: STAND_L,
    rightLeg: STAND_R,
  }),

  // 21. Laugh: right hand held playfully right in front of mouth/chin, cheerful laugh bounce
  idleLaugh: (elapsedMs, speed) => {
    const bounce = osc(elapsedMs, speed, 480);
    return buildPose({
      spine: [-2 + bounce * 2, 0, 0],
      chest: [-2 + bounce * 2.5, 0, 0],
      head: [-4 + bounce * 2, 0, -5],
      leftArm: {down: 68, fwd: 10, across: 4, twist: 8, elbow: 24, fingers: 'open'},
      rightArm: {shUp: 4 + bounce * 2, shFwd: 8, down: 56, fwd: 34, across: 38, twist: -40, elbow: 120, forearmTwist: -18, hand: [0, -8, 12], fingers: 'open'},
      leftLeg: STAND_L,
      rightLeg: STAND_R,
    });
  },

  // 22. Pitiable, Right Hand On Back Head: sheepish head-scratch behind the back of the head
  idlePitiableRightHandOnBackHead: staticPose({
    spine: [4, -4, 3],
    chest: [4, -4, 3],
    head: [8, 6, 10],
    leftArm: {down: 74, fwd: 8, across: 6, twist: 12, elbow: 20, fingers: 'idle'},
    rightArm: {shUp: 14, shFwd: -4, down: -24, fwd: 4, across: -14, twist: -124, elbow: 126, forearmTwist: 14, hand: [0, -8, 14], fingers: 'idle'},
    leftLeg: NEAT_L,
    rightLeg: {fwd: 2, spread: 2, turnout: -4, knee: 6},
  }),

  // 23. Point Finger: confident stance, right arm extended straight forward pointing at camera, left hand on waist
  idlePointFinger: staticPose({
    hips: [0, 10, 0],
    spine: [2, -8, 0],
    chest: [2, -8, 0],
    head: [0, 6, 0],
    leftArm: {down: 48, fwd: 4, across: -8, twist: 50, elbow: 100, fingers: 'fist'},
    rightArm: {shUp: 4, shFwd: 8, down: 4, fwd: 10, across: 78, twist: -10, elbow: 10, forearmTwist: 20, hand: [0, 0, 0], fingers: 'point1'},
    leftLeg: WIDE_L,
    rightLeg: WIDE_R,
  }),

  // 24. Sexy, Right Hand Pointy Finger: graceful contrapposto, right index finger lightly touching chin/lips
  idleSexyRightHandPointyFinger: staticPose({
    hips: [0, -8, -5],
    spine: [-2, 6, 4],
    chest: [-2, 6, 3],
    head: [4, -2, -10],
    leftArm: {down: 66, fwd: 10, across: 12, twist: 22, elbow: 48, hand: [0, 8, 8], fingers: 'idle'},
    rightArm: {shUp: 2, shFwd: 8, down: 58, fwd: 32, across: 38, twist: -40, elbow: 124, forearmTwist: -22, hand: [0, -10, 8], fingers: 'point1'},
    leftLeg: {fwd: 0, spread: 2, turnout: 6, knee: 2},
    rightLeg: {fwd: 6, spread: 2, turnout: 10, knee: 10},
  }),

  // 25. Sexy, Pose: glamourous contrapposto, right hand tucked behind back of head, left hand on waist
  idleSexyPose: staticPose({
    hips: [0, 10, 6],
    spine: [-4, -8, -5],
    chest: [-4, -6, -4],
    head: [2, 4, 8],
    leftArm: {down: 46, fwd: 4, across: -10, twist: 52, elbow: 102, fingers: 'idle'},
    rightArm: {shUp: 14, shFwd: -4, down: -28, fwd: 2, across: -14, twist: -126, elbow: 126, forearmTwist: 12, hand: [0, -6, 14], fingers: 'open'},
    leftLeg: {fwd: 0, spread: 4, turnout: 6, knee: 2},
    rightLeg: {fwd: 6, spread: 6, turnout: 12, knee: 8},
  }),

  // 26. Sexy, Lean Forward: feet planted vertically while upper body leans forward looking up at camera
  idleSexyLeanForward: staticPose({
    hips: [10, 0, 0],
    spine: [16, 0, 0],
    chest: [12, 0, 0],
    neck: [-14, 0, 0],
    head: [-18, 0, -6],
    leftArm: {shFwd: 10, down: 68, fwd: 28, across: 16, twist: 18, elbow: 22, fingers: 'open'},
    rightArm: {shFwd: 10, down: 68, fwd: 28, across: 16, twist: 18, elbow: 22, fingers: 'open'},
    leftLeg: {fwd: 14, spread: 4, turnout: 4, knee: 8, footPitch: -6},
    rightLeg: {fwd: 14, spread: 4, turnout: 4, knee: 8, footPitch: -6},
  }),

  // 27. Stress, Hands On Back Head: hunched forward, head down, both hands gripping head/hair in stress
  idleStressHandsOnBackHead: staticPose({
    hips: [6, 0, 0],
    spine: [12, 0, 0],
    chest: [12, 0, 0],
    neck: [12, 0, 0],
    head: [18, 0, 0],
    leftArm: {shUp: 14, shFwd: 10, down: -12, fwd: 34, across: 24, twist: -52, elbow: 126, forearmTwist: 18, hand: [0, -6, 14], fingers: 'grab'},
    rightArm: {shUp: 14, shFwd: 10, down: -12, fwd: 34, across: 24, twist: -52, elbow: 126, forearmTwist: 18, hand: [0, -6, 14], fingers: 'grab'},
    leftLeg: {fwd: 8, spread: 14, turnout: 8, knee: 6, footPitch: -4, footRoll: 12},
    rightLeg: {fwd: 8, spread: 14, turnout: 8, knee: 6, footPitch: -4, footRoll: 12},
  }),

  // 28. Surprise, Hands Open Front: startled lean back, both splayed hands raised at cheek/upper-chest height
  idleSurpriseHandsOpenFront: staticPose({
    spine: [-6, 0, 0],
    chest: [-6, 0, 0],
    head: [-4, 0, 0],
    leftArm: {shUp: 6, down: 56, fwd: 34, across: 24, twist: -48, elbow: 108, forearmTwist: -22, hand: [0, 8, -12], fingers: 'splayedOut'},
    rightArm: {shUp: 6, down: 56, fwd: 34, across: 24, twist: -48, elbow: 108, forearmTwist: -22, hand: [0, 8, -12], fingers: 'splayedOut'},
    leftLeg: {fwd: 2, spread: 3, turnout: -3, knee: 6},
    rightLeg: {fwd: 2, spread: 3, turnout: -3, knee: 6},
  }),

  // 29. Think: classic thinker — left arm folded across torso supporting right elbow, right hand on chin
  idleThink: staticPose({
    hips: [0, -6, 0],
    spine: [4, 4, 2],
    chest: [4, 4, 2],
    head: [8, -4, 8],
    leftArm: {shFwd: 8, down: 60, fwd: 28, across: 36, twist: 24, elbow: 92, forearmTwist: 20, hand: [0, 6, 8], fingers: 'idle'},
    rightArm: {shUp: 2, shFwd: 8, down: 58, fwd: 34, across: 36, twist: -38, elbow: 122, forearmTwist: -22, hand: [0, -10, 10], fingers: 'point1'},
    leftLeg: NEAT_L,
    rightLeg: {fwd: 4, spread: 3, turnout: 6, knee: 6},
  }),

  // 30. What: puzzled shrug — both elbows bent out, forearms open to sides, palms up
  idleWhat: staticPose({
    spine: [-2, 0, 0],
    head: [2, 0, 10],
    leftArm: {shUp: 10, down: 54, fwd: 14, across: -14, twist: -48, elbow: 96, forearmTwist: -44, hand: [0, -8, -18], fingers: 'open'},
    rightArm: {shUp: 10, down: 54, fwd: 14, across: -14, twist: -48, elbow: 96, forearmTwist: -44, hand: [0, -8, -18], fingers: 'open'},
    leftLeg: {fwd: 0, spread: 8, turnout: 6, knee: 4},
    rightLeg: {fwd: 0, spread: 8, turnout: 6, knee: 4},
  }),
};
