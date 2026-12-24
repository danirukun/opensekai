import { ExpressionNameSchema,ExpressionSettingsSchema,TransformSchema,SceneEntitySchema,LensSchema,AvatarTrackingSchema,AvatarIdleSchema,AvatarAnimationSchema,TrackingConfigSchema,FitNeutralSchema,TrackingSmoothingSchema,TrackingMappingSchema,EntityNameSchema,ShowSceneSchema,IdSchema,CameraAntiAliasingSchema,CameraGradingSchema,AvatarLightingSchema,CameraEffectsSchema,CameraNavigationSchema,CameraSkySchema,LightSettingsSchema,HazeSettingsSchema,SnowSettingsSchema,FpsCounterSettingsSchema,VmcSenderSettingsSchema,ReflectionsIntensitySchema,PatchOpSchema,ScreenVideoSchema,WebScreenSchema,ScreenCaptureSchema,isLightBudgetMessage,MaterialGroupSchema,MeshPhysicsSchema,AvatarPhysicsSchema,PHYSICAL_PROPS_MESSAGE } from '@opensekai/contracts';
import type { ExpressionSettings, AppApi, ErrorCode, Id, PatchOp, Reply, SceneView, Vec3, Transform, SceneEntity, AvatarTracking, AvatarIdle, AvatarAnimation, TrackingConfig, TrackingSmoothing, TrackingMapping, ArkitName, CameraAntiAliasing, CameraGrading, AvatarLighting, CameraEffects, CameraNavigation, CameraSky, CameraScreenshotResult, LightSettings, HazeSettings, SnowSettings, FpsCounterSettings, VmcSenderSettings, ScreenVideo, ScreenVideoAction, WebScreen, ScreenCapture, MaterialValues, MeshPhysics, AvatarPhysics } from '@opensekai/contracts';
import {makeEntityCopy} from './asset-management';
type CameraLens=Extract<SceneEntity,{kind:'camera'}>['lens'];
export interface EditorView {
 scene: SceneView | null;
 selectedId: Id | null;
 error: ErrorCode | null;
 // The limit message of the last refused change, shown in the Inspector alert: a light budget (light limits R10) or the physical props (physics slice 4 R5).
 errorMessage: string | null;
 pending: boolean;
 livePending?: boolean;
}
const failure = (code: ErrorCode): Reply<never> => ({ ok: false, error: { code, message: code, ids: [] } });
const budgetMessage = (reply: { ok: false; error: { message: string } }): string | null => isLightBudgetMessage(reply.error.message) || reply.error.message === PHYSICAL_PROPS_MESSAGE ? reply.error.message : null;
export function createEditorModel(api: AppApi) {
 let view: EditorView = { scene: null, selectedId: null, error: null, errorMessage: null, pending: false, livePending: false };
 let inspecting = false, inspectionEpoch = 0;
 const listeners = new Set<(view: EditorView) => void>();
 const read = (): EditorView => structuredClone(view);
 function publish(next: Partial<EditorView>) {
  // Each error change clears the message, unless the reply gives a limit message.
  view = { ...view, ...('error' in next ? { errorMessage: null } : {}), ...next };
  for (const listener of listeners) listener(read());
 }
 // `fallbackId` is read when the scene ID does not exist, for example after a session restart (Editor and MCP fixes R3).
 async function inspect(allowRevisionReset=false,epoch=inspectionEpoch,sceneId?:Id,fallbackId?:Id): Promise<void> {
  const id = sceneId ?? view.scene?.sceneId ?? 'scene_smoke';
  let reply = await api.sceneInspect({ sceneId: id });
  if (!reply.ok && reply.error.code === 'NOT_FOUND' && fallbackId !== undefined && fallbackId !== id && epoch === inspectionEpoch) reply = await api.sceneInspect({ sceneId: fallbackId });
  if (epoch !== inspectionEpoch) return;
  if (!reply.ok) { publish({ error: reply.error.code }); return; }
  if (!allowRevisionReset && view.scene && reply.data.revision < view.scene.revision) return;
  const selectedId = reply.data.entities.some(entity => entity.id === view.selectedId) ? view.selectedId : null;
  publish({ scene: structuredClone(reply.data), selectedId, error: view.error === 'CONFLICT' ? 'CONFLICT' : null });
 }
 async function execute(command: () => Promise<Reply<{ revision: number }>>, reinspectOnFailure = false, livePending = false): Promise<Reply<{ revision: number }>> {
  if (view.pending) return failure('BUSY');
  if (!view.scene) { publish({ error: 'UNAVAILABLE' }); return failure('UNAVAILABLE'); }
  publish({ pending: true, livePending, error: null });
  try {
   const reply = await command();
   if (reply.ok || reply.error.code === 'CONFLICT' || reinspectOnFailure) {
    try { await inspect(); } catch { publish({ error: 'UNAVAILABLE' }); }
   }
   if (!reply.ok) publish({ error: reply.error.code, errorMessage: budgetMessage(reply) });
   return reply;
  } catch {
   if (reinspectOnFailure) { try { await inspect(); } catch {} }
   publish({ error: 'UNAVAILABLE' }); return failure('UNAVAILABLE');
  }
  finally { publish({ pending: false, livePending: false }); }
 }
 function patch(operation: PatchOp, expectedRevision?: number, livePending=false) {
  if (expectedRevision !== undefined && expectedRevision !== view.scene?.revision) {
   publish({ error: 'CONFLICT' }); return Promise.resolve(failure('CONFLICT'));
  }
  const revision = expectedRevision ?? view.scene?.revision;
  return execute(() => api.scenePatch({ sceneId: view.scene!.sceneId, expectedRevision: revision!, operations: [operation] }),false,livePending);
 }
 function invalid(code:ErrorCode='INVALID_INPUT') {publish({error:code});return Promise.resolve(failure(code));}
 function ofKind(entityId:Id,kind:SceneEntity['kind']) {return view.scene?.entities.some(entity=>entity.id===entityId&&entity.kind===kind);}
 return {
  read,
  async replaceScene(scene:SceneView):Promise<Reply<SceneView>> {
   if(view.pending)return failure('BUSY');
   if(!view.scene)return invalid('UNAVAILABLE');
   const parsed=ShowSceneSchema.safeParse(scene);
   if(!parsed.success)return invalid();
   publish({pending:true,error:null});
   try {
    const reply=await api.sceneReplace({scene:parsed.data,expectedRevision:view.scene.revision});
    if(reply.ok){
     inspectionEpoch+=1;
     publish({scene:structuredClone(reply.data),selectedId:reply.data.entities.some(entity=>entity.id===view.selectedId)?view.selectedId:null,error:null});
    }else {
     if(reply.error.code==='CONFLICT')await inspect();
     publish({error:reply.error.code,errorMessage:budgetMessage(reply)});
    }
    return reply;
   }catch{publish({error:'UNAVAILABLE'});return failure('UNAVAILABLE');}
   finally{publish({pending:false});}
  },
  async createEntity(entity:SceneEntity,expectedRevision?:number):Promise<Reply<{revision:number}>> {
   const parsed=SceneEntitySchema.safeParse(entity);if(!parsed.success)return invalid();
   const reply=await patch({kind:'createEntity',entity:parsed.data},expectedRevision);
   if(reply.ok&&view.scene?.entities.some(item=>item.id===parsed.data.id))publish({selectedId:parsed.data.id});
   return reply;
  },
  renameEntity(entityId:Id,name:string,expectedRevision?:number):Promise<Reply<{revision:number}>> {
   const parsed=EntityNameSchema.safeParse(name);if(!parsed.success)return invalid();
   return patch({kind:'renameEntity',entityId,name:parsed.data},expectedRevision);
  },
  removeEntity(entityId:Id,expectedRevision?:number):Promise<Reply<{revision:number}>> {
   return patch({kind:'removeEntity',entityId},expectedRevision);
  },
  async duplicateEntity(entityId:Id,id:Id,expectedRevision?:number):Promise<Reply<{revision:number}>> {
   const entity=view.scene?.entities.find(item=>item.id===entityId);if(!entity)return invalid('NOT_FOUND');
   const parsed=SceneEntitySchema.safeParse(makeEntityCopy(entity,id,view.scene!.entities));if(!parsed.success)return invalid();
   const reply=await patch({kind:'createEntity',entity:parsed.data},expectedRevision);
   if(reply.ok&&view.scene?.entities.some(item=>item.id===id))publish({selectedId:id});
   return reply;
  },
  setCameraLens(entityId:Id,lens:CameraLens,expectedRevision?:number,live=false):Promise<Reply<{revision:number}>> {
   const parsed=LensSchema.safeParse(lens);if(!ofKind(entityId,'camera')||!parsed.success)return invalid();
   return patch({kind:'setCameraLens',entityId,lens:parsed.data},expectedRevision,live);
  },
  setAvatarIdle(entityId:Id,idleAnimation:AvatarIdle,expectedRevision?:number):Promise<Reply<{revision:number}>> {
   const parsed=AvatarIdleSchema.safeParse(idleAnimation);if(!ofKind(entityId,'avatar')||!parsed.success)return invalid();
   return patch({kind:'setAvatarIdle',entityId,idleAnimation:parsed.data},expectedRevision);
  },
  setAvatarAnimation(entityId:Id,animation:AvatarAnimation,expectedRevision?:number):Promise<Reply<{revision:number}>> {
   const parsed=AvatarAnimationSchema.safeParse(animation);if(!ofKind(entityId,'avatar')||!parsed.success)return invalid();
   return patch({kind:'setAvatarAnimation',entityId,animation:parsed.data},expectedRevision);
  },
  setAvatarTracking(entityId:Id,tracking:AvatarTracking,expectedRevision?:number):Promise<Reply<{revision:number}>> {
   const parsed=AvatarTrackingSchema.safeParse(tracking);if(!ofKind(entityId,'avatar')||!parsed.success)return invalid();
   return patch({kind:'setAvatarTracking',entityId,tracking:parsed.data},expectedRevision);
  },
  setAvatarModel(entityId:Id,assetId:Id|null,expectedRevision?:number):Promise<Reply<{revision:number}>> {
   const parsed=IdSchema.nullable().safeParse(assetId);if(!ofKind(entityId,'avatar')||!parsed.success)return invalid();
   return patch({kind:'setAvatarModel',entityId,assetId:parsed.data},expectedRevision);
  },
  setAvatarExpression(entityId:Id,name:string,settings:ExpressionSettings|null,expectedRevision?:number,live=false):Promise<Reply<{revision:number}>> {
   const parsedName=ExpressionNameSchema.safeParse(name),parsed=ExpressionSettingsSchema.nullable().safeParse(settings);
   if(!ofKind(entityId,'avatar')||!parsedName.success||!parsed.success)return invalid();
   return patch({kind:'setAvatarExpression',entityId,name:parsedName.data,settings:parsed.data},expectedRevision,live);
  },
  setEnvironmentModel(entityId:Id,assetId:Id|null,expectedRevision?:number):Promise<Reply<{revision:number}>> {
   const parsed=IdSchema.nullable().safeParse(assetId);if(!ofKind(entityId,'environment')||!parsed.success)return invalid();
   return patch({kind:'setEnvironmentModel',entityId,assetId:parsed.data},expectedRevision);
  },
  setMeshModel(entityId:Id,assetId:Id|null,expectedRevision?:number):Promise<Reply<{revision:number}>> {
   const parsed=IdSchema.nullable().safeParse(assetId);if(!ofKind(entityId,'mesh')||!parsed.success)return invalid();
   return patch({kind:'setMeshModel',entityId,assetId:parsed.data},expectedRevision);
  },
  // Physics slice 4 R5: `null` removes the group. These operations are not live operations.
  setMeshPhysics(entityId:Id,physics:MeshPhysics|null,expectedRevision?:number):Promise<Reply<{revision:number}>> {
   const parsed=MeshPhysicsSchema.nullable().safeParse(physics);if(!ofKind(entityId,'mesh')||!parsed.success)return invalid();
   return patch({kind:'setMeshPhysics',entityId,physics:parsed.data},expectedRevision);
  },
  setAvatarPhysics(entityId:Id,physics:AvatarPhysics|null,expectedRevision?:number):Promise<Reply<{revision:number}>> {
   const parsed=AvatarPhysicsSchema.nullable().safeParse(physics);if(!ofKind(entityId,'avatar')||!parsed.success)return invalid();
   return patch({kind:'setAvatarPhysics',entityId,physics:parsed.data},expectedRevision);
  },
  setScreenImage(entityId:Id,assetId:Id|null,expectedRevision?:number):Promise<Reply<{revision:number}>> {
   const parsed=IdSchema.nullable().safeParse(assetId);if(!ofKind(entityId,'screen')||!parsed.success)return invalid();
   return patch({kind:'setScreenImage',entityId,assetId:parsed.data},expectedRevision);
  },
  setScreenWeb(entityId:Id,web:WebScreen,expectedRevision?:number):Promise<Reply<{revision:number}>> {
   const parsed=WebScreenSchema.safeParse(web);if(!ofKind(entityId,'screen')||!parsed.success)return invalid();
   return patch({kind:'setScreenWeb',entityId,web:parsed.data},expectedRevision);
  },
  setScreenVideo(entityId:Id,video:ScreenVideo,expectedRevision?:number,live=false):Promise<Reply<{revision:number}>> {
   const parsed=ScreenVideoSchema.safeParse(video);if(!ofKind(entityId,'screen')||!parsed.success)return invalid();
   return patch({kind:'setScreenVideo',entityId,video:parsed.data},expectedRevision,live);
  },
  // B31 R3, R17: the Display or Window content of a screen. The Inspector allows a chosen source before it sends this.
  setScreenCapture(entityId:Id,capture:ScreenCapture,expectedRevision?:number):Promise<Reply<{revision:number}>> {
   const parsed=ScreenCaptureSchema.safeParse(capture);if(!ofKind(entityId,'screen')||!parsed.success)return invalid();
   return patch({kind:'setScreenCapture',entityId,capture:parsed.data},expectedRevision);
  },
  // A control-only patch never commits: the session ignores its expected revision and replies with the current one (B29 R10).
  controlScreenVideo(entityId:Id,action:ScreenVideoAction):Promise<Reply<{revision:number}>> {
   if(!ofKind(entityId,'screen')||!['play','pause','restart'].includes(action))return invalid();
   return patch({kind:'controlScreenVideo',entityId,action});
  },
  setEnvironmentReflections(entityId:Id,reflectionsIntensity:number,expectedRevision?:number,live=false):Promise<Reply<{revision:number}>> {
   const parsed=ReflectionsIntensitySchema.safeParse(reflectionsIntensity);if(!ofKind(entityId,'environment')||!parsed.success)return invalid();
   return patch({kind:'setEnvironmentReflections',entityId,reflectionsIntensity:parsed.data},expectedRevision,live);
  },
  setEnvironmentLighting(entityId:Id,allowLightsToAffectCharacters:boolean,expectedRevision?:number):Promise<Reply<{revision:number}>> {
   if(!ofKind(entityId,'environment'))return invalid();
   return patch({kind:'setEnvironmentLighting',entityId,allowLightsToAffectCharacters},expectedRevision);
  },
  setLight(entityId:Id,light:LightSettings,expectedRevision?:number,live=false):Promise<Reply<{revision:number}>> {
   const parsed=LightSettingsSchema.safeParse(light);if(!ofKind(entityId,'light')||!parsed.success)return invalid();
   return patch({kind:'setLight',entityId,light:parsed.data},expectedRevision,live);
  },
  setHaze(entityId:Id,haze:HazeSettings,expectedRevision?:number,live=false):Promise<Reply<{revision:number}>> {
   const parsed=HazeSettingsSchema.safeParse(haze);if(!ofKind(entityId,'haze')||!parsed.success)return invalid();
   return patch({kind:'setHaze',entityId,haze:parsed.data},expectedRevision,live);
  },
  setSnow(entityId:Id,snow:SnowSettings,expectedRevision?:number,live=false):Promise<Reply<{revision:number}>> {
   const parsed=SnowSettingsSchema.safeParse(snow);if(!ofKind(entityId,'snow')||!parsed.success)return invalid();
   return patch({kind:'setSnow',entityId,snow:parsed.data},expectedRevision,live);
  },
  setFpsCounter(entityId:Id,fpsCounter:FpsCounterSettings,expectedRevision?:number,live=false):Promise<Reply<{revision:number}>> {
   const parsed=FpsCounterSettingsSchema.safeParse(fpsCounter);if(!ofKind(entityId,'fpsCounter')||!parsed.success)return invalid();
   return patch({kind:'setFpsCounter',entityId,fpsCounter:parsed.data},expectedRevision,live);
  },
  setOutputFormat(format:Omit<Extract<PatchOp,{kind:'setOutputFormat'}>,'kind'|'outputId'>,expectedRevision?:number):Promise<Reply<{revision:number}>> {
   const parsed=PatchOpSchema.safeParse({kind:'setOutputFormat',outputId:'output_main',...format});if(!parsed.success)return invalid();
   return patch(parsed.data as PatchOp,expectedRevision);
  },
  setVmcSender(entityId:Id,vmcSender:VmcSenderSettings,expectedRevision?:number):Promise<Reply<{revision:number}>> {
   const parsed=VmcSenderSettingsSchema.safeParse(vmcSender);if(!ofKind(entityId,'vmcSender')||!parsed.success)return invalid();
   return patch({kind:'setVmcSender',entityId,vmcSender:parsed.data},expectedRevision);
  },
  setCameraRenderEnvironment(entityId:Id,renderEnvironment:boolean,expectedRevision?:number):Promise<Reply<{revision:number}>> {
   if(!ofKind(entityId,'camera'))return invalid();
   return patch({kind:'setCameraRenderEnvironment',entityId,renderEnvironment},expectedRevision);
  },
  setCameraAntiAliasing(entityId:Id,antiAliasing:CameraAntiAliasing,expectedRevision?:number):Promise<Reply<{revision:number}>> {
   const parsed=CameraAntiAliasingSchema.safeParse(antiAliasing);if(!ofKind(entityId,'camera')||!parsed.success)return invalid();
   return patch({kind:'setCameraAntiAliasing',entityId,antiAliasing:parsed.data},expectedRevision);
  },
  setCameraGrading(entityId:Id,grading:CameraGrading|null,expectedRevision?:number,live=false):Promise<Reply<{revision:number}>> {
   const parsed=CameraGradingSchema.nullable().safeParse(grading);if(!ofKind(entityId,'camera')||!parsed.success)return invalid();
   return patch({kind:'setCameraGrading',entityId,grading:parsed.data},expectedRevision,live);
  },
  setAvatarLighting(entityId:Id,lighting:AvatarLighting|null,expectedRevision?:number,live=false):Promise<Reply<{revision:number}>> {
   const parsed=AvatarLightingSchema.nullable().safeParse(lighting);if(!ofKind(entityId,'avatar')||!parsed.success)return invalid();
   return patch({kind:'setAvatarLighting',entityId,lighting:parsed.data},expectedRevision,live);
  },
  setCameraEffects(entityId:Id,effects:CameraEffects|null,expectedRevision?:number,live=false):Promise<Reply<{revision:number}>> {
   const parsed=CameraEffectsSchema.nullable().safeParse(effects);if(!ofKind(entityId,'camera')||!parsed.success)return invalid();
   return patch({kind:'setCameraEffects',entityId,effects:parsed.data},expectedRevision,live);
  },
  setCameraNavigation(entityId:Id,navigation:CameraNavigation,expectedRevision?:number,live=false):Promise<Reply<{revision:number}>> {
   const parsed=CameraNavigationSchema.safeParse(navigation);if(!ofKind(entityId,'camera')||!parsed.success)return invalid();
   return patch({kind:'setCameraNavigation',entityId,navigation:parsed.data},expectedRevision,live);
  },
  setCameraSky(entityId:Id,sky:CameraSky|null,expectedRevision?:number):Promise<Reply<{revision:number}>> {
   const parsed=CameraSkySchema.nullable().safeParse(sky);if(!ofKind(entityId,'camera')||!parsed.success)return invalid();
   return patch({kind:'setCameraSky',entityId,sky:parsed.data},expectedRevision);
  },
  // A screenshot is not an edit: it does not change the revision, so it does not block other edits.
  async cameraScreenshot(cameraId:Id):Promise<Reply<CameraScreenshotResult>> {
   if(!view.scene){publish({error:'UNAVAILABLE'});return failure('UNAVAILABLE');}
   if(!ofKind(cameraId,'camera'))return invalid('NOT_FOUND');
   try {
    const reply=await api.cameraScreenshot({cameraId,expectedRevision:view.scene.revision});
    if(!reply.ok){if(reply.error.code==='CONFLICT')try{await inspect();}catch{}publish({error:reply.error.code});}
    return reply;
   }catch{publish({error:'UNAVAILABLE'});return failure('UNAVAILABLE');}
  },
  setTrackingSmoothing(entityId:Id,smoothing:TrackingSmoothing,expectedRevision?:number,live=false):Promise<Reply<{revision:number}>> {
   const parsed=TrackingSmoothingSchema.safeParse(smoothing);if(!ofKind(entityId,'tracking')||!parsed.success)return invalid();
   return patch({kind:'setTrackingSmoothing',entityId,smoothing:parsed.data},expectedRevision,live);
  },
  calibrateTracking(entityId:Id,expectedRevision?:number):Promise<Reply<{revision:number}>> {
   if(!ofKind(entityId,'tracking'))return invalid();
   return patch({kind:'calibrateTracking',entityId},expectedRevision);
  },
  fitBlendShapeRanges(entityId:Id,neutral:Partial<Record<ArkitName,number>>,expectedRevision?:number):Promise<Reply<{revision:number}>> {
   const parsed=FitNeutralSchema.safeParse(neutral);if(!ofKind(entityId,'tracking')||!parsed.success)return invalid();
   return patch({kind:'fitBlendShapeRanges',entityId,neutral:parsed.data},expectedRevision);
  },
  resetTrackingCalibration(entityId:Id,expectedRevision?:number):Promise<Reply<{revision:number}>> {
   if(!ofKind(entityId,'tracking'))return invalid();
   return patch({kind:'setTrackingCalibration',entityId,calibration:null},expectedRevision);
  },
  setTrackingMapping(entityId:Id,mapping:TrackingMapping,expectedRevision?:number):Promise<Reply<{revision:number}>> {
   const parsed=TrackingMappingSchema.safeParse(mapping);if(!ofKind(entityId,'tracking')||!parsed.success)return invalid();
   return patch({kind:'setTrackingMapping',entityId,mapping:parsed.data},expectedRevision);
  },
  // One scenePatch for a group of operations that must apply together (the tracking guide connect and cancel).
  applyOperations(operations:PatchOp[],expectedRevision?:number):Promise<Reply<{revision:number}>> {
   const parsed=PatchOpSchema.array().min(1).max(32).safeParse(operations);if(!parsed.success)return invalid();
   if(expectedRevision!==undefined&&expectedRevision!==view.scene?.revision){publish({error:'CONFLICT'});return Promise.resolve(failure('CONFLICT'));}
   return execute(()=>api.scenePatch({sceneId:view.scene!.sceneId,expectedRevision:expectedRevision??view.scene!.revision,operations:parsed.data}));
  },
  setTrackingConfig(entityId:Id,config:TrackingConfig,expectedRevision?:number):Promise<Reply<{revision:number}>> {
   const parsed=TrackingConfigSchema.safeParse(config),entity=view.scene?.entities.find(e=>e.id===entityId);
   if(entity?.kind!=='tracking'||!parsed.success||entity.config.kind!==parsed.data.kind)return invalid();
   return patch({kind:'setTrackingConfig',entityId,config:parsed.data},expectedRevision);
  },
  subscribe(listener: (view: EditorView) => void) { listeners.add(listener); listener(read()); return () => { listeners.delete(listener); }; },
  async load(allowRevisionReset=false,sceneId?:Id,fallbackId?:Id): Promise<void> {
   if (view.pending || inspecting&&!allowRevisionReset) return;
   if(allowRevisionReset)inspectionEpoch+=1;
   const epoch=inspectionEpoch;
   inspecting = true;
   const initial = view.scene === null;
   if (initial) publish({ pending: true });
   try { await inspect(allowRevisionReset,epoch,sceneId,fallbackId); } catch { if(epoch===inspectionEpoch)publish({ error: 'UNAVAILABLE' }); }
   finally { if(epoch===inspectionEpoch){inspecting = false; if (initial) publish({ pending: false });} }
  },
  select(entityId: Id): void {
   if (view.scene?.entities.some(entity => entity.id === entityId)) publish({ selectedId: entityId });
  },
  clearSelection(): void { publish({ selectedId: null }); },
  setTransform(entityId: Id, transform: Transform, expectedRevision?: number, live=false): Promise<Reply<{ revision: number }>> {
   const parsed = TransformSchema.safeParse(transform);
   if (!parsed.success) { publish({ error: 'INVALID_INPUT' }); return Promise.resolve(failure('INVALID_INPUT')); }
   if (!view.scene?.entities.some(entity => entity.id === entityId)) { publish({ error: 'NOT_FOUND' }); return Promise.resolve(failure('NOT_FOUND')); }
   return patch({ kind: 'setTransform', entityId, transform: structuredClone(parsed.data) }, expectedRevision,live);
  },
  async setPosition(entityId: Id, position: Vec3): Promise<Reply<{ revision: number }>> {
   if (!position.every(Number.isFinite)) { publish({ error: 'INVALID_INPUT' }); return failure('INVALID_INPUT'); }
   const entity = view.scene?.entities.find(entity => entity.id === entityId);
   if (!entity) { publish({ error: 'NOT_FOUND' }); return failure('NOT_FOUND'); }
   return patch({ kind: 'setTransform', entityId, transform: { ...structuredClone(entity.transform), position: [...position] } });
  },
  setVisibility(entityId: Id, visible: boolean, expectedRevision?: number): Promise<Reply<{ revision: number }>> { return patch({ kind: 'setVisibility', entityId, visible }, expectedRevision); },
  setHiddenMeshes(entityId: Id, hiddenMeshes: string[], expectedRevision?: number): Promise<Reply<{ revision: number }>> { return patch({ kind: 'setHiddenMeshes', entityId, hiddenMeshes }, expectedRevision); },
  // B38 R29: the whole saved group of a character or a prop; `{}` removes all.
  setMaterialValues(entityId: Id, materials: Record<string, MaterialValues>, expectedRevision?: number, live = false): Promise<Reply<{ revision: number }>> {
   const parsed = MaterialGroupSchema.safeParse(materials); if (!(ofKind(entityId, 'avatar') || ofKind(entityId, 'mesh')) || !parsed.success) return invalid();
   return patch({ kind: 'setMaterialValues', entityId, materials: parsed.data }, expectedRevision, live);
  },
  selectCamera(cameraId: Id, expectedRevision?: number): Promise<Reply<{ revision: number }>> {
   if (expectedRevision !== undefined && expectedRevision !== view.scene?.revision) { publish({ error: 'CONFLICT' }); return Promise.resolve(failure('CONFLICT')); }
   return execute(async () => {
    let revision = view.scene!.revision;
    for (const outputId of ['output_main', 'preview_main']) {
     const reply = await api.cameraSelect({ outputId, cameraId, expectedRevision: revision });
     if (!reply.ok) return reply;
     revision = reply.data.revision;
    }
    return { ok: true, data: { revision } };
   }, true);
  },
 };
}
export type EditorModel = ReturnType<typeof createEditorModel>;
export interface EditorPanelProps { model: EditorModel; view: EditorView }
