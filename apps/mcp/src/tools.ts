import { z } from 'zod';
import { MAX_YOUTUBE_LINK, ParamSchemas, ResultSchemas, SceneReplaceInputSchema, replySchema, validateCall, type AppApi, type Reply } from '@opensekai/contracts';
export const toolMethods = { app_status: 'appStatus', scene_inspect: 'sceneInspect', scene_patch: 'scenePatch', scene_replace: 'sceneReplace', camera_select: 'cameraSelect', camera_screenshot: 'cameraScreenshot', blueprint_run: 'blueprintRun', blueprint_edit: 'blueprintEdit', blueprint_inspect: 'blueprintInspect', blueprint_debug_log: 'blueprintDebug', tracking_probe: 'trackingProbe', physics_probe: 'physicsProbe', capture_frame: 'captureFrame', benchmark_start: 'benchmarkStart', benchmark_status: 'benchmarkStatus', benchmark_cancel: 'benchmarkCancel', evidence_read: 'evidenceRead', asset_list: 'assetList', expression_get: 'expressionGet', expression_set: 'expressionSet', mesh_list: 'meshList', material_list: 'materialList' } as const;
export { ParamSchemas };
export const inputSchema = (method: keyof typeof ParamSchemas) => method === 'sceneReplace' ? SceneReplaceInputSchema : ParamSchemas[method];
export const respond = (reply: Reply<unknown>) => ({isError:!reply.ok,content:[{type:'text' as const,text:JSON.stringify(reply)}],structuredContent:reply});
export const failure = (code: 'INVALID_INPUT' | 'UNAVAILABLE' | 'NOT_FOUND', message: string): Reply<never> => ({ok:false,error:{code,message,ids:[]}});
export async function invokeTool(api: AppApi, method: keyof AppApi, params: unknown): Promise<Reply<unknown>> {
 const valid = validateCall(method, params);
 if (!valid.ok) return valid;
 try {
  const call = api[method] as (params: unknown) => Promise<Reply<unknown>>;
  const result = replySchema(ResultSchemas[method]).safeParse(await call(valid.data.params));
  return result.success ? result.data : failure('INVALID_INPUT', 'Invalid application reply');
 } catch { return failure('UNAVAILABLE', 'Application connection unavailable'); }
}
// youtube_link_set takes the link alone and maps to integrationsSet {youtube: {link}}; the host checks the link itself.
export const YouTubeLinkParams = z.strictObject({ link: z.string().max(MAX_YOUTUBE_LINK).nullable() });
export async function youtubeLinkTool(api: AppApi, params: unknown): Promise<Reply<unknown>> {
 const valid = YouTubeLinkParams.safeParse(params);
 return valid.success ? invokeTool(api, 'integrationsSet', { youtube: { link: valid.data.link } }) : failure('INVALID_INPUT', 'Invalid tool parameters');
}
