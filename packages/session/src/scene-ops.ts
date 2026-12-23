import { SceneViewSchema, lightBudgetError, physicalPropsError, normalizeBodyTracking, resolveLensWrite, setMeshesVisible, toggleMeshes, type AvatarTracking, type PatchOp, type ErrorCode, type Id, type Reply, type ScenePatch, type SceneView } from "@opensekai/contracts";
import type { SceneEffect } from "./blueprint";
import { delta, followers, shifted } from "./camera-follow";

const failure = (code: ErrorCode, message: string, ids: Id[] = []): Reply<never> => ({ ok: false, error: { code, message, ids } });

// Each source with two or more avatars gives one key per avatar pair: `source avatarA avatarB`.
const sharedSources = (scene: SceneView): Map<string, Id[]> => {
 const users = new Map<Id, Id[]>();
 for (const entity of scene.entities) {
  if (entity.kind !== 'avatar' || !entity.tracking) continue;
  const sources = new Set([entity.tracking.bodySourceId, entity.tracking.faceSourceId, entity.tracking.fingersSourceId ?? null].filter((id): id is Id => id !== null));
  for (const source of sources) users.set(source, [...(users.get(source) ?? []), entity.id]);
 }
 return new Map([...users].flatMap(([source, avatars]) =>
  avatars.flatMap((a, i) => avatars.slice(i + 1).map(b => [`${source} ${[a, b].sort().join(' ')}`, [a, b]] as [string, Id[]]))));
};

// A patch cannot add a source share between two avatars. A share that the start state has stays valid.
const newShare = (before: SceneView, after: SceneView): Id[] | null => {
 const old = sharedSources(before);
 const added = [...sharedSources(after)].filter(([key]) => !old.has(key)).flatMap(([, avatars]) => avatars);
 return added.length ? [...new Set(added)] : null;
};

// A missing finger slot and a null finger slot are the same. The scene keeps the missing form, as Rust writes it.
// The body group is stored in its normal form: none for the default, and the parts in the fixed order (TRK-05 slice 2 R4).
const withoutNullFingers = (tracking: AvatarTracking): AvatarTracking => {
 const { fingersSourceId, body: group, ...rest } = structuredClone(tracking);
 const body = normalizeBodyTracking(group);
 return { ...rest, ...(fingersSourceId ? { fingersSourceId } : {}), ...(body ? { body } : {}) };
};

