import {invoke} from '@tauri-apps/api/core';
import {toasts} from '@oshi-connect/ui';
import {joinLink,safetyWords} from '@opensekai/contracts';
import {approveKnock,consentReady,createRoomBody,emptyGuestRoom,guestName,hostRoom,knockCall,knocksFromRelay,newKnocks,pastedJoin,readGuestPrefs,relayBase,relayRoot,REQUEST_POLL_MS,setDelay,setRate,withKnocks,writeGuestPrefs,type GuestRoom,type RoomGuest} from './guest-room';
import {setPoseRate,setPoseSending,setRoomOffset} from './pose-link';

// The room belongs to the app run, not to a panel: a rail change must not end it (R17).
type Words=readonly [string,string,string];
export type GuestPhase='idle'|'waiting'|'connected';
interface GuestState {phase:GuestPhase;id:string;words:Words|null;error:string|null}
const storage=(()=>{try{return globalThis.localStorage??null;}catch{return null;}})();
const prefs=readGuestPrefs(storage);
const idle=(error:string|null=null):GuestState=>({phase:'idle',id:'',words:null,error});

let room=$state<GuestRoom>({...emptyGuestRoom(),sendMotion:prefs.sendMotion,rememberMotion:prefs.sendMotion});
let starting=$state(false),hostError=$state<string|null>(null);
let guest=$state<GuestState>(idle());
let name=$state(prefs.name),link=$state('');
// The character whose motion the guest sends. Null is the first character of the scene.
let characterId=$state<string|null>(null);
let hostKey:Uint8Array|null=null,requestTimer:ReturnType<typeof setTimeout>|undefined,waitRun=0;

const keyBytes=(text:string)=>Uint8Array.from(atob(text),char=>char.charCodeAt(0));
const post=(url:string,body:unknown)=>invoke<{status:number;body:Record<string,unknown>}>('relay_call',{url,body});
// A failed host call gives `{message}`. The text says which step failed, and why when the host said it.
const failure=(what:string,cause:unknown)=>{const why=cause&&typeof cause==='object'&&'message' in cause&&typeof cause.message==='string'?cause.message:typeof cause==='string'?cause:'';return why?`${what}: ${why.slice(0,120)}`:what;};
const remember=()=>writeGuestPrefs(storage,{name:name.trim(),sendMotion:room.sendMotion},room.rememberMotion);
function syncPose(){
 setPoseRate(room.rate);
 setPoseSending({sending:guest.phase==='connected'&&consentReady(room,'motion'),participantId:guest.id,hz:room.rate});
}
async function readRequests(){
 const {roomId,hostSecret,relayUrl}=room;
 if(!roomId||!hostSecret||!hostKey)return;
 const response=await post(`${relayRoot(relayUrl)}/${roomId}/knocks`,{hostSecret});
 if(response.status!==200){hostError='Could not read the join requests';return;}
 const rows=(response.body as {knocks:{participantId:string;name:string;knockedAt:number;publicKey:string|null}[]}).knocks;
 const next=withKnocks(room,knocksFromRelay(rows,hostKey,Date.now()));
 const added=newKnocks(room.knocks,next.knocks);
 // The guest reads the pose key only after Accept, so one wrap for each new request is enough.
 for(const knock of added){
  if(!knock.publicKey)continue;
  const wrapped=await invoke<{wrappedKey:string}>('pose',{action:'wrap',payload:{publicKey:knock.publicKey}});
  await post(`${relayRoot(relayUrl)}/${roomId}/wrap`,{hostSecret,participantId:knock.id,wrappedKey:wrapped.wrappedKey});
 }
 if(room.roomId!==roomId)return;
 room={...room,knocks:next.knocks};hostError=null;
 for(const knock of added)toasts.push({variant:'info',message:`${knock.name} wants to join`},8000);
}
function pollRequests(){
 clearTimeout(requestTimer);
 requestTimer=setTimeout(()=>{void readRequests().catch(cause=>{hostError=failure('Could not read the join requests',cause);}).finally(pollRequests);},REQUEST_POLL_MS);
}
async function waitForHost(relayUrl:string,roomId:string,participantId:string,waitSecret:string,run:number){
 if(run!==waitRun)return;
 try{
  const response=await post(`${relayRoot(relayUrl)}/${roomId}/wait`,{participantId,waitSecret});
  if(run!==waitRun)return;
  if(response.status===410){guest=idle('The request ended. Join again.');return;}
  const body=response.body as {status?:string;participantSecret?:string;wrappedKey?:string|null};
  if(body.status==='approved'&&body.participantSecret){
   if(body.wrappedKey)await invoke('pose',{action:'unwrap',payload:{wrappedKey:body.wrappedKey}});
   await invoke('pose',{action:'connect',payload:{relayUrl,roomId,participantSecret:body.participantSecret}});
   guest={...guest,phase:'connected',error:null};
   syncPose();
   return;
  }
 }catch{/* The next read tries again. */}
 setTimeout(()=>{void waitForHost(relayUrl,roomId,participantId,waitSecret,run);},1000);
}

