import {AppErrorSchema,DEFAULT_CAMERA_LENS,LIMITS,defaultTrackingConfig,isVideoRecord,type AssetRecord,type LightSettings,type SceneEntity,type SceneView} from '@opensekai/contracts';
import type {AddKind} from './live-fields';
import {vmcSenderLimitReached,vmcSenderSettings} from './vmc-sender';
import {roomOffsetMs} from './pose-link';
import {AMBIENT_LIGHT,BACK_LIGHT,BACK_LIGHT_ROTATION,DIRECTIONAL_LIGHT,FILL_LIGHT,FPS_COUNTER,KEY_LIGHT,HAZE,POINT_LIGHT,SPOT_LIGHT,fpsCounterLimitReached,hazeLimitReached,hazeTransform,lightLimitReached,lightTransform,litLightLimitReached,unlit} from './lights';
import {cameraLimitReached} from './cameras';
type Vec3=[number,number,number];
const lastAvatar=(entities:readonly SceneEntity[])=>entities.filter(entity=>entity.kind==='avatar').at(-1);
// A new character stands 1 m along world +X from the last avatar in scene order, or at the origin.
export function nextAvatarPosition(entities:readonly SceneEntity[]):Vec3 {
 const last=lastAvatar(entities);
 if(!last)return [0,0,0];
 const [x,y,z]=last.transform.position;
 return [x+1,y,z];
}
export function nextAvatarTransform(entities:readonly SceneEntity[],scale:Vec3=[1,1,1]):SceneEntity['transform'] {
 return {position:nextAvatarPosition(entities),rotation:structuredClone(lastAvatar(entities)?.transform.rotation??[0,0,0,1]),scale:structuredClone(scale)};
}
const transform=()=>({position:[0,0,0] as [number,number,number],rotation:[0,0,0,1] as [number,number,number,number],scale:[1,1,1] as [number,number,number]});
export function makeAuthoringEntity(kind:AddKind,id:string,entities:readonly SceneEntity[]):SceneEntity {
 // At 8 lit lights a new light has its affect flags off, so it can show a beam (light limits R8).
 const addedLight=(defaults:LightSettings):LightSettings=>structuredClone(litLightLimitReached(entities)?unlit(defaults):defaults);
 const label=({camera:'Camera',character:'Character',environment:'Environment',prop:'Prop',screen:'Screen',directionalLight:'Directional Light',pointLight:'Point Light',spotLight:'Spot Light',ambientLight:'Ambient Light',haze:'Haze',fpsCounter:'FPS Counter',vmcSender:'VMC Sender',vmc:'VMC Receiver',ifacialmocap:'iFacialMocap Receiver',openseeface:'OpenSeeFace Receiver',mediapipe:'MediaPipe Tracker',remote:'Remote',facekit:'FaceKit Tracker'} as const)[kind];
 const taken=new Set(entities.map(entity=>entity.name));
 let n=2;while(taken.has(`${label} ${n}`))n++;
 const base={id,name:taken.has(label)?`${label} ${n}`:label,visible:true,transform:transform()};
 // A new camera opens on the Default lens preset (#343, #340), not an ad hoc FOV.
 if(kind==='camera')return {...base,kind,transform:{...base.transform,position:[0,1.2,3]},lens:structuredClone(DEFAULT_CAMERA_LENS),navigation:{mode:'freeLook',sensitivity:1}};
 if(kind==='character')return {...base,kind:'avatar',transform:nextAvatarTransform(entities),assetId:null,tracking:{bodySourceId:null,faceSourceId:null},idleAnimation:{kind:'builtin',enabled:true}};
 if(kind==='environment')return {...base,kind,assetId:null};
 if(kind==='prop')return {...base,kind:'mesh',source:{kind:'asset',assetId:null}};
 if(kind==='screen')return {...base,kind:'screen',content:{kind:'image',assetId:null}};
 if(kind==='directionalLight')return {...base,kind:'light',transform:lightTransform('directional'),light:addedLight(DIRECTIONAL_LIGHT)};
 if(kind==='pointLight')return {...base,kind:'light',transform:lightTransform('point'),light:addedLight(POINT_LIGHT)};
 if(kind==='spotLight')return {...base,kind:'light',transform:lightTransform('spot'),light:addedLight(SPOT_LIGHT)};
 if(kind==='ambientLight')return {...base,kind:'light',transform:lightTransform('ambient'),light:addedLight(AMBIENT_LIGHT)};
 if(kind==='haze')return {...base,kind:'haze',transform:hazeTransform(),haze:{...HAZE}};
 if(kind==='fpsCounter')return {...base,kind:'fpsCounter',fpsCounter:{...FPS_COUNTER}};
 if(kind==='vmcSender')return {...base,kind:'vmcSender',vmcSender:vmcSenderSettings(entities)};
 if(kind==='remote'){const config=defaultTrackingConfig('remote');if(config.kind!=='remote')return {...base,kind:'tracking',generation:0,config};return {...base,kind:'tracking',generation:0,config:{...config,enabled:true,offsetMs:roomOffsetMs()}};}
 return {...base,kind:'tracking',generation:0,config:defaultTrackingConfig(kind)};
}
// The Add menu disables a kind when one more of it would break a scene limit.
export function addLimitReached(kind:AddKind,entities:readonly SceneEntity[]):boolean {
 if(entities.length>=64)return true;
 if(kind==='character')return entities.filter(entity=>entity.kind==='avatar').length>=2;
 if(kind==='camera')return cameraLimitReached(entities);
 if(kind==='environment')return entities.some(entity=>entity.kind==='environment');
 if(kind==='directionalLight'||kind==='pointLight'||kind==='spotLight'||kind==='ambientLight')return lightLimitReached(entities);
 if(kind==='haze')return hazeLimitReached(entities);
 if(kind==='fpsCounter')return fpsCounterLimitReached(entities);
 if(kind==='vmcSender')return vmcSenderLimitReached(entities);
 if(kind==='screen')return screenLimitReached(entities);
 if(kind==='prop')return false;
 // Every tracking kind counts in the scene limit of 4 tracking entities.
 return entities.filter(entity=>entity.kind==='tracking').length>=4;
}
// A scene holds at most 16 screens (B28 R8).
export const screenLimitReached=(entities:readonly SceneEntity[])=>entities.filter(entity=>entity.kind==='screen').length>=LIMITS.screens;
export function modelLabel(assetId:string|null,assets:readonly AssetRecord[]):string {
 if(assetId===null)return 'Choose VRM…';
 // A video record is never a character model (B29 R20).
 return assets.find(asset=>asset.id===assetId&&!isVideoRecord(asset))?.name??'Missing model';
}
const rigLight=(id:string,name:string,light:LightSettings,tf:SceneEntity['transform']):SceneEntity=>({id,name,visible:true,kind:'light',transform:tf,light:structuredClone(light)});
export function makeEmptyScene():SceneView {
 const entities=[makeAuthoringEntity('camera','camera_main',[]),
  rigLight('light_key','Key Light',KEY_LIGHT,lightTransform('directional')),
  rigLight('light_back','Back Light',BACK_LIGHT,{position:[-1.5,3,-3],rotation:[...BACK_LIGHT_ROTATION],scale:[1,1,1]}),
  rigLight('light_fill','Fill Light',FILL_LIGHT,lightTransform('ambient'))];
 return {schemaVersion:1,sceneId:'scene_smoke',revision:0,entities,outputs:['output_main','preview_main'].map(id=>({id,cameraId:'camera_main',width:1920,height:1080,fps:60}))};
}

export function importFailure(cause:unknown,fallback='Could not import avatar'):string {const parsed=AppErrorSchema.safeParse(cause);return parsed.success?parsed.data.message.slice(0,160):fallback;}
