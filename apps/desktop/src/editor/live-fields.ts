import {ARKIT_NAMES,BODY_PARTS,DEFAULT_AVATAR_BODY_TRACKING,normalizeBodyTracking,DEFAULT_TRACKING_MAPPING,FACE_ONLY_TRACKING_KINDS,LensSchema,TrackingConfigSchema,TrackingMappingSchema} from '@opensekai/contracts';
import type {SceneEntity,TrackingConfig,AvatarIdle,AvatarTracking,AvatarBodyTracking,BodyPart,TrackingStatus,TrackingSmoothing,TrackingMapping,Reply} from '@opensekai/contracts';
export type CameraLens=Extract<SceneEntity,{kind:'camera'}>['lens'];
export type AddKind='camera'|'character'|'environment'|'prop'|'screen'|'directionalLight'|'pointLight'|'spotLight'|'ambientLight'|'haze'|'fpsCounter'|'vmcSender'|TrackingConfig['kind'];
export type Commit<T>=(id:string,value:T,revision:number)=>Promise<unknown>;
export interface LivePropertyCallbacks {onlens?:Commit<CameraLens>;onavatartracking?:Commit<AvatarTracking>;onavataridle?:Commit<AvatarIdle>;ontrackingsmoothing?:Commit<TrackingSmoothing>;ontrackingmapping?:Commit<TrackingMapping>;ontrackingcalibrate?:(id:string,revision:number)=>Promise<Reply<unknown>|undefined>;ontrackingcalibrationreset?:(id:string,revision:number)=>Promise<Reply<unknown>|undefined>;ontrackingconfig?:Commit<TrackingConfig>;ontrackingtoggle?:(id:string,enabled:boolean,revision:number)=>Promise<unknown>;trackingStatus?:TrackingStatus[];localAddresses?:string[];devices?:{deviceId:string;label:string}[]}
// Near and Far stay free-text fields behind Apply (B12 R15); the rest of the physical lens carries over unchanged.
const numOrNaN=(text:string)=>text.trim()===''?NaN:Number(text);
export function parseLens(lens:CameraLens,clips:{near:string;far:string}):CameraLens|null {const parsed=LensSchema.safeParse({...lens,near:numOrNaN(clips.near),far:numOrNaN(clips.far)});return parsed.success?parsed.data:null;}
export function reconcileDraft<T>(previousKey:string|null,source:{entityId:string;revision:number},values:T,base:T):{key:string;values:T}{const key=`${source.entityId}:${source.revision}`;return {key,values:key===previousKey?values:structuredClone(base)};}
export type SourceOption={value:string;label:string;disabled:boolean};
export type SourceChannel='body'|'face'|'fingers';
const slot={body:'bodySourceId',face:'faceSourceId',fingers:'fingersSourceId'} as const;
// A source that another avatar uses in any slot is disabled. The current value of the select stays enabled.
// Only the face slot lists face-only sources (iFacialMocap, OpenSeeFace).
export function sourceOptions(entities:readonly SceneEntity[],channel:SourceChannel,avatarId:string):SourceOption[] {
 const avatars=entities.flatMap(entity=>entity.kind==='avatar'?[entity]:[]);
 const own=avatars.find(avatar=>avatar.id===avatarId)?.tracking?.[slot[channel]]??null;
 const used=new Set(avatars.filter(avatar=>avatar.id!==avatarId).flatMap(avatar=>[avatar.tracking?.bodySourceId,avatar.tracking?.faceSourceId,avatar.tracking?.fingersSourceId]));
 return [{value:'',label:'None',disabled:false},...entities.filter(entity=>entity.kind==='tracking'&&(channel==='face'||!FACE_ONLY_TRACKING_KINDS.includes(entity.config.kind))).map(entity=>({value:entity.id,label:entity.name,disabled:entity.id!==own&&used.has(entity.id)}))];
}
// The characters that bind a source in any slot.
export const sourceUsers=(scene:{entities:readonly SceneEntity[]},sourceId:string):string[]=>
 scene.entities.flatMap(entity=>entity.kind==='avatar'&&[entity.tracking?.bodySourceId,entity.tracking?.faceSourceId,entity.tracking?.fingersSourceId].includes(sourceId)?[entity.id]:[]);
