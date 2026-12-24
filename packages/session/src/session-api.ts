import type { AppApi, Reply } from '@opensekai/contracts';
import type { Session } from './session';

export const SESSION_METHODS = ['sceneInspect', 'scenePatch', 'proposalApply', 'sceneReplace', 'cameraSelect', 'blueprintRun', 'blueprintEdit', 'blueprintInspect', 'blueprintDebug', 'trackingProbe', 'physicsProbe', 'expressionGet', 'expressionSet', 'meshList', 'materialList'] as const;
export type SessionMethod = (typeof SESSION_METHODS)[number];
export const isSessionMethod = (method: string): method is SessionMethod => (SESSION_METHODS as readonly string[]).includes(method);

export function sessionApi(session: Session): Pick<AppApi, SessionMethod> {
 return {
  sceneInspect: async ({ sceneId }) => sceneId === session.inspect().sceneId
   ? { ok: true, data: session.inspect() }
   : { ok: false, error: { code: 'NOT_FOUND', message: 'Scene not found', ids: [sceneId] } },
  scenePatch: async patch => session.applyPatch(patch),
  proposalApply: async params => session.applyProposal(params),
  sceneReplace: async ({ scene, expectedRevision }) => session.replaceScene(scene, expectedRevision),
  cameraSelect: async params => session.selectCamera(params),
  blueprintRun: async params => ('event' in params ? session.emitBlueprintEvent(params.event, params.payload) : session.runBlueprint(params.graphId, params.triggerNodeId)),
  blueprintEdit: async batch => session.editBlueprints(batch),
  blueprintInspect: async ({ sinceRevision }) => ({ ok: true, data: session.inspectBlueprints(sinceRevision) }) satisfies Reply<unknown>,
  blueprintDebug: async ({ since }) => ({ ok: true, data: session.debugBlueprints(since) }) satisfies Reply<unknown>,
  trackingProbe: async params => session.probeTracking(params),
  physicsProbe: async () => ({ ok: true, data: session.probePhysics() }),
  expressionGet: async ({ avatarId }) => session.getExpressions(avatarId),
  expressionSet: async ({ avatarId, name, active }) => session.setExpression(avatarId, name, active),
  meshList: async ({ avatarId }) => session.meshList(avatarId),
  materialList: async ({ entityId }) => session.materialList(entityId),
 };
}
