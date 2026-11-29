import {TrackingUpdateSchema,canonicalArkitName,type ArkitName,type AssetRecord,type TrackingProbe,type TrackingUpdate,type TrackingSample,type VmcPositionRule,type TrackingStatus,type TrackingBone,type AvatarPose,type SceneView,type SceneEntity,FINGER_BONES,type Quat,type Vec3,type Reply,type Id,bodyPartOf,type AvatarBodyTracking,FAILED_TRACKING_STATES,defaultSmoothing} from '@opensekai/contracts';
import {applyCalibration} from './tracking-calibration';
import {applyMapping,scaleRotation} from './tracking-mapping';
import {evaluateAvatarClipIdle,evaluateAvatarIdle} from './idle';
import {evaluateOverlayPose} from './overlay-poses';
import {createTrackingSampleFilter} from './tracking-filter';
import {playRemote,type RemotePoseFrame} from './remote-playout';
export type AssetRecordLookup=(assetId:Id)=>AssetRecord|undefined;
function idleBaseline(entity:Extract<SceneEntity,{kind:'avatar'}>,elapsedMs:number,record:AssetRecordLookup|undefined){
 const idle=entity.idleAnimation;
 if(!idle?.enabled)return undefined;
 if(idle.kind==='builtin')return idle.pose?evaluateOverlayPose(idle.pose,elapsedMs,1):evaluateAvatarIdle(elapsedMs);
 const animation=record?.(idle.assetId)?.animation;
 return animation?evaluateAvatarClipIdle(animation,elapsedMs):undefined;
}
const faceBones=new Set(['head','neck','leftEye','rightEye','jaw']),fingerBones=new Set(FINGER_BONES);
const copy=<T>(value:T):T=>structuredClone(value);
const failed=(state:TrackingStatus['state'])=>(FAILED_TRACKING_STATES as readonly string[]).includes(state);
function multiplyQuaternion(a:Quat,b:Quat):Quat {
 const [ax,ay,az,aw]=a,[bx,by,bz,bw]=b;
 const q:Quat=[ax*bw+aw*bx+ay*bz-az*by,ay*bw+aw*by+az*bx-ax*bz,az*bw+aw*bz+ax*by-ay*bx,aw*bw-ax*bx-ay*by-az*bz];
 const length=Math.hypot(...q);return q.map(value=>value/length)as Quat;
}
// Keeps the bone positions that the rule allows. Rotations, expressions, and the root rotation stay.
export function applyPositionRule(sample:TrackingSample,rule:VmcPositionRule):TrackingSample {
 if(rule==='all')return sample;
 const bones=Object.fromEntries(Object.entries(sample.bones).map(([name,bone])=>{const {position,...rest}=bone;return [name,rule==='hipsOnly'&&name==='hips'&&position?{...rest,position:[...position]as typeof position}:rest];}));
 return {...sample,bones,...(sample.root?{root:{position:[0,0,0],rotation:[...sample.root.rotation]as Quat}}:{})};
}
// The bones that a character takes from its sources (TRK-05 slice 2 R5, R6): a part that is not tracked sends no bone,
// and the normalized rotations of the body part scale about the identity. Positions and weights stay.
// A raw bone is an absolute rotation that the renderer blends from the rest pose, so a scale about the identity would move it off the rest pose; it stays as sent.
// A normalized head is relative to the torso above the hips. When that torso is scaled or dropped, the first head bone
// takes the difference, so the head keeps its direction (the same rule as the MediaPipe head with another body source).
const TORSO=['spine','chest','upperChest'] as const;
const torsoRotation=(entries:[string,TrackingBone][]):Quat=>TORSO.reduce<Quat>((total,name)=>{const bone=entries.find(([key])=>key===name)?.[1];return bone?.space==='normalized'?multiplyQuaternion(total,bone.rotation):total;},[0,0,0,1]);
export function applyBodyTracking(entries:[string,TrackingBone][],body:AvatarBodyTracking|undefined):[string,TrackingBone][] {
 if(!body)return entries;
 const tracked=new Set<string>(body.trackedParts);
 const result=entries.flatMap(([name,bone]):[string,TrackingBone][]=>{
  const part=bodyPartOf(name);
  if(part&&!tracked.has(part))return [];
  return [[name,part==='body'&&bone.space==='normalized'&&body.movementIntensity!==1?{...bone,rotation:scaleRotation(bone.rotation,body.movementIntensity)}:bone]];
 });
 const before=torsoRotation(entries),after=torsoRotation(result);
 if(before.every((value,index)=>value===after[index]))return result;
 const first=['neck','head'].map(name=>result.findIndex(([key,bone])=>key===name&&bone.space==='normalized')).find(index=>index>=0);
 if(first===undefined)return result;
 const [name,bone]=result[first]!,[x,y,z,w]=after;
 result[first]=[name,{...bone,rotation:multiplyQuaternion(multiplyQuaternion([-x,-y,-z,w],before),bone.rotation)}];
 return result;
}
export function createTrackingComposer(){
 const samples=new Map<string,TrackingSample>(),statuses=new Map<string,TrackingStatus>();
 type Source=Extract<SceneEntity,{kind:'tracking'}>;
 const rawSamples=new Map<string,TrackingSample>();
 // Run peaks of the smoothed ARKit values for each source. Runtime state: never saved, and cleared with the sample.
 const peaks=new Map<string,{generation:number;values:Partial<Record<ArkitName,number>>}>();
 const filters=new Map<string,{key:string;filter:ReturnType<typeof createTrackingSampleFilter>}>();
 const remoteFrames=new Map<string,RemotePoseFrame[]>();
 // The accepted poses of each remote source. The host has no receiver that counts them, so the status takes the count from here.
 const remoteCounts=new Map<string,{generation:number;count:number}>();
 const settings=(source:Source)=>source.smoothing??defaultSmoothing(source.config.kind);
 const settingsKey=(source:Source)=>{const s=settings(source);return `${s.enabled}:${s.minCutoff}:${s.beta}:${s.derivativeCutoff}`;};
 function filterSample(source:Source,sample:TrackingSample):TrackingSample {
  const s=settings(source),key=settingsKey(source);let entry=filters.get(source.id);
  if(!entry||entry.key!==key){entry={key,filter:createTrackingSampleFilter({minCutoff:s.minCutoff,beta:s.beta,derivativeCutoff:s.derivativeCutoff})};filters.set(source.id,entry);}
  return s.enabled?entry.filter.filter(sample):copy(sample);
 }
 function currentSample(sourceId:string,nowMs:number):TrackingSample|null{const sample=samples.get(sourceId);return sample&&nowMs-sample.receivedAtMs<=500?copy(sample):null;}
 function dropSample(id:string){samples.delete(id);rawSamples.delete(id);filters.delete(id);peaks.delete(id);remoteFrames.delete(id);remoteCounts.delete(id);}
 // The smoothed expressions under their canonical ARKit names. Two sender names for one channel merge by max.
 function canonicalValues(sample:TrackingSample){const values:Partial<Record<ArkitName,number>>={};for(const[name,value]of Object.entries(sample.expressions)){const key=canonicalArkitName(name)as ArkitName|undefined;if(key)values[key]=Math.max(values[key]??0,Math.min(1,Math.max(0,value)));}return values;}
 function recordPeaks(sample:TrackingSample){let entry=peaks.get(sample.sourceId);if(!entry||entry.generation!==sample.generation){entry={generation:sample.generation,values:{}};peaks.set(sample.sourceId,entry);}
  for(const[key,value]of Object.entries(canonicalValues(sample))as [ArkitName,number][])if(value>(entry.values[key]??-1))entry.values[key]=value;}
 function reconcile(scene:SceneView){const sources=scene.entities.filter(e=>e.kind==='tracking');for(const [id,sample]of samples){const source=sources.find(s=>s.id===id);if(!source||!source.config.enabled||source.generation!==sample.generation)dropSample(id);else if(filters.get(id)?.key!==settingsKey(source)){const raw=rawSamples.get(id);if(raw)samples.set(id,filterSample(source,raw));}}for(const[id,status]of statuses){const source=sources.find(s=>s.id===id);if(!source||source.generation!==status.generation)statuses.delete(id);}}
 return {
 ingest(update:TrackingUpdate,scene:SceneView):Reply<null>{
  const parsed=TrackingUpdateSchema.safeParse(update);if(!parsed.success)return{ok:false,error:{code:'INVALID_INPUT',message:'Invalid tracking input',ids:[]}};
  reconcile(scene);
  for(const sample of parsed.data.samples){const source=scene.entities.find(e=>e.kind==='tracking'&&e.id===sample.sourceId);if(source?.kind!=='tracking'||!source.config.enabled||source.generation!==sample.generation)continue;
   const previous=samples.get(sample.sourceId);if(previous&&previous.receivedAtMs>=sample.receivedAtMs)continue;const filtered=filterSample(source,sample);samples.set(sample.sourceId,filtered);rawSamples.set(sample.sourceId,copy(sample));recordPeaks(filtered);}
  for(const status of parsed.data.statuses){const source=scene.entities.find(e=>e.kind==='tracking'&&e.id===status.sourceId);if(source?.kind!=='tracking'||source.generation!==status.generation)continue;statuses.set(status.sourceId,copy(status));if(failed(status.state)||status.state==='stopped')dropSample(status.sourceId);}
  return{ok:true,data:null};
 },
 ingestRemote(sourceId:string,frame:RemotePoseFrame,scene:SceneView):Reply<null>{
  reconcile(scene);
  const source=scene.entities.find(e=>e.kind==='tracking'&&e.id===sourceId);
  if(source?.kind!=='tracking'||source.config.kind!=='remote'||!source.config.enabled)return{ok:false,error:{code:'INVALID_INPUT',message:'Remote source is not active',ids:[sourceId]}};
  const list=remoteFrames.get(sourceId)??[];
  list.push(frame);
  const counted=remoteCounts.get(sourceId);
  remoteCounts.set(sourceId,{generation:source.generation,count:counted?.generation===source.generation?counted.count+1:1});
  while(list.length>180)list.shift();
  remoteFrames.set(sourceId,list);
  return{ok:true,data:null};
 },
 // The smoothed sample that `evaluate` uses, before the stale fade. Null when it is older than 500 ms at nowMs.
 currentSample,
 // The run peaks of a source since the last reset.
 runPeaks(sourceId:string):Partial<Record<ArkitName,number>>{return{...peaks.get(sourceId)?.values};},
 // The smoothed ARKit values before calibration and mapping, and the run peaks. Null when the composer holds nothing for the source.
 probe(sourceId:string,nowMs:number,resetPeaks:boolean):Omit<TrackingProbe,'state'>|null{
  const entry=peaks.get(sourceId),stored=samples.get(sourceId);
  if(!entry&&!stored)return null;
  const sample=currentSample(sourceId,nowMs),values=sample?canonicalValues(sample):{};
  const result={sourceId,generation:(sample??stored)?.generation??entry!.generation,values,peaks:{...entry?.values},presentChannels:sample?Object.keys(values)as ArkitName[]:[],eyeBones:!!sample&&!!sample.bones.leftEye&&!!sample.bones.rightEye};
  if(resetPeaks)peaks.delete(sourceId);
  return result;
 },
 evaluate(scene:SceneView,nowMs:number,animationElapsedMs=nowMs,record?:AssetRecordLookup):{avatarPoses:AvatarPose[];trackingStatus:TrackingStatus[]}{
  if(!Number.isFinite(nowMs)||nowMs<0)throw new RangeError('Invalid tracking time');
  if(!Number.isFinite(animationElapsedMs)||animationElapsedMs<0)throw new RangeError('Invalid animation time');reconcile(scene);
  for(const source of scene.entities){
   if(source.kind!=='tracking'||source.config.kind!=='remote'||!source.config.enabled)continue;
   const frames=remoteFrames.get(source.id)??[];
   const play=playRemote(frames,nowMs,source.config.offsetMs);
   const newest=frames[frames.length-1];
   if(!newest||play.phase==='empty'||play.phase==='buffer'){samples.delete(source.id);filters.delete(source.id);continue;}
   const pose=play.phase==='show'?play.pose:{bones:Object.fromEntries(Object.entries(newest.bones).map(([name,bone])=>[name,{rotation:[...bone.rotation] as TrackingBone['rotation'],...(bone.position?{position:[...bone.position] as TrackingBone['position']}:{})}])),expressions:{...newest.expressions},...(newest.root?{root:{position:[...newest.root.position] as Vec3,rotation:[...newest.root.rotation] as Quat}}:{})};
   const receivedAtMs=play.phase==='stale'?play.dueAtMs+500:nowMs;
   const bones=Object.fromEntries(Object.entries(pose.bones).map(([name,bone])=>[name,{space:'normalized' as const,rotation:bone.rotation,...(bone.position?{position:bone.position}:{})}]));
   const played:TrackingSample={sourceId:source.id,generation:source.generation,receivedAtMs,bones,expressions:pose.expressions,...(pose.root?{root:pose.root}:{})};
   // The played pose goes through the smoothing of the source (R30). A stale pose keeps the values that showed; only its age goes on.
   const held=samples.get(source.id);
   samples.set(source.id,play.phase==='show'?filterSample(source,played):held&&held.generation===source.generation?{...held,receivedAtMs}:played);
  }
  function input(id:string|null|undefined){
   const source=scene.entities.find(e=>e.kind==='tracking'&&e.id===id),sample=id?samples.get(id):undefined;
   if(source?.kind!=='tracking'||!source.config.enabled||!sample||sample.generation!==source.generation||sample.receivedAtMs>nowMs+100)return null;
   const age=Math.max(0,nowMs-sample.receivedAtMs),weight=age<=500?1:Math.max(0,1-(age-500)/250);
   if(weight<=0)return null;
   // Calibration, then mapping, before mixing and the stale fade (R4, R10). One result for each source in this evaluation.
   let mapped=resolved.get(source.id);
   if(!mapped){mapped=applyMapping(applyCalibration(applyPositionRule(sample,source.config.kind==='vmc'?source.config.positions??'all':'all'),source.calibration),source.mapping);resolved.set(source.id,mapped);}
   return {sample:mapped,weight};
  }
  const resolved=new Map<string,TrackingSample>();
  const avatarPoses:AvatarPose[]=[];
  for(const entity of scene.entities){if(entity.kind!=='avatar')continue;
   const baseBones=idleBaseline(entity,animationElapsedMs,record);
   // Hand/overlay animation still needs a pose entry when idle and tracking are both off.
   const needsAnimationPose=!!entity.animation&&(
     entity.animation.overlayingPoses.some(entry=>entry.weight>0)||
     (['left','right'] as const).some(side=>{const hand=entity.animation!.overrideHandPoses[side];return !!hand?.enabled&&hand.weight>0;})||
     (['left','right'] as const).some(side=>entity.animation!.handPin[side]?.enabled)
   );
   if(!entity.tracking&&!baseBones&&!needsAnimationPose)continue;
   const body=input(entity.tracking?.bodySourceId),face=input(entity.tracking?.faceSourceId??entity.tracking?.bodySourceId),ownsFace=entity.tracking?.faceSourceId!=null;
   const boneEntries:[string,TrackingBone][]=[];
   if(body)for(const[name,bone]of Object.entries(body.sample.bones)){if(ownsFace&&faceBones.has(name))continue;boneEntries.push([name,{...copy(bone),weight:body.weight}]);}
   if(face)for(const[name,bone]of Object.entries(face.sample.bones)){if(!faceBones.has(name))continue;const index=boneEntries.findIndex(([key])=>key===name);if(index>=0)boneEntries.splice(index,1);const resolved=copy(bone);
    const faceSource=scene.entities.find(source=>source.id===face.sample.sourceId);
    const chest=face.sample.bones.chest;
    if(name==='head'&&faceSource?.kind==='tracking'&&faceSource.config.kind==='mediapipe'&&body?.sample.sourceId!==face.sample.sourceId&&bone.space==='normalized'&&chest?.space==='normalized')resolved.rotation=multiplyQuaternion(chest.rotation,bone.rotation);
    boneEntries.push([name,{...resolved,weight:face.weight}]);}
   const fingers=input(entity.tracking?.fingersSourceId);
   if(fingers)for(const[name,bone]of Object.entries(fingers.sample.bones)){if(!fingerBones.has(name))continue;const index=boneEntries.findIndex(([key])=>key===name);if(index>=0)boneEntries.splice(index,1);boneEntries.push([name,{...copy(bone),weight:fingers.weight}]);}
   const bodyTracking=entity.tracking?.body;
   const pose:AvatarPose={avatarId:entity.id,...(baseBones?{baseBones}:{}),bones:Object.fromEntries(applyBodyTracking(boneEntries,bodyTracking)),expressions:Object.fromEntries(face?Object.entries(face.sample.expressions).map(([name,value])=>[name,value*face.weight]):[])};
   if(face?.sample.headPosition)pose.headPosition=face.sample.headPosition.map(value=>value*face.weight)as[number,number,number];
   if(body?.sample.root&&(!bodyTracking||bodyTracking.trackedParts.includes('body')))pose.root={position:body.sample.root.position.map(value=>value*body.weight)as[number,number,number],rotation:scaleRotation(body.sample.root.rotation,body.weight)};
   avatarPoses.push(pose);
  }
  const trackingStatus=scene.entities.filter(e=>e.kind==='tracking').map(source=>{
   const previous=statuses.get(source.id),sample=samples.get(source.id);
   const status:TrackingStatus=previous&&previous.generation===source.generation?copy(previous):{sourceId:source.id,generation:source.generation,state:'waiting',packets:0,invalidPackets:0,lastReceivedAtMs:null,error:null};
   if(!source.config.enabled){status.state='stopped';status.lastReceivedAtMs=null;status.error=null;}
   else if(!failed(status.state)&&sample&&sample.generation===source.generation){status.state=nowMs-sample.receivedAtMs>500?'stale':'receiving';status.lastReceivedAtMs=sample.receivedAtMs;}
   else if(!failed(status.state))status.state='waiting';
   if(source.config.kind==='remote'){const counted=remoteCounts.get(source.id);status.packets=counted?.generation===source.generation?counted.count:0;}
   return status;
  });
  return {avatarPoses,trackingStatus};
 }
 };
}