export function applyOperations(scene: SceneView, operations: ScenePatch["operations"], generation: number): Reply<SceneView> {
            const next = structuredClone(scene);
            // A camera that the patch places itself does not follow its target.
            const placed = new Set(operations.flatMap(operation => operation.kind === 'setTransform' ? [operation.entityId] : []));
            for (const operation of operations) {
                if(operation.kind==='createEntity'){
                    if(next.entities.some(e=>e.id===operation.entity.id))return failure('INVALID_INPUT','Duplicate entity ID',[operation.entity.id]);
                    const created=structuredClone(operation.entity);if(created.kind==='avatar'&&created.hiddenMeshes?.length===0)delete created.hiddenMeshes;if((created.kind==='avatar'||created.kind==='mesh')&&created.materials&&Object.keys(created.materials).length===0)delete created.materials;if(created.kind==='tracking')created.generation=generation;if(created.kind==='avatar'&&created.tracking)created.tracking=withoutNullFingers(created.tracking);next.entities.push(created);continue;
                }
                // An output format change has no entity ID; only the OBS output takes one (B22 R3).
                if(operation.kind==='setOutputFormat'){
                    const output=next.outputs.find(item=>item.id===operation.outputId);
                    if(!output)return failure('NOT_FOUND','Output not found',[operation.outputId]);
                    if(output.id!=='output_main')return failure('INVALID_INPUT','Only the OBS output has a format',[output.id]);
                    Object.assign(output,{width:operation.width,height:operation.height,fps:operation.fps,renderScale:operation.renderScale});
                    continue;
                }
                const entity = next.entities.find(entity => entity.id === operation.entityId);
                if (!entity)return failure("NOT_FOUND", "Entity not found", [operation.entityId]);
                switch(operation.kind){
                 case 'renameEntity':entity.name=operation.name;break;
                 case 'removeEntity':
                  if(next.outputs.some(output=>output.cameraId===entity.id))return failure('INVALID_INPUT','Choose another output camera before removal',[entity.id]);
                  next.entities=next.entities.filter(item=>item.id!==entity.id);
                  if(entity.kind==='avatar')for(const camera of next.entities)if(camera.kind==='camera'&&camera.navigation?.mode==='orbitCharacter'&&camera.navigation.targetId===entity.id)camera.navigation.targetId=null;
                  if(entity.kind==='avatar')for(const sender of next.entities)if(sender.kind==='vmcSender'&&sender.vmcSender.avatarId===entity.id)sender.vmcSender.avatarId=null;
                  if(entity.kind==='tracking')for(const avatar of next.entities){if(avatar.kind!=='avatar'||!avatar.tracking)continue;if(avatar.tracking.bodySourceId===entity.id)avatar.tracking.bodySourceId=null;if(avatar.tracking.faceSourceId===entity.id)avatar.tracking.faceSourceId=null;if(avatar.tracking.fingersSourceId===entity.id)delete avatar.tracking.fingersSourceId;}
                  break;
                 case 'setVisibility':entity.visible=operation.visible;break;
                 case 'setTransform':if(entity.kind==='tracking'||entity.kind==='vmcSender')return failure('INVALID_INPUT','Tracking assets have no scene transform',[entity.id]);{
                  const moved=delta(entity.transform.position,operation.transform.position);
                  entity.transform=structuredClone(operation.transform);
                  if(entity.kind==='avatar')for(const id of followers(next,entity.id))if(!placed.has(id)){const camera=next.entities.find(item=>item.id===id)!;camera.transform.position=shifted(camera.transform.position,moved);}
                  break;
                 }
                 case 'setCameraLens':if(entity.kind!=='camera')return failure('INVALID_INPUT','Entity is not a camera',[entity.id]);entity.lens=resolveLensWrite(entity.lens,operation.lens);break;
                 case 'setAvatarIdle':if(entity.kind!=='avatar')return failure('INVALID_INPUT','Entity is not an avatar',[entity.id]);entity.idleAnimation=structuredClone(operation.idleAnimation);break;
                 case 'setAvatarAnimation':if(entity.kind!=='avatar')return failure('INVALID_INPUT','Entity is not an avatar',[entity.id]);entity.animation=structuredClone(operation.animation);break;
                 case 'setAvatarTracking':if(entity.kind!=='avatar')return failure('INVALID_INPUT','Entity is not an avatar',[entity.id]);entity.tracking=withoutNullFingers(operation.tracking);break;
                 case 'setAvatarModel':if(entity.kind!=='avatar')return failure('INVALID_INPUT','Entity is not an avatar',[entity.id]);entity.assetId=operation.assetId;break;
                 case 'setEnvironmentModel':if(entity.kind!=='environment')return failure('INVALID_INPUT','Entity is not an environment',[entity.id]);entity.assetId=operation.assetId;break;
                 case 'setMeshModel':if(entity.kind!=='mesh')return failure('INVALID_INPUT','Entity is not a prop',[entity.id]);entity.source={kind:'asset',assetId:operation.assetId};break;
                 case 'setScreenImage':if(entity.kind!=='screen')return failure('INVALID_INPUT','Entity is not a screen',[entity.id]);entity.content={kind:'image',assetId:operation.assetId};break;
                 case 'setScreenWeb':if(entity.kind!=='screen')return failure('INVALID_INPUT','Entity is not a screen',[entity.id]);entity.content={kind:'web',...structuredClone(operation.web)};break;
                 case 'setScreenVideo':if(entity.kind!=='screen')return failure('INVALID_INPUT','Entity is not a screen',[entity.id]);entity.content={kind:'video',...structuredClone(operation.video)};break;
                 case 'setScreenCapture':if(entity.kind!=='screen')return failure('INVALID_INPUT','Entity is not a screen',[entity.id]);entity.content={kind:'capture',...structuredClone(operation.capture)};break;
                 case 'setEnvironmentReflections':if(entity.kind!=='environment')return failure('INVALID_INPUT','Entity is not an environment',[entity.id]);entity.reflectionsIntensity=operation.reflectionsIntensity;break;
                 case 'setEnvironmentLighting':if(entity.kind!=='environment')return failure('INVALID_INPUT','Entity is not an environment',[entity.id]);entity.allowLightsToAffectCharacters=operation.allowLightsToAffectCharacters;break;
                 case 'setLight':if(entity.kind!=='light')return failure('INVALID_INPUT','Entity is not a light',[entity.id]);entity.light=structuredClone(operation.light);break;
                 case 'setHaze':if(entity.kind!=='haze')return failure('INVALID_INPUT','Entity is not a haze',[entity.id]);entity.haze=structuredClone(operation.haze);break;
                 case 'setSnow':if(entity.kind!=='snow')return failure('INVALID_INPUT','Entity is not a snow',[entity.id]);entity.snow=structuredClone(operation.snow);break;
                 case 'setFpsCounter':if(entity.kind!=='fpsCounter')return failure('INVALID_INPUT','Entity is not an FPS counter',[entity.id]);entity.fpsCounter=structuredClone(operation.fpsCounter);break;
                 case 'setVmcSender':if(entity.kind!=='vmcSender')return failure('INVALID_INPUT','Entity is not a VMC sender',[entity.id]);entity.vmcSender=structuredClone(operation.vmcSender);break;
                 case 'setAvatarExpression':{
                  if(entity.kind!=='avatar')return failure('INVALID_INPUT','Entity is not an avatar',[entity.id]);
                  // Entries, not property writes: a model can name an expression `__proto__`.
                  const kept=Object.entries(entity.expressions??{}).filter(([name])=>name!==operation.name);
                  const expressions=Object.fromEntries(operation.settings?[...kept,[operation.name,structuredClone(operation.settings)]]:kept);
                  if(kept.length||operation.settings)entity.expressions=expressions;else delete entity.expressions;
                  break;
                 }
                 case 'setHiddenMeshes':if(entity.kind!=='avatar')return failure('INVALID_INPUT','Entity is not an avatar',[entity.id]);if(operation.hiddenMeshes.length)entity.hiddenMeshes=[...operation.hiddenMeshes];else delete entity.hiddenMeshes;break;
                 // R20: a character or a prop; `{}` removes the group.
                 case 'setMaterialValues':if(entity.kind!=='avatar'&&entity.kind!=='mesh')return failure('INVALID_INPUT','Entity has no materials',[entity.id]);if(Object.keys(operation.materials).length)entity.materials=structuredClone(operation.materials);else delete entity.materials;break;
                 case 'setAvatarLighting':if(entity.kind!=='avatar')return failure('INVALID_INPUT','Entity is not an avatar',[entity.id]);if(operation.lighting===null)delete entity.lighting;else entity.lighting=structuredClone(operation.lighting);break;
                 // Physics slice 2 R1 and R2: `null` removes the group.
                 case 'setMeshPhysics':if(entity.kind!=='mesh')return failure('INVALID_INPUT','Entity is not a prop',[entity.id]);if(operation.physics===null)delete entity.physics;else entity.physics=structuredClone(operation.physics);break;
                 case 'setAvatarPhysics':if(entity.kind!=='avatar')return failure('INVALID_INPUT','Entity is not an avatar',[entity.id]);if(operation.physics===null)delete entity.physics;else entity.physics=structuredClone(operation.physics);break;
                 case 'setCameraRenderEnvironment':if(entity.kind!=='camera')return failure('INVALID_INPUT','Entity is not a camera',[entity.id]);entity.renderEnvironment=operation.renderEnvironment;break;
                 case 'setCameraAntiAliasing':if(entity.kind!=='camera')return failure('INVALID_INPUT','Entity is not a camera',[entity.id]);entity.antiAliasing=operation.antiAliasing;break;
                 case 'setCameraGrading':if(entity.kind!=='camera')return failure('INVALID_INPUT','Entity is not a camera',[entity.id]);if(operation.grading===null)delete entity.grading;else entity.grading=structuredClone(operation.grading);break;
                 case 'setCameraEffects':if(entity.kind!=='camera')return failure('INVALID_INPUT','Entity is not a camera',[entity.id]);if(operation.effects===null)delete entity.effects;else entity.effects=structuredClone(operation.effects);break;
                 case 'setCameraNavigation':if(entity.kind!=='camera')return failure('INVALID_INPUT','Entity is not a camera',[entity.id]);entity.navigation=structuredClone(operation.navigation);break;
                 case 'setCameraSky':if(entity.kind!=='camera')return failure('INVALID_INPUT','Entity is not a camera',[entity.id]);if(operation.sky===null)delete entity.sky;else entity.sky=structuredClone(operation.sky);break;
                 case 'setTrackingSmoothing':if(entity.kind!=='tracking')return failure('INVALID_INPUT','Entity is not a tracking source',[entity.id]);entity.smoothing=structuredClone(operation.smoothing);break;
                 case 'setTrackingConfig':if(entity.kind!=='tracking'||entity.config.kind!==operation.config.kind)return failure('INVALID_INPUT','Tracking source kind differs',[entity.id]);
                  // A mirror change flips the sign of the captured rotations, so the calibration no longer applies (R5).
                  if(entity.config.kind==='mediapipe'&&operation.config.kind==='mediapipe'&&entity.config.mirror!==operation.config.mirror)delete entity.calibration;
                  entity.config=structuredClone(operation.config);entity.generation=generation;break;
                 case 'setTrackingCalibration':if(entity.kind!=='tracking')return failure('INVALID_INPUT','Entity is not a tracking source',[entity.id]);if(operation.calibration)entity.calibration=structuredClone(operation.calibration);else delete entity.calibration;break;
                 case 'setTrackingMapping':if(entity.kind!=='tracking')return failure('INVALID_INPUT','Entity is not a tracking source',[entity.id]);entity.mapping=structuredClone(operation.mapping);break;
                 // The session resolves a capture into setTrackingCalibration before this step.
                 case 'calibrateTracking':return failure('INVALID_INPUT','Calibration needs a live session',[entity.id]);
                 case 'fitBlendShapeRanges':return failure('INVALID_INPUT','Blend shape fit needs a live session',[entity.id]);
                 // The session takes video control out of the patch before this step (B29 R10).
                 case 'controlScreenVideo':return failure('INVALID_INPUT','Video control needs a live session',[entity.id]);
                }
            }
            if(!SceneViewSchema.safeParse(next).success)return failure('INVALID_INPUT',lightBudgetError(next.entities)??physicalPropsError(next.entities)??'Invalid scene references or budget');
            const shared=newShare(scene,next);
            if(shared)return failure('INVALID_INPUT','Tracking source used by another avatar',shared);
            return { ok: true, data: next };
}

