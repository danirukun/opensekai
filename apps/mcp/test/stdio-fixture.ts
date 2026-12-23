import { createHash } from 'node:crypto';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { makeSmokeScene, physicsProbeOff, type AppApi, type Reply } from '@opensekai/contracts';
import { createMcpServer } from '../src/server';
// The fixture host answers integrationsSet with a waiting status for any link; only the Rust host parses links.
export function fixtureApi(): AppApi {
 const scene = makeSmokeScene();
 let link: string | null = null;
 const youtube = () => ({link,state:link === null ? 'notConnected' as const : 'waiting' as const,error:null,videoId:null,items:0,skipped:0,redemptions:0,dropped:0});
 const ok = <T>(data:T):Reply<T> => ({ok:true,data});
 const denied = async ():Promise<Reply<never>> => ({ok:false,error:{code:'FORBIDDEN',message:'Capability denied',ids:[]}});
 return {
  appStatus:async () => ok({schemaVersion:1,sessionId:'fixture',ready:true,revision:scene.revision,capabilities:['read','edit'],warnings:[],outputs:[],youtube:youtube()}),
  integrationsSet:async p => { link = p.youtube.link?.trim() || null; return ok(youtube()); },
  sceneInspect:async () => ok(structuredClone(scene)),
  scenePatch:async p => p.expectedRevision !== scene.revision ? {ok:false,error:{code:'CONFLICT',message:'Stale revision',ids:[]}} : ok({revision:++scene.revision}),
  sceneReplace:denied,
  blueprintEdit:async () => ok({revision:1,keystrokes:[]}),
  blueprintInspect:async () => ok({kind:'snapshot' as const,revision:0,blueprints:[],errors:[]}),
  blueprintDebug:async () => ok({epoch:'fixture',latest:0,next:0,dropped:0,entries:[],values:[]}),
  trackingProbe:async ({sourceId}) => ok({sourceId,generation:0,state:'waiting' as const,values:{},peaks:{},presentChannels:[],eyeBones:false}),
  physicsProbe:async () => ok(physicsProbeOff()),
  cameraScreenshot:async p => p.cameraId !== 'camera_main' ? {ok:false,error:{code:'NOT_FOUND',message:'Camera not found',ids:[p.cameraId]}} : ok({fileName:'20261017-090507-042-camera_main.png',width:1920 as const,height:1080 as const,bytes:1024,sha256:'0'.repeat(64),cameraId:p.cameraId,revision:p.expectedRevision}),
  cameraSelect:denied,blueprintRun:denied,captureFrame:async () => ({ok:false,error:{code:'RATE_LIMITED',message:'Capture limit',ids:[]}}),benchmarkStart:denied,benchmarkStatus:denied,benchmarkCancel:denied,
  assetList:async () => ok({assets:[{id:'avatar_one',kind:'avatar' as const,name:'One'},{id:'image_logo',kind:'image' as const,name:'Logo'},{id:'video_loop',kind:'video' as const,name:'Loop'},{id:'scene_room',kind:'scene' as const,name:'Room',credits:{title:'Room',author:'Ada',license:'CC-BY-4.0',sourceUrl:'https://example.com/room'}}],next:null}),
  expressionGet:denied,expressionSet:denied,meshList:denied,materialList:denied,proposalApply:denied,
  evidenceRead:async () => ok({id:'opaque',kind:'capture',sessionId:'fixture',fixtureId:'smoke_v1',appCommit:'fixture',resources:[{uri:'opensekai://evidence/opaque/capture.png',mimeType:'image/png',bytes:3,sha256:createHash('sha256').update(new Uint8Array([1,2,3])).digest('hex')}]})
 };
}
if (process.argv[1]?.endsWith('stdio-fixture.ts')) {
 let reads = 0;
 const server = createMcpServer(fixtureApi(),async uri => {if(uri !== 'opensekai://evidence/opaque/capture.png' || reads++ > 0) throw new Error('NOT_FOUND');return new Uint8Array([1,2,3]);});
 process.stderr.write('fixture ready\n');
 await server.connect(new StdioServerTransport());
}
