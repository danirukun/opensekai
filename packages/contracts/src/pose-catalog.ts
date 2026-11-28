export type BuiltinPoseCategory = 'faceOnly' | 'idle' | 'layer' | 'emote' | 'sitting';

export const BUILTIN_POSE_CATEGORY_LABELS: Readonly<Record<BuiltinPoseCategory, string>> = Object.freeze({
  faceOnly: 'Face-Only',
  idle: 'Standing',
  layer: 'Layer',
  emote: 'Emote',
  sitting: 'Sitting & Lying',
});

type MaskPart = 'head' | 'body' | 'leftArm' | 'rightArm' | 'leftFingers' | 'rightFingers' | 'leftLeg' | 'rightLeg';

const ARMS_MASK: readonly MaskPart[] = ['leftArm', 'rightArm', 'leftFingers', 'rightFingers'];
const HEAD_BODY_MASK: readonly MaskPart[] = ['head', 'body'];
const UPPER_MASK: readonly MaskPart[] = ['head', 'body', 'leftArm', 'rightArm', 'leftFingers', 'rightFingers'];
const FULL_MASK: readonly MaskPart[] = ['head', 'body', 'leftArm', 'rightArm', 'leftFingers', 'rightFingers', 'leftLeg', 'rightLeg'];

export interface BuiltinPoseMeta {
  readonly id: OverlayPoseId;
  readonly label: string;
  readonly category: BuiltinPoseCategory;
  readonly animated: boolean;
  readonly defaultMask: readonly MaskPart[];
}

export const OVERLAY_POSE_IDS = [
  // Face-Only (5)
  'rest',
  'selfie',
  'wave',
  'mic',
  'controller',
  // Standing Idles (30 — Warudo AGIA 01_Idles parity)
  'idleAngryHandsOnWaist',
  'idleAngryFistsFront',
  'idleBoyishRightHandOnNeck',
  'idleBraveHandOnChest',
  'idleCalmHandsOnBack',
  'idleCalmHandsOnFront',
  'idleCat',
  'idleClassyLeftHandOnWaist',
  'idleConcernRightHandFront',
  'idleCry',
  'idleCuteHandsOnFront',
  'idleCuteHandsStickOut',
  'idleCuteLeaningForward',
  'idleDeny',
  'idleEnergeticRightFistUp',
  'idleEnergeticRightHandPeace',
  'idleEnergeticFlex',
  'idleFedUpSlouching',
  'idleFedUpRightHandOnFace',
  'idleGeneric',
  'idleLaugh',
  'idlePitiableRightHandOnBackHead',
  'idlePointFinger',
  'idleSexyRightHandPointyFinger',
  'idleSexyPose',
  'idleSexyLeanForward',
  'idleStressHandsOnBackHead',
  'idleSurpriseHandsOpenFront',
  'idleThink',
  'idleWhat',
  // Layers (13 — Warudo AGIA 02_Layers parity)
  'layerLaughDown',
  'layerLaughUp',
  'layerLookAway',
  'layerLookAwayAngry',
  'layerNodOnce',
  'layerNodTwice',
  'layerShakeBody',
  'layerShakeHead',
  'layerSurprise',
  'layerSwingBody',
  'layerTiltNeck',
  'layerTurnLeft',
  'layerTurnRight',
  // Movement & Emotes (10 — Warudo AGIA 03_Others parity)
  'emoteCat',
  'emoteCute',
  'emoteEnergetic',
  'emotePointFinger',
  'emoteRun',
  'emoteWalk',
  'emoteWaveArm',
  'emoteWaveHand',
  'emoteWaveHands',
  'emoteWhat',
  // Sitting & Lying (27 — Warudo KawaiiSitting parity)
  'sitCrossLeggedMale',
  'sitCrossLeggedFemale',
  'sitTailorMale',
  'sitTailorFemale',
  'sitHoldingLegs',
  'sitDogeza1',
  'sitDogeza2',
  'sitKneelingMale',
  'sitKneelingFemale',
  'sitNormalMale',
  'sitNormalFemale',
  'sitW',
  'sitSeizaMale',
  'sitSeizaFemale',
  'sitStraightLegsMale',
  'sitStraightLegsFemale',
  'sitHuggingKneesMale',
  'sitHuggingKneesFemale',
  'sitTatehizaMale',
  'sitTatehizaFemale',
  'sleepFaceUp',
  'sleepSprawled',
  'sleepHeadOnLeftArm',
  'sleepFaceUpKneesBent',
  'sleepHeadOnRightArm',
  'sleepRelaxed',
  'sleepFaceDown',
] as const;

export type OverlayPoseId = (typeof OVERLAY_POSE_IDS)[number];

const entry = (
  id: OverlayPoseId,
  label: string,
  category: BuiltinPoseCategory,
  animated: boolean,
  defaultMask: readonly MaskPart[],
): BuiltinPoseMeta => Object.freeze({id, label, category, animated, defaultMask});