// One select changes one slot; the other two keep their IDs, and the body group stays. An empty finger slot is left out.
export function withSource(tracking:AvatarTracking|undefined,channel:SourceChannel,value:string):AvatarTracking {
 const next={bodySourceId:tracking?.bodySourceId??null,faceSourceId:tracking?.faceSourceId??null,fingersSourceId:tracking?.fingersSourceId??null,[slot[channel]]:value||null};
 const {fingersSourceId,...rest}=next;return {...rest,...(fingersSourceId?{fingersSourceId}:{}),...(tracking?.body?{body:plainBody(tracking.body)}:{})};
}
// Plain copies: the tracking can be a Svelte state proxy, which structuredClone rejects.
const plainBody=(body:AvatarBodyTracking):AvatarBodyTracking=>({movementIntensity:body.movementIntensity,trackedParts:[...body.trackedParts]});
export const bodyPartOptions:readonly {value:BodyPart;label:string}[]=[{value:'head',label:'Head'},{value:'body',label:'Body'},{value:'leftArm',label:'Left Arm'},{value:'rightArm',label:'Right Arm'},{value:'leftFingers',label:'Left Fingers'},{value:'rightFingers',label:'Right Fingers'},{value:'leftLeg',label:'Left Leg'},{value:'rightLeg',label:'Right Leg'}];
// The body group that the Inspector shows: the default for a character without one (TRK-05 slice 2 R8).
export const bodyTrackingOf=(tracking:AvatarTracking|undefined):AvatarBodyTracking=>tracking?.body??DEFAULT_AVATAR_BODY_TRACKING;
// The tracking with a changed body group; the source IDs stay. The default group is left out, as the scene stores it.
export function withBodyTracking(tracking:AvatarTracking|undefined,change:Partial<AvatarBodyTracking>):AvatarTracking {
 const ids:AvatarTracking={bodySourceId:tracking?.bodySourceId??null,faceSourceId:tracking?.faceSourceId??null,...(tracking?.fingersSourceId?{fingersSourceId:tracking.fingersSourceId}:{})};
 const body=normalizeBodyTracking({...plainBody(bodyTrackingOf(tracking)),...change});
 return body?{...ids,body}:ids;
}
export const withBodyPart=(tracking:AvatarTracking|undefined,part:BodyPart,tracked:boolean):AvatarTracking=>
 withBodyTracking(tracking,{trackedParts:BODY_PARTS.filter(item=>item===part?tracked:bodyTrackingOf(tracking).trackedParts.includes(item))});