export const collab={
 get room(){return room;},
 get hosting(){return room.roomId!==null;},
 get starting(){return starting;},
 get hostError(){return hostError;},
 get guest(){return guest;},
 /** True while the guest is in a room and gave the motion consent. */
 get sending(){return guest.phase==='connected'&&consentReady(room,'motion');},
 get characterId(){return characterId;},
 set characterId(value:string|null){characterId=value;},
 get name(){return name;},
 set name(value:string){name=value;remember();},
 get link(){return link;},
 set link(value:string){link=value;if(guest.phase==='idle'&&guest.error)guest=idle();},
 /** An `opensekai://` join link that the OS gave to the app. It starts the join request at once: the person opened the link to join. */
 openLink(join:{roomId:string;secret:string},relayUrl:string|null|undefined){
  if(room.roomId!==null||guest.phase!=='idle'){toasts.push({variant:'info',message:'You are in a room. The invite link did not join.'},8000);return;}
  try{link=joinLink(join.roomId,join.secret.toLowerCase());}catch{link='';return;}
  void this.join(relayUrl);
 },
 async start(relayUrl:string|null|undefined){
  if(starting||room.roomId)return;
  starting=true;hostError=null;
  try{
   const relay=relayBase(relayUrl);
   const prepared=await invoke<{publicKey:string}>('pose',{action:'prepare',payload:{role:'host'}});
   const codeBytes=crypto.getRandomValues(new Uint8Array(4));
   const response=await post(relayRoot(relay),createRoomBody('host',codeBytes,prepared.publicKey));
   if(response.status!==200){hostError='Could not start hosting';return;}
   const created=response.body as {roomId:string;hostSecret:string;participantSecret:string;linkSecret:string;roomCode:string|null};
   await invoke('pose',{action:'connect',payload:{relayUrl:relay,roomId:created.roomId,participantSecret:created.participantSecret}});
   hostKey=keyBytes(prepared.publicKey);
   room=hostRoom({...room,relayUrl:relay},created,codeBytes);
   pollRequests();
  }catch(cause){hostError=failure('Could not start hosting',cause);}finally{starting=false;}
 },
 /** Approves one join request. Returns the guest, so the caller can add its source (R20). */
 async accept(id:string):Promise<RoomGuest|null>{
  const knock=room.knocks.find(item=>item.id===id);
  if(!knock||!room.roomId||!room.hostSecret)return null;
  try{
   const response=await post(`${relayRoot(room.relayUrl)}/${room.roomId}/approve`,{hostSecret:room.hostSecret,participantId:id});
   if(response.status!==200){hostError='Could not accept the guest';return null;}
  }catch(cause){hostError=failure('Could not accept the guest',cause);return null;}
  room=approveKnock(room,id);hostError=null;
  return {id,name:knock.name};
 },
 async join(relayUrl:string|null|undefined){
  if(guest.phase!=='idle')return;
  const target=pastedJoin(link);
  if(!target){guest=idle('This is not a room code or an invite link');return;}
  const relay=relayBase(relayUrl);
  try{
   const prepared=await invoke<{publicKey:string}>('pose',{action:'prepare',payload:{role:'guest'}});
   const call=knockCall(relay,target,guestName(name),prepared.publicKey);
   const response=await post(call.url,call.body);
   const body=response.body as {roomId?:string;participantId?:string;waitSecret?:string;hostPublicKey?:string|null};
   if(response.status===409){guest=idle('The room is full');return;}
   if(response.status!==200||!body.roomId||!body.participantId||!body.waitSecret){guest=idle(target.kind==='code'?'Could not find the room. Check the code.':'Could not find the room. Ask for a new link.');return;}
   const host=body.hostPublicKey?keyBytes(body.hostPublicKey):null;
   guest={phase:'waiting',id:body.participantId,words:host?safetyWords(keyBytes(prepared.publicKey),host):null,error:null};
   void waitForHost(relay,body.roomId,body.participantId,body.waitSecret,++waitRun);
  }catch(cause){guest=idle(failure('Could not join',cause));}
 },
 setSendMotion(value:boolean){room={...room,sendMotion:value,rememberMotion:value&&room.rememberMotion};remember();syncPose();},
 setRemember(value:boolean){room={...room,rememberMotion:value};remember();},
 setRate(value:30|60){room=setRate(room,value);syncPose();},
 /** Moves the delay value. The caller writes the scene on release (R26). */
 setDelay(value:number){room=setDelay(room,value);setRoomOffset(room.offsetMs);return room.offsetMs;},
};
