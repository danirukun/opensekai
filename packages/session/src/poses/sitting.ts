import {staticPose, type PoseEvaluator} from './helpers';

export type SittingPoseId =
  | 'sitCrossLeggedMale'
  | 'sitCrossLeggedFemale'
  | 'sitTailorMale'
  | 'sitTailorFemale'
  | 'sitHoldingLegs'
  | 'sitDogeza1'
  | 'sitDogeza2'
  | 'sitKneelingMale'
  | 'sitKneelingFemale'
  | 'sitNormalMale'
  | 'sitNormalFemale'
  | 'sitW'
  | 'sitSeizaMale'
  | 'sitSeizaFemale'
  | 'sitStraightLegsMale'
  | 'sitStraightLegsFemale'
  | 'sitHuggingKneesMale'
  | 'sitHuggingKneesFemale'
  | 'sitTatehizaMale'
  | 'sitTatehizaFemale'
  | 'sleepFaceUp'
  | 'sleepSprawled'
  | 'sleepHeadOnLeftArm'
  | 'sleepFaceUpKneesBent'
  | 'sleepHeadOnRightArm'
  | 'sleepRelaxed'
  | 'sleepFaceDown';

// Ground heights: rest hips are ~0.90m (VRM1) to ~1.16m (RORO); deltas are tuned for floor sitting (~-0.74m),
// chair sitting (~-0.40m), kneeling (~-0.36m), seiza (~-0.56m), and lying (~-0.78m).
export const SITTING_POSES: Record<SittingPoseId, PoseEvaluator> = {
  // 1. Sitting Cross-legged (Male) — Sit_Agura_Boy: wide relaxed cross-legged, forearms/hands resting on knees
  sitCrossLeggedMale: staticPose({
    hips: [4, 0, 0],
    hipsPos: [0, -0.74, 0],
    spine: [6, 0, 0],
    chest: [4, 0, 0],
    head: [-4, 0, 0],
    leftArm: {down: 62, fwd: 28, across: 6, twist: 20, elbow: 54, forearmTwist: 18, hand: [0, 8, 12], fingers: 'idle'},
    rightArm: {down: 62, fwd: 28, across: 6, twist: 20, elbow: 54, forearmTwist: 18, hand: [0, 8, 12], fingers: 'idle'},
    leftLeg: {fwd: 82, splay: 42, turnout: 66, knee: 122, footPitch: 18},
    rightLeg: {fwd: 78, splay: 38, turnout: 64, knee: 128, footPitch: 18},
  }),

  // 2. Sitting Cross-legged (Female) — Sit_Agura_Girl: neater cross-legged, hands resting in lap
  sitCrossLeggedFemale: staticPose({
    hips: [2, 0, 0],
    hipsPos: [0, -0.74, 0],
    spine: [4, 0, 0],
    chest: [2, 0, 0],
    head: [-2, 0, 0],
    leftArm: {down: 66, fwd: 26, across: 24, twist: 24, elbow: 62, forearmTwist: 16, hand: [0, 8, 10], fingers: 'idle'},
    rightArm: {down: 66, fwd: 26, across: 24, twist: 24, elbow: 62, forearmTwist: 16, hand: [0, 8, 10], fingers: 'idle'},
    leftLeg: {fwd: 84, splay: 36, turnout: 62, knee: 126, footPitch: 20},
    rightLeg: {fwd: 80, splay: 32, turnout: 60, knee: 130, footPitch: 20},
  }),

  // 3. Tailor Sitting (Male) — Sit_Ashikumi_Boy: chair sit with right leg crossed over left knee
  sitTailorMale: staticPose({
    hips: [-4, 0, 0],
    hipsPos: [0, -0.40, 0],
    spine: [4, 0, 0],
    chest: [2, 0, 0],
    leftArm: {down: 66, fwd: 24, across: 16, twist: 22, elbow: 72, forearmTwist: 16, fingers: 'idle'},
    rightArm: {down: 66, fwd: 24, across: 16, twist: 22, elbow: 72, forearmTwist: 16, fingers: 'idle'},
    leftLeg: {fwd: 88, splay: 8, turnout: 4, knee: 88, footPitch: 4},
    rightLeg: {fwd: 102, splay: -12, turnout: 14, knee: 106, footPitch: 16},
  }),

  // 4. Tailor Sitting (Female) — Sit_Ashikumi_Girl: graceful chair sit, right leg crossed neatly over left, hands in lap
  sitTailorFemale: staticPose({
    hips: [-2, 4, 0],
    hipsPos: [0, -0.40, 0],
    spine: [2, -2, 0],
    chest: [2, -2, 0],
    leftArm: {down: 68, fwd: 22, across: 24, twist: 26, elbow: 80, forearmTwist: 18, fingers: 'idle'},
    rightArm: {down: 68, fwd: 22, across: 24, twist: 26, elbow: 80, forearmTwist: 18, fingers: 'idle'},
    leftLeg: {fwd: 88, splay: -4, turnout: -4, knee: 90, footPitch: 8},
    rightLeg: {fwd: 104, splay: -16, turnout: 8, knee: 108, footPitch: 22},
  }),

  // 5. Holding Legs — Sit_Cross: sitting on floor with knees pulled up & ankles crossed, arms resting across knees
  sitHoldingLegs: staticPose({
    hips: [-10, 0, 0],
    hipsPos: [0, -0.74, 0],
    spine: [12, 0, 0],
    chest: [10, 0, 0],
    head: [-6, 0, 0],
    leftArm: {shFwd: 10, down: 56, fwd: 42, across: 24, twist: 20, elbow: 84, forearmTwist: 14, fingers: 'idle'},
    rightArm: {shFwd: 10, down: 56, fwd: 42, across: 24, twist: 20, elbow: 84, forearmTwist: 14, fingers: 'idle'},
    leftLeg: {fwd: 118, splay: 14, turnout: 16, knee: 124, footPitch: 20},
    rightLeg: {fwd: 114, splay: 10, turnout: 18, knee: 128, footPitch: 20},
  }),

  // 6. Dogeza 1 — Sit_Dogeza_Hard: deep formal prostration bow from seiza, shins flat on floor, palms flat on floor
  sitDogeza1: staticPose({
    hips: [26, 0, 0],
    hipsPos: [0, -0.58, 0],
    spine: [36, 0, 0],
    chest: [34, 0, 0],
    neck: [12, 0, 0],
    head: [14, 0, 0],
    leftArm: {shFwd: 10, down: 52, fwd: 70, across: 14, twist: 14, elbow: 84, forearmTwist: 32, hand: [0, 0, -45], fingers: 'open'},
    rightArm: {shFwd: 10, down: 52, fwd: 70, across: 14, twist: 14, elbow: 84, forearmTwist: 32, hand: [0, 0, -45], fingers: 'open'},
    leftLeg: {fwd: 76, spread: 4, knee: 150, footPitch: 62},
    rightLeg: {fwd: 76, spread: 4, knee: 150, footPitch: 62},
  }),

  // 7. Dogeza 2 — Sit_Dogeza_Soft: softer kneeling bow, shins flat on floor, hands closer together under head
  sitDogeza2: staticPose({
    hips: [22, 0, 0],
    hipsPos: [0, -0.58, 0],
    spine: [34, 0, 0],
    chest: [32, 0, 0],
    neck: [14, 0, 0],
    head: [16, 0, 0],
    leftArm: {shFwd: 12, down: 54, fwd: 62, across: 24, twist: 20, elbow: 94, forearmTwist: 28, hand: [0, 0, -35], fingers: 'open'},
    rightArm: {shFwd: 12, down: 54, fwd: 62, across: 24, twist: 20, elbow: 94, forearmTwist: 28, hand: [0, 0, -35], fingers: 'open'},
    leftLeg: {fwd: 72, spread: 2, knee: 148, footPitch: 62},
    rightLeg: {fwd: 72, spread: 2, knee: 148, footPitch: 62},
  }),

  // 8. Kneeling Down (Male) — Sit_Hizadachi_Boy: upright on both knees, legs slightly apart, arms hanging neatly
  sitKneelingMale: staticPose({
    hips: [0, 0, 0],
    hipsPos: [0, -0.36, 0],
    spine: [0, 0, 0],
    leftArm: {down: 74, fwd: 6, across: 2, twist: 8, elbow: 16, fingers: 'idle'},
    rightArm: {down: 74, fwd: 6, across: 2, twist: 8, elbow: 16, fingers: 'idle'},
    leftLeg: {fwd: 0, spread: 6, knee: 92, footPitch: 48},
    rightLeg: {fwd: 0, spread: 6, knee: 92, footPitch: 48},
  }),

  // 9. Kneeling Down (Female) — Sit_Hizadachi_Girl: upright on knees together, hands gently folded in front
  sitKneelingFemale: staticPose({
    hips: [0, 0, 0],
    hipsPos: [0, -0.36, 0],
    spine: [2, 0, 0],
    leftArm: {down: 68, fwd: 18, across: 22, twist: 24, elbow: 54, forearmTwist: 12, fingers: 'idle'},
    rightArm: {down: 68, fwd: 18, across: 22, twist: 24, elbow: 54, forearmTwist: 12, fingers: 'idle'},
    leftLeg: {fwd: 0, spread: 1, turnout: -4, knee: 94, footPitch: 52},
    rightLeg: {fwd: 0, spread: 1, turnout: -4, knee: 94, footPitch: 52},
  }),

  // 10. Sitting (Male) — Sit_Normal_Boy: chair sit with knees apart, hands resting on thighs
  sitNormalMale: staticPose({
    hips: [-4, 0, 0],
    hipsPos: [0, -0.40, 0],
    spine: [4, 0, 0],
    chest: [2, 0, 0],
    leftArm: {down: 66, fwd: 24, across: 8, twist: 18, elbow: 62, forearmTwist: 18, hand: [0, 6, 12], fingers: 'idle'},
    rightArm: {down: 66, fwd: 24, across: 8, twist: 18, elbow: 62, forearmTwist: 18, hand: [0, 6, 12], fingers: 'idle'},
    leftLeg: {fwd: 88, splay: 16, turnout: 6, knee: 88, footPitch: 2},
    rightLeg: {fwd: 88, splay: 16, turnout: 6, knee: 88, footPitch: 2},
  }),

  // 11. Sitting (Female) — Sit_Normal_Girl: chair sit with knees together, hands neatly on lap
  sitNormalFemale: staticPose({
    hips: [-2, 0, 0],
    hipsPos: [0, -0.40, 0],
    spine: [2, 0, 0],
    chest: [2, 0, 0],
    leftArm: {down: 68, fwd: 22, across: 20, twist: 22, elbow: 68, forearmTwist: 16, hand: [0, 8, 10], fingers: 'idle'},
    rightArm: {down: 68, fwd: 22, across: 20, twist: 22, elbow: 68, forearmTwist: 16, hand: [0, 8, 10], fingers: 'idle'},
    leftLeg: {fwd: 88, splay: 1, turnout: -2, knee: 90, footPitch: 4},
    rightLeg: {fwd: 88, splay: 1, turnout: -2, knee: 90, footPitch: 4},
  }),

  // 12. W-Sitting — Sit_Onnnanoko: cute anime W-sit (knees forward/in, calves tucked outward beside hips!)
  sitW: staticPose({
    hips: [4, 0, 0],
    hipsPos: [0, -0.74, 0],
    spine: [2, 0, 0],
    chest: [2, 0, 0],
    leftArm: {down: 70, fwd: 18, across: 16, twist: 20, elbow: 34, hand: [0, 4, 14], fingers: 'idle'},
    rightArm: {down: 70, fwd: 18, across: 16, twist: 20, elbow: 34, hand: [0, 4, 14], fingers: 'idle'},
    // Turnout NEGATIVE rolls knees inward so bent shins splay OUTWARD in a W!
    leftLeg: {fwd: 80, splay: 18, turnout: -68, knee: 136, footPitch: 44},
    rightLeg: {fwd: 80, splay: 18, turnout: -68, knee: 136, footPitch: 44},
  }),

  // 13. Seiza (Male) — Sit_Seiza_Boy: formal kneeling sit on heels, knees slightly apart, hands on thighs
  sitSeizaMale: staticPose({
    hips: [4, 0, 0],
    hipsPos: [0, -0.58, 0],
    spine: [-2, 0, 0],
    chest: [-2, 0, 0],
    leftArm: {down: 68, fwd: 20, across: 12, twist: 20, elbow: 54, forearmTwist: 18, hand: [0, 6, 12], fingers: 'idle'},
    rightArm: {down: 68, fwd: 20, across: 12, twist: 20, elbow: 54, forearmTwist: 18, hand: [0, 6, 12], fingers: 'idle'},
    leftLeg: {fwd: 54, splay: 10, turnout: 6, knee: 148, footPitch: 62},
    rightLeg: {fwd: 54, splay: 10, turnout: 6, knee: 148, footPitch: 62},
  }),

  // 14. Seiza (Female) — Sit_Seiza_Girl: formal kneeling sit on heels, knees together, hands resting neatly on lap
  sitSeizaFemale: staticPose({
    hips: [4, 0, 0],
    hipsPos: [0, -0.58, 0],
    spine: [-2, 0, 0],
    chest: [-2, 0, 0],
    leftArm: {down: 70, fwd: 20, across: 22, twist: 24, elbow: 60, forearmTwist: 16, hand: [0, 8, 10], fingers: 'idle'},
    rightArm: {down: 70, fwd: 20, across: 22, twist: 24, elbow: 60, forearmTwist: 16, hand: [0, 8, 10], fingers: 'idle'},
    leftLeg: {fwd: 54, splay: 1, turnout: 0, knee: 150, footPitch: 64},
    rightLeg: {fwd: 54, splay: 1, turnout: 0, knee: 150, footPitch: 64},
  }),

  // 15. Sitting With Straight Legs (Male) — Sit_Streach_Boy: floor sit, straight legs spread in a V, hands braced slightly behind/beside hips
  sitStraightLegsMale: staticPose({
    hips: [-8, 0, 0],
    hipsPos: [0, -0.78, 0],
    spine: [6, 0, 0],
    chest: [4, 0, 0],
    leftArm: {down: 66, fwd: -14, across: -10, twist: 14, elbow: 16, hand: [0, 0, -40], fingers: 'open'},
    rightArm: {down: 66, fwd: -14, across: -10, twist: 14, elbow: 16, hand: [0, 0, -40], fingers: 'open'},
    leftLeg: {fwd: 94, splay: 26, turnout: 10, knee: 4, footPitch: 8},
    rightLeg: {fwd: 94, splay: 26, turnout: 10, knee: 4, footPitch: 8},
  }),

  // 16. Sitting With Straight Legs (Female) — Sit_Streach_Girl: floor sit, straight legs together, hands beside thighs/hips
  sitStraightLegsFemale: staticPose({
    hips: [-4, 0, 0],
    hipsPos: [0, -0.78, 0],
    spine: [4, 0, 0],
    chest: [2, 0, 0],
    leftArm: {down: 70, fwd: -8, across: -6, twist: 12, elbow: 16, hand: [0, 0, -36], fingers: 'open'},
    rightArm: {down: 70, fwd: -8, across: -6, twist: 12, elbow: 16, hand: [0, 0, -36], fingers: 'open'},
    leftLeg: {fwd: 92, splay: 2, turnout: 2, knee: 4, footPitch: 12},
    rightLeg: {fwd: 92, splay: 2, turnout: 2, knee: 4, footPitch: 12},
  }),

  // 17. Hugging Knees To Chest (Male) — Sit_Taiiku_Boy: gym sit (taiikuzuwari), knees slightly open, arms wrapped over knees
  sitHuggingKneesMale: staticPose({
    hips: [-14, 0, 0],
    hipsPos: [0, -0.74, 0],
    spine: [14, 0, 0],
    chest: [12, 0, 0],
    head: [-8, 0, 0],
    leftArm: {shFwd: 10, down: 54, fwd: 44, across: 24, twist: 18, elbow: 88, forearmTwist: 16, fingers: 'idle'},
    rightArm: {shFwd: 10, down: 54, fwd: 44, across: 24, twist: 18, elbow: 88, forearmTwist: 16, fingers: 'idle'},
    leftLeg: {fwd: 122, splay: 12, turnout: 8, knee: 122, footPitch: 12},
    rightLeg: {fwd: 122, splay: 12, turnout: 8, knee: 122, footPitch: 12},
  }),

  // 18. Hugging Knees To Chest (Female) — Sit_Taiiku_Girl: tight cute gym sit, knees together, arms hugging shins
  sitHuggingKneesFemale: staticPose({
    hips: [-12, 0, 0],
    hipsPos: [0, -0.74, 0],
    spine: [14, 0, 0],
    chest: [12, 0, 0],
    head: [-6, 0, 0],
    leftArm: {shFwd: 12, down: 56, fwd: 42, across: 28, twist: 22, elbow: 94, forearmTwist: 16, fingers: 'idle'},
    rightArm: {shFwd: 12, down: 56, fwd: 42, across: 28, twist: 22, elbow: 94, forearmTwist: 16, fingers: 'idle'},
    leftLeg: {fwd: 124, splay: 1, turnout: 0, knee: 126, footPitch: 14},
    rightLeg: {fwd: 124, splay: 1, turnout: 0, knee: 126, footPitch: 14},
  }),

  // 19. Tatehiza (Male) — Sit_Tatehiza_Boy: one knee up (left), other knee folded flat (right), left forearm resting on raised knee
  sitTatehizaMale: staticPose({
    hips: [-4, 0, 0],
    hipsPos: [0, -0.74, 0],
    spine: [6, 0, 0],
    chest: [4, 0, 0],
    leftArm: {shFwd: 8, down: 54, fwd: 42, across: 12, twist: 16, elbow: 78, forearmTwist: 14, fingers: 'idle'},
    rightArm: {down: 68, fwd: 18, across: 10, twist: 16, elbow: 42, fingers: 'idle'},
    leftLeg: {fwd: 118, splay: 14, turnout: 8, knee: 118, footPitch: 10},
    rightLeg: {fwd: 82, splay: 36, turnout: 64, knee: 126, footPitch: 20},
  }),

  // 20. Tatehiza (Female) — Sit_Tatehiza_Girl: graceful one-knee-up sit, hands clasped over raised left knee
  sitTatehizaFemale: staticPose({
    hips: [-4, 6, 0],
    hipsPos: [0, -0.74, 0],
    spine: [6, -4, 0],
    chest: [4, -4, 0],
    leftArm: {shFwd: 8, down: 56, fwd: 40, across: 20, twist: 20, elbow: 84, forearmTwist: 16, fingers: 'idle'},
    rightArm: {shFwd: 8, down: 56, fwd: 42, across: 28, twist: 20, elbow: 84, forearmTwist: 16, fingers: 'idle'},
    leftLeg: {fwd: 120, splay: 6, turnout: 4, knee: 122, footPitch: 12},
    rightLeg: {fwd: 80, splay: 34, turnout: 64, knee: 128, footPitch: 24},
  }),

  // 21. Lying Face Up — Sleep_Aomuke: lying flat on back, forearms resting peacefully across stomach
  sleepFaceUp: staticPose({
    hips: [-88, 0, 0],
    hipsPos: [0, -0.78, 0],
    spine: [2, 0, 0],
    head: [6, 0, 0],
    leftArm: {down: 74, fwd: 0, across: 16, twist: 44, elbow: 76, forearmTwist: 18, fingers: 'idle'},
    rightArm: {down: 74, fwd: 0, across: 16, twist: 44, elbow: 76, forearmTwist: 18, fingers: 'idle'},
    leftLeg: {fwd: -2, spread: 6, turnout: 10, knee: 6, footPitch: 24},
    rightLeg: {fwd: -2, spread: 6, turnout: 10, knee: 6, footPitch: 24},
  }),

  // 22. Lying Sprawled — Sleep_Dainoji: flat on back in a carefree starfish sprawl (arms & legs spread wide)
  sleepSprawled: staticPose({
    hips: [-88, 0, 0],
    hipsPos: [0, -0.78, 0],
    head: [4, 0, -10],
    leftArm: {down: 18, fwd: -4, across: -6, twist: -30, elbow: 18, forearmTwist: -24, fingers: 'open'},
    rightArm: {down: 18, fwd: -4, across: -6, twist: -30, elbow: 18, forearmTwist: -24, fingers: 'open'},
    leftLeg: {fwd: -2, spread: 24, turnout: 18, knee: 8, footPitch: 24},
    rightLeg: {fwd: -2, spread: 24, turnout: 18, knee: 8, footPitch: 24},
  }),

  // 23. Head Lying On Left Arm — Sleep_Hidariudemakura: lying on back with left arm flat on floor behind head as pillow
  sleepHeadOnLeftArm: staticPose({
    hips: [-88, 0, 10],
    hipsPos: [0, -0.78, 0],
    spine: [2, 0, -4],
    head: [6, 8, -10],
    leftArm: {shUp: 10, shFwd: -6, down: -36, fwd: -8, across: -8, twist: -116, elbow: 112, forearmTwist: -10, fingers: 'idle'},
    rightArm: {down: 74, fwd: 0, across: 14, twist: 40, elbow: 62, fingers: 'idle'},
    leftLeg: {fwd: 4, spread: 8, turnout: 10, knee: 12, footPitch: 22},
    rightLeg: {fwd: 8, spread: 6, turnout: 12, knee: 18, footPitch: 22},
  }),

  // 24. Lying Face Up With Knees Bent — Sleep_Hizatate: lying on back with both knees bent up, hands flat behind head
  sleepFaceUpKneesBent: staticPose({
    hips: [-88, 0, 0],
    hipsPos: [0, -0.78, 0],
    spine: [4, 0, 0],
    chest: [4, 0, 0],
    head: [10, 0, 0],
    leftArm: {shUp: 10, shFwd: -6, down: -34, fwd: -8, across: -8, twist: -116, elbow: 116, fingers: 'idle'},
    rightArm: {shUp: 10, shFwd: -6, down: -34, fwd: -8, across: -8, twist: -116, elbow: 116, fingers: 'idle'},
    leftLeg: {fwd: 56, splay: 8, turnout: 6, knee: 96, footPitch: 12},
    rightLeg: {fwd: 56, splay: 8, turnout: 6, knee: 96, footPitch: 12},
  }),

  // 25. Head Lying On Right Arm — Sleep_Migiudemakura: mirror of Left Arm pillow
  sleepHeadOnRightArm: staticPose({
    hips: [-88, 0, -10],
    hipsPos: [0, -0.78, 0],
    spine: [2, 0, 4],
    head: [6, -8, 10],
    leftArm: {down: 74, fwd: 0, across: 14, twist: 40, elbow: 62, fingers: 'idle'},
    rightArm: {shUp: 10, shFwd: -6, down: -36, fwd: -8, across: -8, twist: -116, elbow: 112, forearmTwist: -10, fingers: 'idle'},
    leftLeg: {fwd: 8, spread: 6, turnout: 12, knee: 18, footPitch: 22},
    rightLeg: {fwd: 4, spread: 8, turnout: 10, knee: 12, footPitch: 22},
  }),

  // 26. Lying Relaxed — Sleep_Nesoberi: lounging lazily on stomach propped on forearms/elbows, one knee bent up
  sleepRelaxed: staticPose({
    hips: [86, 0, 8],
    hipsPos: [0, -0.78, 0],
    spine: [-14, 0, -4],
    chest: [-18, 0, -4],
    neck: [-10, 0, 0],
    head: [-14, 0, -6],
    leftArm: {shUp: 4, shFwd: 8, down: 52, fwd: 62, across: 18, twist: 10, elbow: 84, forearmTwist: 16, hand: [0, 0, -24], fingers: 'open'},
    rightArm: {shUp: 4, shFwd: 8, down: 52, fwd: 62, across: 18, twist: 10, elbow: 84, forearmTwist: 16, hand: [0, 0, -24], fingers: 'open'},
    leftLeg: {fwd: -4, spread: 8, knee: 22, footPitch: 36},
    rightLeg: {fwd: -6, spread: 10, knee: 64, footPitch: 42},
  }),

  // 27. Lying Face Down — Sleep_Utsubuse: lying flat on stomach, head resting sideways on folded arms
  sleepFaceDown: staticPose({
    hips: [88, 0, 0],
    hipsPos: [0, -0.78, 0],
    spine: [-4, 0, 0],
    chest: [-4, 0, 0],
    head: [-10, 36, -8],
    leftArm: {shUp: 6, down: -12, fwd: 18, across: 34, twist: -22, elbow: 118, forearmTwist: 18, fingers: 'idle'},
    rightArm: {shUp: 6, down: -12, fwd: 18, across: 34, twist: -22, elbow: 118, forearmTwist: 18, fingers: 'idle'},
    leftLeg: {fwd: -4, spread: 8, turnout: -6, knee: 8, footPitch: 44},
    rightLeg: {fwd: -4, spread: 8, turnout: -6, knee: 8, footPitch: 44},
  }),
};
