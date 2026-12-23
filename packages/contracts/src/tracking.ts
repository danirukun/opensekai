import {z} from 'zod';
import type {Id,Quat,Vec3} from './types';
import {ARKIT_NAMES,type ArkitName} from './expressions';
import {OVERLAY_POSE_IDS,type OverlayPoseId} from './pose-catalog';
export const HUMANOID_BONES=['hips','spine','chest','upperChest','neck','head','leftEye','rightEye','jaw','leftUpperLeg','leftLowerLeg','leftFoot','leftToes','rightUpperLeg','rightLowerLeg','rightFoot','rightToes','leftShoulder','leftUpperArm','leftLowerArm','leftHand','rightShoulder','rightUpperArm','rightLowerArm','rightHand',...(['left','right'] as const).flatMap(side=>['ThumbMetacarpal','ThumbProximal','ThumbDistal','IndexProximal','IndexIntermediate','IndexDistal','MiddleProximal','MiddleIntermediate','MiddleDistal','RingProximal','RingIntermediate','RingDistal','LittleProximal','LittleIntermediate','LittleDistal'].map(finger=>side+finger))] as [string,...string[]];
// The humanoid parent of each bone; the hips have none. It is equal to `VRMHumanBoneParentMap` of three-vrm
// (`packages/renderer/test/humanoid-parents.test.ts` proves it). A rig can lack a bone: the parent in a skeleton is then
// the nearest ancestor in this table that the rig has (physics slice 1 R8).
const FINGER_PARENTS=(['left','right'] as const).flatMap(side=>[
 [`${side}ThumbMetacarpal`,`${side}Hand`],[`${side}ThumbProximal`,`${side}ThumbMetacarpal`],[`${side}ThumbDistal`,`${side}ThumbProximal`],
 ...['Index','Middle','Ring','Little'].flatMap(finger=>[[`${side}${finger}Proximal`,`${side}Hand`],[`${side}${finger}Intermediate`,`${side}${finger}Proximal`],[`${side}${finger}Distal`,`${side}${finger}Intermediate`]]),
] as [string,string][]);
export const HUMANOID_PARENTS:Readonly<Record<string,string>>=Object.freeze(Object.fromEntries([
 ['spine','hips'],['chest','spine'],['upperChest','chest'],['neck','upperChest'],['head','neck'],['leftEye','head'],['rightEye','head'],['jaw','head'],
 ...(['left','right'] as const).flatMap(side=>[
  [`${side}UpperLeg`,'hips'],[`${side}LowerLeg`,`${side}UpperLeg`],[`${side}Foot`,`${side}LowerLeg`],[`${side}Toes`,`${side}Foot`],
  [`${side}Shoulder`,'upperChest'],[`${side}UpperArm`,`${side}Shoulder`],[`${side}LowerArm`,`${side}UpperArm`],[`${side}Hand`,`${side}LowerArm`],
 ] as [string,string][]),
 ...FINGER_PARENTS,
]));
// Which VMC bone positions the composer keeps. A missing rule means 'all'.
export type VmcPositionRule='all'|'rotationsOnly'|'hipsOnly';
export type TrackingConfig={kind:'vmc';enabled:boolean;bindAddress:string;port:number;senderAddress:string|null;positions?:VmcPositionRule}|{kind:'ifacialmocap';enabled:boolean;bindAddress:string;port:number;phoneAddress:string|null}|{kind:'openseeface';enabled:boolean;bindAddress:string;port:number;senderAddress:string|null}|{kind:'mediapipe';enabled:boolean;deviceId:string;face:boolean;upperBody:boolean;hands:boolean;mirror:boolean}|{kind:'facekit';enabled:boolean;deviceId:string}|{kind:'remote';enabled:boolean;participantId:string;offsetMs:number};
export interface TrackingSmoothing {enabled:boolean;minCutoff:number;beta:number;derivativeCutoff:number}
export const DEFAULT_TRACKING_SMOOTHING:Readonly<TrackingSmoothing>=Object.freeze({enabled:true,minCutoff:5,beta:.5,derivativeCutoff:1});
// A guest already smoothed its pose, so the host smooths it less: a higher cutoff keeps more of the motion.
export const DEFAULT_REMOTE_SMOOTHING:Readonly<TrackingSmoothing>=Object.freeze({...DEFAULT_TRACKING_SMOOTHING,minCutoff:10});
/** The smoothing of a source that has no stored values. */
export const defaultSmoothing=(kind:TrackingConfig['kind']):Readonly<TrackingSmoothing>=>kind==='remote'?DEFAULT_REMOTE_SMOOTHING:DEFAULT_TRACKING_SMOOTHING;
export type AvatarIdle = {kind:'builtin';enabled:boolean;pose?:OverlayPoseId} | {kind:'clip';enabled:boolean;assetId:Id}
export interface IdleBone {rotation:Quat;space:'normalized';position?:Vec3}
// The parts of a character that tracking can drive (TRK-05 slice 2). The order is the stored order of `trackedParts`.
export const BODY_PARTS=['head','body','leftArm','rightArm','leftFingers','rightFingers','leftLeg','rightLeg'] as const;
export type BodyPart=typeof BODY_PARTS[number];
export interface AvatarBodyTracking {movementIntensity:number;trackedParts:BodyPart[]}
export const DEFAULT_AVATAR_BODY_TRACKING:Readonly<AvatarBodyTracking>=Object.freeze({movementIntensity:1,trackedParts:Object.freeze([...BODY_PARTS]) as unknown as BodyPart[]});
const PART_BONES:Record<string,BodyPart>=Object.fromEntries([
 ...['neck','head'].map(bone=>[bone,'head']),
 ...['hips','spine','chest','upperChest'].map(bone=>[bone,'body']),
 ...(['left','right'] as const).flatMap(side=>[
  ...['Shoulder','UpperArm','LowerArm','Hand'].map(bone=>[side+bone,side+'Arm']),
  ...['UpperLeg','LowerLeg','Foot','Toes'].map(bone=>[side+bone,side+'Leg']),
 ]),
]);
/** The part of a humanoid bone. Null for the eye and jaw bones, which follow the face and belong to no part, and for a name that is not a humanoid bone. */
export const bodyPartOf=(bone:string):BodyPart|null=>Object.hasOwn(PART_BONES,bone)?PART_BONES[bone]!:/^left(Thumb|Index|Middle|Ring|Little)(Metacarpal|Proximal|Intermediate|Distal)$/.test(bone)&&HUMANOID_BONES.includes(bone)?'leftFingers':/^right(Thumb|Index|Middle|Ring|Little)(Metacarpal|Proximal|Intermediate|Distal)$/.test(bone)&&HUMANOID_BONES.includes(bone)?'rightFingers':null;
/** The stored form: no group for the default, and the parts in the `BODY_PARTS` order without duplicates. */
export function normalizeBodyTracking(body:AvatarBodyTracking|undefined):AvatarBodyTracking|undefined {
 if(!body)return undefined;
 const trackedParts=BODY_PARTS.filter(part=>body.trackedParts.includes(part));
 return body.movementIntensity===1&&trackedParts.length===BODY_PARTS.length?undefined:{movementIntensity:body.movementIntensity,trackedParts};
}
export interface AvatarTracking {bodySourceId:Id|null;faceSourceId:Id|null;fingersSourceId?:Id|null;body?:AvatarBodyTracking}
export const CALIBRATION_BONES=['hips','spine','chest','upperChest','neck','head'] as const;
export type CalibrationBone=typeof CALIBRATION_BONES[number];
export interface TrackingCalibration {bones:Partial<Record<CalibrationBone,{rotation:Quat;space:'raw'|'normalized'}>>;headPosition?:Vec3}
export interface BlendShapeRange {inputMin:number;inputMax:number;outputMin:number;outputMax:number}
export interface TrackingMapping {headIntensity:number;headOffset:Vec3;eyeIntensity:number;blendShapeSensitivity:number;linkedBlink:boolean;blendShapes:Partial<Record<typeof ARKIT_NAMES[number],BlendShapeRange>>;useEyeBones?:boolean}
export const DEFAULT_TRACKING_MAPPING:Readonly<TrackingMapping>=Object.freeze({headIntensity:1,headOffset:[0,0,0] as Vec3,eyeIntensity:1,blendShapeSensitivity:1,linkedBlink:false,blendShapes:{}});
// These kinds give a head and a face only, so an avatar can use them only in the face slot.
export const FACE_ONLY_TRACKING_KINDS:readonly TrackingConfig['kind'][]=['ifacialmocap','openseeface','facekit'];
export const FINGER_BONES=HUMANOID_BONES.filter(name=>/^(left|right)(Thumb|Index|Middle|Ring|Little)/.test(name));
export interface TrackingBone {rotation:Quat;space:'raw'|'normalized';position?:Vec3;weight?:number}
export interface TrackingSample {sourceId:Id;generation:number;receivedAtMs:number;bones:Record<string,TrackingBone>;expressions:Record<string,number>;root?:{position:Vec3;rotation:Quat};headPosition?:Vec3}
export interface TrackingStatus {sourceId:Id;generation:number;state:'stopped'|'waiting'|'receiving'|'stale'|'error'|'unavailable'|'permissionNeeded';packets:number;invalidPackets:number;lastReceivedAtMs:number|null;error:string|null;inferenceMs?:number;unmatchedPackets?:number}
// The states in which a source cannot give samples until the user acts.
export const FAILED_TRACKING_STATES=['error','unavailable','permissionNeeded'] as const;
export interface TrackingProbeParams {sourceId:Id;resetPeaks?:boolean}
export interface TrackingProbe {sourceId:Id;generation:number;state:TrackingStatus['state'];values:Partial<Record<ArkitName,number>>;peaks:Partial<Record<ArkitName,number>>;presentChannels:ArkitName[];eyeBones:boolean}
export interface TrackingUpdate {samples:TrackingSample[];statuses:TrackingStatus[]}
export interface AvatarPose {avatarId:Id;baseBones?:Record<string,IdleBone>;bones:Record<string,TrackingBone>;expressions:Record<string,number>;root?:{position:Vec3;rotation:Quat};boneOffsets?:Record<string,Quat>;boneTranslations?:Record<string,Vec3>;boneScales?:Record<string,number>;headPosition?:Vec3}
const n=z.number().finite(),u=n.int().nonnegative().max(Number.MAX_SAFE_INTEGER),id=z.string().min(1).max(256);
const ip=z.union([z.ipv4(),z.ipv6()]);
const trackingState=z.enum(['stopped','waiting','receiving','stale','error','unavailable','permissionNeeded']);
const vec=z.tuple([n,n,n]),quat=z.tuple([n,n,n,n]).refine(q=>Math.abs(Math.hypot(...q)-1)<=.001);
export const TrackingSmoothingSchema=z.strictObject({enabled:z.boolean(),minCutoff:n.min(.01).max(120),beta:n.min(0).max(100),derivativeCutoff:n.min(.01).max(120)});
export const TrackingConfigSchema=z.discriminatedUnion('kind',[
 z.strictObject({kind:z.literal('vmc'),enabled:z.boolean(),bindAddress:ip,port:n.int().min(1).max(65535),senderAddress:ip.nullable(),positions:z.enum(['all','rotationsOnly','hipsOnly']).optional()}),
 z.strictObject({kind:z.literal('ifacialmocap'),enabled:z.boolean(),bindAddress:ip,port:n.int().min(1).max(65535),phoneAddress:ip.nullable()}),
 z.strictObject({kind:z.literal('openseeface'),enabled:z.boolean(),bindAddress:ip,port:n.int().min(1).max(65535),senderAddress:ip.nullable()}),
 z.strictObject({kind:z.literal('mediapipe'),enabled:z.boolean(),deviceId:z.string().max(512),face:z.boolean(),upperBody:z.boolean(),hands:z.boolean(),mirror:z.boolean()}).refine(c=>!c.enabled||c.face||c.upperBody||c.hands),
 z.strictObject({kind:z.literal('facekit'),enabled:z.boolean(),deviceId:z.string().max(512)}),
 z.strictObject({kind:z.literal('remote'),enabled:z.boolean(),participantId:z.string().max(64),offsetMs:z.number().int().min(0).max(2000).multipleOf(100)})
]);
export const AvatarIdleSchema=z.discriminatedUnion('kind',[
 z.strictObject({kind:z.literal('builtin'),enabled:z.boolean(),pose:z.enum(OVERLAY_POSE_IDS).optional()}),
 z.strictObject({kind:z.literal('clip'),enabled:z.boolean(),assetId:id}),
]);
export const AvatarBodyTrackingSchema=z.strictObject({movementIntensity:n.min(0).max(2),trackedParts:z.array(z.enum(BODY_PARTS)).max(BODY_PARTS.length).refine(v=>new Set(v).size===v.length)});
export const AvatarTrackingSchema=z.strictObject({bodySourceId:id.nullable(),faceSourceId:id.nullable(),fingersSourceId:id.nullable().optional(),body:AvatarBodyTrackingSchema.optional()});
const calibrationBone=z.strictObject({rotation:quat,space:z.enum(['raw','normalized'])});
export const TrackingCalibrationSchema=z.strictObject({bones:z.partialRecord(z.enum(CALIBRATION_BONES),calibrationBone).refine(v=>{const size=Object.keys(v).length;return size>=1&&size<=6;}),headPosition:vec.optional()});
export const BlendShapeRangeSchema=z.strictObject({inputMin:n.min(0).max(1),inputMax:n.min(0).max(1),outputMin:n.min(0).max(1),outputMax:n.min(0).max(1)}).refine(r=>r.inputMin<r.inputMax&&r.outputMin<=r.outputMax);
const degrees=n.min(-90).max(90);
export const TrackingMappingSchema=z.strictObject({headIntensity:n.min(0).max(2),headOffset:z.tuple([degrees,degrees,degrees]),eyeIntensity:n.min(0).max(2),blendShapeSensitivity:n.min(0).max(3),linkedBlink:z.boolean(),blendShapes:z.partialRecord(z.enum(ARKIT_NAMES),BlendShapeRangeSchema),useEyeBones:z.boolean().optional()});
export const TrackingBoneSchema=z.strictObject({rotation:quat,space:z.enum(['raw','normalized']),position:vec.optional(),weight:n.min(0).max(1).optional()});
const bones=z.record(z.string().refine(name=>HUMANOID_BONES.includes(name)),TrackingBoneSchema).refine(v=>Object.keys(v).length<=64);
const expressions=z.record(z.string().min(1).max(128),n.min(0).max(1)).refine(v=>Object.keys(v).length<=64);
const root=z.strictObject({position:vec,rotation:quat});
export const TrackingSampleSchema=z.strictObject({sourceId:id,generation:u,receivedAtMs:n.nonnegative().max(Number.MAX_SAFE_INTEGER),bones,expressions,root:root.optional(),headPosition:vec.optional()});
export const TrackingStatusSchema=z.strictObject({sourceId:id,generation:u,state:trackingState,packets:u,invalidPackets:u,lastReceivedAtMs:n.nonnegative().max(Number.MAX_SAFE_INTEGER).nullable(),error:z.string().max(512).nullable(),inferenceMs:n.nonnegative().max(60000).optional(),unmatchedPackets:u.optional()});
export const TrackingUpdateSchema=z.strictObject({samples:z.array(TrackingSampleSchema).max(4),statuses:z.array(TrackingStatusSchema).max(4)}).refine(v=>new Set(v.samples.map(s=>s.sourceId)).size===v.samples.length&&new Set(v.statuses.map(s=>s.sourceId)).size===v.statuses.length);
const unit=n.min(0).max(1);
export const TrackingProbeParamsSchema=z.strictObject({sourceId:id,resetPeaks:z.boolean().optional()});
export const TrackingProbeSchema=z.strictObject({sourceId:id,generation:u,state:trackingState,values:z.partialRecord(z.enum(ARKIT_NAMES),unit),peaks:z.partialRecord(z.enum(ARKIT_NAMES),unit),presentChannels:z.array(z.enum(ARKIT_NAMES)).max(ARKIT_NAMES.length).refine(v=>new Set(v).size===v.length),eyeBones:z.boolean()});
const baseBones=z.record(z.string().refine(name=>HUMANOID_BONES.includes(name)),z.strictObject({rotation:quat,space:z.literal('normalized'),position:vec.optional()})).refine(v=>Object.keys(v).length<=64);
const boneOffsets=z.record(z.string().refine(name=>HUMANOID_BONES.includes(name)),quat).refine(v=>Object.keys(v).length<=55);
const boneTranslations=z.record(z.string().refine(name=>HUMANOID_BONES.includes(name)),vec).refine(v=>Object.keys(v).length<=55);
const boneScales=z.record(z.string().refine(name=>HUMANOID_BONES.includes(name)),n.min(.5).max(1.5)).refine(v=>Object.keys(v).length<=55);
export const AvatarPoseSchema=z.strictObject({avatarId:id,baseBones:baseBones.optional(),bones,expressions,root:root.optional(),boneOffsets:boneOffsets.optional(),boneTranslations:boneTranslations.optional(),boneScales:boneScales.optional(),headPosition:vec.optional()});
export function defaultTrackingConfig(kind:TrackingConfig['kind']):TrackingConfig {
 if(kind==='vmc')return {kind,enabled:false,bindAddress:'127.0.0.1',port:39539,senderAddress:null};
 if(kind==='ifacialmocap')return {kind,enabled:false,bindAddress:'0.0.0.0',port:49983,phoneAddress:null};
 if(kind==='openseeface')return {kind,enabled:false,bindAddress:'127.0.0.1',port:11573,senderAddress:null};
 if(kind==='facekit')return {kind,enabled:false,deviceId:''};
 if(kind==='remote')return {kind,enabled:false,participantId:'',offsetMs:0};
 return {kind,enabled:false,deviceId:'',face:true,upperBody:true,hands:false,mirror:false};
}
