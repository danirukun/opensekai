import type {TrackingSample} from '@opensekai/contracts';
// Debug data of one MediaPipe frame for the Diagnostics section (MediaPipe hands R6). Image space, no pixels.
export type DebugPoint=readonly [x:number,y:number,visible:boolean];
export interface DebugHand {label:string;score:number;points:readonly DebugPoint[]}
export interface MediaPipeDebug {
 width:number;height:number;
 face:boolean;
 pose:readonly DebugPoint[]|null;
 hands:readonly DebugHand[];
 /** What the frame sent, after mirror: the side is the character side. */
 sent:{chest:boolean;arms:Side[];handBones:Record<Side,number>};
}
export type Side='left'|'right';
interface RawLandmark {x:number;y:number;visibility?:number}
const SIDE_BONE=/^(left|right)(Hand|Thumb|Index|Middle|Ring|Little)/;

/** The bones of the sample that the Diagnostics section counts. */
export function sentBones(sample:Pick<TrackingSample,'bones'>):MediaPipeDebug['sent']{
 const handBones:Record<Side,number>={left:0,right:0};
 for(const name of Object.keys(sample.bones)){const match=SIDE_BONE.exec(name);if(match)handBones[match[1] as Side]++;}
 return {chest:'chest' in sample.bones,arms:(['left','right'] as const).filter(side=>side+'LowerArm' in sample.bones),handBones};
}

const toPoint=(gated:boolean)=>(p:RawLandmark):DebugPoint=>[p.x,p.y,!gated||(p.visibility??1)>=.5];
/** Builds the debug data from the image landmarks of the models. Pose points keep the visibility gate of the retargeter; hand points have none. */
export function buildDebug(input:{width:number;height:number;face:boolean;pose?:readonly RawLandmark[];hands?:readonly {landmarks:readonly RawLandmark[];label:string;score:number}[]},sample:Pick<TrackingSample,'bones'>):MediaPipeDebug{
 return {width:input.width,height:input.height,face:input.face,pose:input.pose?.map(toPoint(true))??null,
  hands:(input.hands??[]).map(hand=>({label:hand.label,score:hand.score,points:hand.landmarks.map(toPoint(false))})),sent:sentBones(sample)};
}

// Pose: shoulders, arms, torso. Hands: the 21 landmarks of the MediaPipe hand model.
export const POSE_LINKS:readonly (readonly [number,number])[]=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24]];
export const HAND_LINKS:readonly (readonly [number,number])[]=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[0,17],[17,18],[18,19],[19,20]];

export interface DebugRows {pose:string;hands:string;arms:string;handBones:string}
const sideLabel=(side:Side)=>side==='left'?'Left':'Right';
/** The text rows of the Diagnostics section. `null` debug means no frame yet. */
export function debugRows(debug:MediaPipeDebug|null,config:{upperBody:boolean;hands:boolean}):DebugRows{
 const unknown='—';
 const pose=!config.upperBody?'Off':!debug?unknown:!debug.pose?'None':debug.sent.chest?(debug.pose[23]?.[2]&&debug.pose[24]?.[2]?'Shoulders and hips':'Shoulders'):'Not enough points';
 const hands=!config.hands?'Off':!debug?unknown:debug.hands.length===0?'None':debug.hands.map(hand=>`${hand.label||'?'} ${hand.score.toFixed(2)}`).join(', ');
 const arms=!config.upperBody?'Off':!debug?unknown:debug.sent.arms.length===0?'None':debug.sent.arms.map(sideLabel).join(', ');
 const handBones=!config.hands?'Off':!debug?unknown:(['left','right'] as const).map(side=>`${sideLabel(side)} ${debug.sent.handBones[side]}`).join(', ');
 return {pose,hands,arms,handBones};
}