export const BUILTIN_POSE_CATALOG: readonly BuiltinPoseMeta[] = Object.freeze([
  // Face-Only (5)
  entry('rest', 'Rest', 'faceOnly', false, ARMS_MASK),
  entry('selfie', 'Selfie', 'faceOnly', false, ARMS_MASK),
  entry('wave', 'Wave', 'faceOnly', true, ARMS_MASK),
  entry('mic', 'Mic', 'faceOnly', false, ARMS_MASK),
  entry('controller', 'Controller', 'faceOnly', false, ARMS_MASK),
  // Standing Idles (30)
  entry('idleAngryHandsOnWaist', 'Angry, Hands On Waist', 'idle', false, FULL_MASK),
  entry('idleAngryFistsFront', 'Angry, Fists Front', 'idle', false, FULL_MASK),
  entry('idleBoyishRightHandOnNeck', 'Boyish, Right Hand On Neck', 'idle', false, FULL_MASK),
  entry('idleBraveHandOnChest', 'Brave, Hand On Chest', 'idle', false, FULL_MASK),
  entry('idleCalmHandsOnBack', 'Calm, Hands On Back', 'idle', false, FULL_MASK),
  entry('idleCalmHandsOnFront', 'Calm, Hands On Front', 'idle', false, FULL_MASK),
  entry('idleCat', 'Cat', 'idle', false, FULL_MASK),
  entry('idleClassyLeftHandOnWaist', 'Classy, Left Hand On Waist', 'idle', false, FULL_MASK),
  entry('idleConcernRightHandFront', 'Concern, Right Hand Front', 'idle', false, FULL_MASK),
  entry('idleCry', 'Cry', 'idle', true, FULL_MASK),
  entry('idleCuteHandsOnFront', 'Cute, Hands On Front', 'idle', false, FULL_MASK),
  entry('idleCuteHandsStickOut', 'Cute, Hands Stick Out', 'idle', false, FULL_MASK),
  entry('idleCuteLeaningForward', 'Cute, Leaning Forward', 'idle', false, FULL_MASK),
  entry('idleDeny', 'Deny', 'idle', true, FULL_MASK),
  entry('idleEnergeticRightFistUp', 'Energetic, Right Fist Up', 'idle', false, FULL_MASK),
  entry('idleEnergeticRightHandPeace', 'Energetic, Right Hand Peace', 'idle', false, FULL_MASK),
  entry('idleEnergeticFlex', 'Energetic, Flex', 'idle', false, FULL_MASK),
  entry('idleFedUpSlouching', 'Fed Up, Slouching', 'idle', false, FULL_MASK),
  entry('idleFedUpRightHandOnFace', 'Fed Up, Right Hand On Face', 'idle', false, FULL_MASK),
  entry('idleGeneric', 'Generic', 'idle', false, FULL_MASK),
  entry('idleLaugh', 'Laugh', 'idle', true, FULL_MASK),
  entry('idlePitiableRightHandOnBackHead', 'Pitiable, Right Hand On Back Head', 'idle', false, FULL_MASK),
  entry('idlePointFinger', 'Point Finger', 'idle', false, FULL_MASK),
  entry('idleSexyRightHandPointyFinger', 'Sexy, Right Hand Pointy Finger', 'idle', false, FULL_MASK),
  entry('idleSexyPose', 'Sexy, Pose', 'idle', false, FULL_MASK),
  entry('idleSexyLeanForward', 'Sexy, Lean Forward', 'idle', false, FULL_MASK),
  entry('idleStressHandsOnBackHead', 'Stress, Hands On Back Head', 'idle', false, FULL_MASK),
  entry('idleSurpriseHandsOpenFront', 'Surprise, Hands Open Front', 'idle', false, FULL_MASK),
  entry('idleThink', 'Think', 'idle', false, FULL_MASK),
  entry('idleWhat', 'What', 'idle', false, FULL_MASK),
  // Layers (13)
  entry('layerLaughDown', 'Laugh Down', 'layer', true, UPPER_MASK),
  entry('layerLaughUp', 'Laugh Up', 'layer', true, UPPER_MASK),
  entry('layerLookAway', 'Look Away', 'layer', false, HEAD_BODY_MASK),
  entry('layerLookAwayAngry', 'Look Away Angry', 'layer', false, HEAD_BODY_MASK),
  entry('layerNodOnce', 'Nod Once', 'layer', true, HEAD_BODY_MASK),
  entry('layerNodTwice', 'Nod Twice', 'layer', true, HEAD_BODY_MASK),
  entry('layerShakeBody', 'Shake Body', 'layer', true, UPPER_MASK),
  entry('layerShakeHead', 'Shake Head', 'layer', true, HEAD_BODY_MASK),
  entry('layerSurprise', 'Surprise', 'layer', true, UPPER_MASK),
  entry('layerSwingBody', 'Swing Body', 'layer', true, UPPER_MASK),
  entry('layerTiltNeck', 'Tilt Neck', 'layer', false, HEAD_BODY_MASK),
  entry('layerTurnLeft', 'Turn Left', 'layer', false, HEAD_BODY_MASK),
  entry('layerTurnRight', 'Turn Right', 'layer', false, HEAD_BODY_MASK),
  // Movement & Emotes (10)
  entry('emoteCat', 'Cat Emote', 'emote', true, FULL_MASK),
  entry('emoteCute', 'Cute Emote', 'emote', true, FULL_MASK),
  entry('emoteEnergetic', 'Energetic', 'emote', true, FULL_MASK),
  entry('emotePointFinger', 'Point Finger Emote', 'emote', true, FULL_MASK),
  entry('emoteRun', 'Run', 'emote', true, FULL_MASK),
  entry('emoteWalk', 'Walk', 'emote', true, FULL_MASK),
  entry('emoteWaveArm', 'Wave Arm', 'emote', true, UPPER_MASK),
  entry('emoteWaveHand', 'Wave Hand', 'emote', true, UPPER_MASK),
  entry('emoteWaveHands', 'Wave Hands', 'emote', true, UPPER_MASK),
  entry('emoteWhat', 'What Emote', 'emote', true, FULL_MASK),
  // Sitting & Lying (27)
  entry('sitCrossLeggedMale', 'Sitting Cross-legged (Male)', 'sitting', false, FULL_MASK),
  entry('sitCrossLeggedFemale', 'Sitting Cross-legged (Female)', 'sitting', false, FULL_MASK),
  entry('sitTailorMale', 'Tailor Sitting (Male)', 'sitting', false, FULL_MASK),
  entry('sitTailorFemale', 'Tailor Sitting (Female)', 'sitting', false, FULL_MASK),
  entry('sitHoldingLegs', 'Holding Legs', 'sitting', false, FULL_MASK),
  entry('sitDogeza1', 'Dogeza 1', 'sitting', false, FULL_MASK),
  entry('sitDogeza2', 'Dogeza 2', 'sitting', false, FULL_MASK),
  entry('sitKneelingMale', 'Kneeling Down (Male)', 'sitting', false, FULL_MASK),
  entry('sitKneelingFemale', 'Kneeling Down (Female)', 'sitting', false, FULL_MASK),
  entry('sitNormalMale', 'Sitting (Male)', 'sitting', false, FULL_MASK),
  entry('sitNormalFemale', 'Sitting (Female)', 'sitting', false, FULL_MASK),
  entry('sitW', 'W-Sitting', 'sitting', false, FULL_MASK),
  entry('sitSeizaMale', 'Seiza (Male)', 'sitting', false, FULL_MASK),
  entry('sitSeizaFemale', 'Seiza (Female)', 'sitting', false, FULL_MASK),
  entry('sitStraightLegsMale', 'Sitting With Straight Legs (Male)', 'sitting', false, FULL_MASK),
  entry('sitStraightLegsFemale', 'Sitting With Straight Legs (Female)', 'sitting', false, FULL_MASK),
  entry('sitHuggingKneesMale', 'Hugging Knees To Chest (Male)', 'sitting', false, FULL_MASK),
  entry('sitHuggingKneesFemale', 'Hugging Knees To Chest (Female)', 'sitting', false, FULL_MASK),
  entry('sitTatehizaMale', 'Tatehiza (Male)', 'sitting', false, FULL_MASK),
  entry('sitTatehizaFemale', 'Tatehiza (Female)', 'sitting', false, FULL_MASK),
  entry('sleepFaceUp', 'Lying Face Up', 'sitting', false, FULL_MASK),
  entry('sleepSprawled', 'Lying Sprawled', 'sitting', false, FULL_MASK),
  entry('sleepHeadOnLeftArm', 'Head Lying On Left Arm', 'sitting', false, FULL_MASK),
  entry('sleepFaceUpKneesBent', 'Lying Face Up With Knees Bent', 'sitting', false, FULL_MASK),
  entry('sleepHeadOnRightArm', 'Head Lying On Right Arm', 'sitting', false, FULL_MASK),
  entry('sleepRelaxed', 'Lying Relaxed', 'sitting', false, FULL_MASK),
  entry('sleepFaceDown', 'Lying Face Down', 'sitting', false, FULL_MASK),
]);

const CATALOG_BY_ID: ReadonlyMap<OverlayPoseId, BuiltinPoseMeta> = new Map(
  BUILTIN_POSE_CATALOG.map(meta => [meta.id, meta]),
);

export const builtinPoseMeta = (id: OverlayPoseId): BuiltinPoseMeta => CATALOG_BY_ID.get(id)!;

export const builtinPoseLabel = (id: OverlayPoseId): string => {
  const meta = CATALOG_BY_ID.get(id)!;
  return meta.category === 'faceOnly' ? meta.label : `${BUILTIN_POSE_CATEGORY_LABELS[meta.category]} — ${meta.label}`;
};