// A delta effect resolves against the running scene of the run, so two effects on one entity give the final state (B26 R10).
const sceneOperation = (entity: SceneView['entities'][number], effect: Exclude<SceneEffect, { kind: 'selectCamera' }>): Reply<PatchOp> => {
 switch (effect.kind) {
  case 'setVisibility': return { ok: true, data: { kind: 'setVisibility', entityId: entity.id, visible: effect.visible } };
  case 'toggleVisibility': return { ok: true, data: { kind: 'setVisibility', entityId: entity.id, visible: !entity.visible } };
  case 'toggleMeshes': case 'setMeshesVisible': {
   if (entity.kind !== 'avatar') return failure('INVALID_INPUT', 'Entity is not an avatar', [entity.id]);
   const hidden = entity.hiddenMeshes ?? [];
   return { ok: true, data: { kind: 'setHiddenMeshes', entityId: entity.id, hiddenMeshes: effect.kind === 'toggleMeshes' ? toggleMeshes(hidden, effect.names) : setMeshesVisible(hidden, effect.names, effect.visible) } };
  }
  case 'setAvatarAnimation': {
   if (entity.kind !== 'avatar') return failure('INVALID_INPUT', 'Entity is not an avatar', [entity.id]);
   return { ok: true, data: { kind: 'setAvatarAnimation', entityId: entity.id, animation: effect.animation } };
  }
 }
};

export function applyEffects(scene: SceneView, effects: SceneEffect[]): Reply<SceneView> {
 let next = structuredClone(scene);
 for (const effect of effects) {
  if (effect.kind === 'selectCamera') {
   const output = next.outputs.find(item => item.id === effect.outputId);
   if (!output) return failure('NOT_FOUND', 'Output not found', [effect.outputId]);
   if (!next.entities.some(entity => entity.id === effect.cameraId && entity.kind === 'camera')) return failure('NOT_FOUND', 'Camera not found', [effect.cameraId]);
   output.cameraId = effect.cameraId;
   // A cut of the main output also moves the editor viewport, as every editor selection path does (B32 R11).
   if (output.id === 'output_main') for (const preview of next.outputs) if (preview.id === 'preview_main') preview.cameraId = effect.cameraId;
   continue;
  }
  const entity = next.entities.find(item => item.id === effect.entityId);
  if (!entity) return failure('NOT_FOUND', 'Entity not found', [effect.entityId]);
  const operation = sceneOperation(entity, effect);
  if (!operation.ok) return operation;
  const applied = applyOperations(next, [operation.data], next.revision);
  if (!applied.ok) return applied;
  next = applied.data;
 }
 return { ok: true, data: next };
}