export type RangeDraft={inputMin:string;inputMax:string;outputMin:string;outputMax:string};
export interface MappingDraft {headIntensity:string;headOffset:[string,string,string];eyeIntensity:string;blendShapeSensitivity:string;linkedBlink:boolean;useEyeBones:boolean;blendShapes:Record<string,RangeDraft>}
const DEFAULT_RANGE={inputMin:0,inputMax:1,outputMin:0,outputMax:1};
// Each ARKit name has a row. A name with no range shows the default range.
export function mappingDraft(mapping:TrackingMapping|undefined):MappingDraft {
 const m=mapping??DEFAULT_TRACKING_MAPPING;
 return {headIntensity:String(m.headIntensity),headOffset:m.headOffset.map(String) as [string,string,string],eyeIntensity:String(m.eyeIntensity),blendShapeSensitivity:String(m.blendShapeSensitivity),linkedBlink:m.linkedBlink,useEyeBones:m.useEyeBones??true,
  blendShapes:Object.fromEntries(ARKIT_NAMES.map(name=>{const r=m.blendShapes[name]??DEFAULT_RANGE;return [name,{inputMin:String(r.inputMin),inputMax:String(r.inputMax),outputMin:String(r.outputMin),outputMax:String(r.outputMax)}];}))};
}
const num=(value:string)=>value.trim()===''?NaN:Number(value);
// Only the named rows become ranges, so an untouched row commits nothing.
export function parseMappingDraft(draft:MappingDraft,ranges:ReadonlySet<string>):TrackingMapping|null {
 const blendShapes=Object.fromEntries([...ranges].map(name=>{const r=draft.blendShapes[name];return [name,r?{inputMin:num(r.inputMin),inputMax:num(r.inputMax),outputMin:num(r.outputMin),outputMax:num(r.outputMax)}:null];}));
 const parsed=TrackingMappingSchema.safeParse({headIntensity:num(draft.headIntensity),headOffset:draft.headOffset.map(num),eyeIntensity:num(draft.eyeIntensity),blendShapeSensitivity:num(draft.blendShapeSensitivity),linkedBlink:draft.linkedBlink,blendShapes,...(draft.useEyeBones?{}:{useEyeBones:false})});
 return parsed.success?parsed.data:null;
}
// The config field that the Inspector shows as the address of a UDP source.
export const addressKey=(config:Exclude<TrackingConfig,{kind:'mediapipe'|'facekit'|'remote'}>)=>config.kind==='ifacialmocap'?'phoneAddress':'senderAddress';
export function parseTrackingConfig(config:TrackingConfig,values:{bindAddress:string;port:string;address:string;offsetMs?:string}):TrackingConfig|null {
 if(config.kind==='remote'){const parsed=TrackingConfigSchema.safeParse({...config,offsetMs:values.offsetMs?.trim()===''?NaN:Number(values.offsetMs)});return parsed.success?parsed.data:null;}
 const candidate=config.kind==='mediapipe'||config.kind==='facekit'?config:{...config,bindAddress:values.bindAddress.trim(),port:values.port.trim()===''?NaN:Number(values.port),[addressKey(config)]:values.address.trim()||null};const parsed=TrackingConfigSchema.safeParse(candidate);return parsed.success?parsed.data:null;}
export function matchingStatus(statuses:TrackingStatus[],id:string,generation:number){return statuses.find(status=>status.sourceId===id&&status.generation===generation);}

export function initialTrackingDraft(config:TrackingConfig){const udp=config.kind!=='mediapipe'&&config.kind!=='facekit'&&config.kind!=='remote';return {config:{...config},bindAddress:udp?config.bindAddress:'',port:udp?String(config.port):'',address:config.kind==='ifacialmocap'?config.phoneAddress??'':udp?config.senderAddress??'':'',offsetMs:config.kind==='remote'?String(config.offsetMs):''};}

export function cameraOptions(entities:readonly SceneEntity[]){return entities.filter(entity=>entity.kind==='camera').map(entity=>({value:entity.id,label:entity.name}));}

export const toneMappingOptions=[{value:'none',label:'None'},{value:'aces',label:'ACES'},{value:'neutral',label:'Neutral'}];
export const antiAliasingOptions=[{value:'none',label:'None'},{value:'fxaa',label:'FXAA'}];
// The first color of a camera sky set to Color (ENV-02). It is scene data, not a theme color.
export const DEFAULT_SKY_COLOR='#87ceeb';
export const qualityOptions=[{value:'production_v1',label:'Production'},{value:'performance_v1',label:'Performance'},{value:'preview_v1',label:'Preview'}];
// A rejected change leaves the scene value as it was, so Svelte does not reset the box; put the scene value back.
export function settleCheckbox(box:{checked:boolean},reply:Reply<unknown>|undefined,current:boolean|undefined):void {if(!reply?.ok&&current!==undefined)box.checked=current;}
