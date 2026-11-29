import {invoke} from '@tauri-apps/api/core';
import {toasts} from '@oshi-connect/ui';
import {AssetRecordSchema,joinLink,safetyWords,type AssetRecord} from '@opensekai/contracts';
import {AVATAR_TRIES,avatarChanges,sharedAvatar,withAvatars} from './guest-avatar';
import {approveKnock,closedRoom,createRoomBody,emptyGuestRoom,endMessage,guestName,guestsGone,hostRoom,knockCall,knocksFromRelay,newKnocks,pastedJoin,poseSender,readGuestPrefs,relayBase,relayRoot,REQUEST_POLL_MS,setDelay,setRate,withKnocks,withoutGuest,writeGuestPrefs,type GuestRoom,type RoomGuest} from './guest-room';
import {setPoseRate,setPoseSending,setRoomOffset} from './pose-link';

// The room belongs to the app run, not to a panel: a rail change must not end it (R17).
type Words=readonly [string,string,string];
export type GuestPhase='idle'|'waiting'|'connected';
// `hostId` is the participant ID of the host of the room that the guest is in. The host can share its motion with it.
interface GuestState {phase:GuestPhase;id:string;hostId:string;words:Words|null;error:string|null}
// What the guest needs to read its state in the room and to leave it. The participant secret comes with the answer of the host.
interface GuestSeat {relayUrl:string;roomId:string;participantId:string;waitSecret:string;participantSecret:string|null}
// The avatar of the guest on its way to the host.
interface AvatarState {phase:'idle'|'sending'|'sent'|'failed';error:string|null}
const storage=(()=>{try{return globalThis.localStorage??null;}catch{return null;}})();
const prefs=readGuestPrefs(storage);
const idle=(error:string|null=null):GuestState=>({phase:'idle',id:'',hostId:'',words:null,error});

let room=$state<GuestRoom>({...emptyGuestRoom(),sendMotion:prefs.sendMotion,shareAvatar:prefs.shareAvatar,remember:prefs.sendMotion||prefs.shareAvatar});
let starting=$state(false),hostError=$state<string|null>(null);
let guest=$state<GuestState>(idle());
let name=$state(prefs.name),link=$state('');
// The character whose motion the guest sends. Null is the first character of the scene.
let characterId=$state<string|null>(null);
// The model of that character, and what the guest gave to the relay: the asset that it sent or sends now.
let avatarAssetId:string|null=null,sentAvatar:string|null=null,avatarRun=0,sendTries=0;
// The tries of the host to take one avatar, by avatar ID.
const takeTries=new Map<string,number>();
let avatar=$state<AvatarState>({phase:'idle',error:null});
// The guests whose avatar the host takes now. A large model needs a minute or more, so the panel shows it.
let avatarLoading=$state<string[]>([]);
let hostKey:Uint8Array|null=null,requestTimer:ReturnType<typeof setTimeout>|undefined,seat:GuestSeat|null=null,waitRun=0;
const goneListeners=new Set<(participantIds:string[])=>void>();
const avatarListeners=new Set<(event:{guest:RoomGuest;record:AssetRecord})=>void>(),avatarGoneListeners=new Set<(participantIds:string[])=>void>();

const keyBytes=(text:string)=>Uint8Array.from(atob(text),char=>char.charCodeAt(0));
const post=(url:string,body:unknown)=>invoke<{status:number;body:Record<string,unknown>}>('relay_call',{url,body});
// A failed host call gives `{message}`. The text says which step failed, and why when the host said it.
const failure=(what:string,cause:unknown)=>{const why=cause&&typeof cause==='object'&&'message' in cause&&typeof cause.message==='string'?cause.message:typeof cause==='string'?cause:'';return why?`${what}: ${why.slice(0,120)}`:what;};
const remember=()=>writeGuestPrefs(storage,{name:name.trim(),sendMotion:room.sendMotion,shareAvatar:room.shareAvatar},room.remember);
const closePose=()=>{void invoke('pose',{action:'close',payload:{}}).catch(()=>{});};
// The sources of guests that are no longer in the room have no use: the scene owner removes them.
const tellGone=(guests:readonly RoomGuest[])=>{if(guests.length)for(const listener of goneListeners)listener(guests.map(item=>item.id));};
const sender=()=>poseSender(room,{connected:guest.phase==='connected',id:guest.id});
function syncPose(){
 const id=sender();
 setPoseRate(room.rate);
 setPoseSending({sending:id!==null,participantId:id??'',hz:room.rate});
}
// The guest gives the model of its character to the host, or takes it back (R45, R46).
function syncAvatar(){
 const wanted=sharedAvatar({connected:guest.phase==='connected',shareAvatar:room.shareAvatar,assetId:avatarAssetId}),current=seat;
 // No change. A send that waits for its next try ends here when the guest cleared the consent.
 if(wanted===sentAvatar){if(!wanted&&avatar.phase==='sending')avatar={phase:'idle',error:null};return;}
 const run=++avatarRun,had=sentAvatar;
 sentAvatar=wanted;sendTries++;
 if(!current?.participantSecret){avatar={phase:'idle',error:null};return;}
 const url=`${relayRoot(current.relayUrl)}/${current.roomId}/avatar`,participantSecret=current.participantSecret;
 const takeBack=()=>{void post(`${url}/remove`,{participantSecret}).catch(()=>{/* The relay drops the avatar with the guest. */});};
 if(!wanted){avatar={phase:'idle',error:null};if(had)takeBack();return;}
 avatar={phase:'sending',error:null};
 invoke('guest_avatar',{action:'send',payload:{url,participantSecret,participantId:current.participantId,assetId:wanted}}).then(()=>{
  if(run===avatarRun)avatar={phase:'sent',error:null};
  // The guest cleared the consent while the model was on its way. The relay has it now, so it goes back.
  else if(sentAvatar===null&&seat===current)takeBack();
 },cause=>{
  if(run!==avatarRun)return;
  // A relay that the app did not reach can be there a moment later, so the send starts again.
  if(sendTries<AVATAR_TRIES){sentAvatar=null;setTimeout(()=>{if(run===avatarRun)syncAvatar();},5000);return;}
  avatar={phase:'failed',error:failure('Could not send the avatar',cause)};
 });
}
// A new choice of the guest starts the count of the tries again.
function shareAgain(){sendTries=0;syncAvatar();}
const tellAvatarGone=(guests:readonly RoomGuest[])=>{if(guests.length)for(const listener of avatarGoneListeners)listener(guests.map(item=>item.id));};
// The host takes the avatar of one guest: the host process downloads it, opens it, and checks it (R48).
async function takeAvatar(owner:RoomGuest,avatarId:string){
 const {roomId,hostSecret,relayUrl}=room;
 if(!roomId||!hostSecret)return;
 const current=()=>room.roomId===roomId&&room.guests.some(item=>item.id===owner.id&&item.avatarId===avatarId);
 const tries=(takeTries.get(avatarId)??0)+1;
 takeTries.set(avatarId,tries);
 avatarLoading=[...avatarLoading.filter(id=>id!==owner.id),owner.id];
 if(tries===1)toasts.push({variant:'info',message:`Loading the avatar of ${owner.name}`},8000);
 try{
  const reply=await invoke<{record:unknown}>('guest_avatar',{action:'take',payload:{url:`${relayRoot(relayUrl)}/${roomId}/avatar/read`,hostSecret,participantId:owner.id}});
  const record=AssetRecordSchema.parse(reply.record);
  // The guest can be gone, or can have another avatar, since the take started.
  if(!current()){void invoke('guest_avatar',{action:'drop',payload:{assetIds:[record.id]}}).catch(()=>{});return;}
  for(const listener of avatarListeners)listener({guest:owner,record});
  // The host has the model, so the relay can drop the bytes.
  await post(`${relayRoot(relayUrl)}/${roomId}/avatar/done`,{hostSecret,participantId:owner.id,avatarId});
 }catch{
  if(!current())return;
  // The next read of the guest list takes the avatar again, because the host does not have it.
  if(tries<AVATAR_TRIES)room={...room,guests:room.guests.map(item=>item.id===owner.id?{...item,avatarId:null}:item)};
  else toasts.push({variant:'error',message:`Could not load the avatar of ${owner.name}`},8000);
 }
 // A newer avatar of the same guest has its own take, which keeps the mark.
 finally{if(!room.guests.some(item=>item.id===owner.id&&item.avatarId&&item.avatarId!==avatarId))avatarLoading=avatarLoading.filter(id=>id!==owner.id);}
}
// The host side ends: the timer, the key, and the pose channel go, and the guest sources and avatars with them.
function endHosting(message:string|null=null){
 clearTimeout(requestTimer);
 const guests=room.guests;
 room=closedRoom(room);hostKey=null;hostError=message;
 takeTries.clear();avatarLoading=[];
 syncPose();
 closePose();
 tellGone(guests);
 // Without a room, the host process keeps no model of a guest (R51).
 void invoke('guest_avatar',{action:'clear',payload:{}}).catch(()=>{});
}
async function readRequests(){
 const {roomId,hostSecret,relayUrl}=room,before=room.guests;
 if(!roomId||!hostSecret||!hostKey)return;
 const response=await post(`${relayRoot(relayUrl)}/${roomId}/knocks`,{hostSecret});
 if(room.roomId!==roomId)return;
 // The relay keeps rooms in memory. After a relay restart the room is not there.
 if(response.status===404){endHosting('The relay closed the room. Start hosting again.');return;}
 if(response.status!==200){hostError='Could not read the join requests';return;}
 const body=response.body as {knocks:{participantId:string;name:string;knockedAt:number;publicKey:string|null}[];guests?:string[];avatars?:Record<string,unknown>};
 const requests=knocksFromRelay(body.knocks,hostKey,Date.now());
 const added=newKnocks(room.knocks,withKnocks(room,requests).knocks);
 // The guest reads the pose key only after Accept, so one wrap for each new request is enough.
 for(const knock of added){
  if(!knock.publicKey)continue;
  const wrapped=await invoke<{wrappedKey:string}>('pose',{action:'wrap',payload:{publicKey:knock.publicKey}});
  await post(`${relayRoot(relayUrl)}/${roomId}/wrap`,{hostSecret,participantId:knock.id,wrappedKey:wrapped.wrappedKey});
 }
 if(room.roomId!==roomId)return;
 const gone=body.guests?guestsGone(before,body.guests).filter(item=>room.guests.some(current=>current.id===item.id)):[];
 // The room can have a new guest since the read started, so the lists come from the room as it is now.
 room=withKnocks({...room,guests:room.guests.filter(item=>!gone.some(left=>left.id===item.id))},requests);hostError=null;
 for(const knock of added)toasts.push({variant:'info',message:`${knock.name} wants to join`},8000);
 for(const left of gone)toasts.push({variant:'info',message:`${left.name} left`},8000);
 tellGone(gone);
 if(body.avatars&&typeof body.avatars==='object'){
  const changes=avatarChanges(room.guests,body.avatars);
  room={...room,guests:withAvatars(room.guests,body.avatars)};
  tellAvatarGone(changes.gone);
  for(const item of changes.take)void takeAvatar(item.guest,item.avatarId);
 }
}
function pollRequests(){
 clearTimeout(requestTimer);
 if(room.roomId===null)return;
 requestTimer=setTimeout(()=>{void readRequests().catch(cause=>{hostError=failure('Could not read the join requests',cause);}).finally(pollRequests);},REQUEST_POLL_MS);
}
// The guest side ends: no more reads, no pose, no channel.
function endGuest(message:string|null=null){
 const host=guest.hostId;
 waitRun++;seat=null;
 // The relay drops the avatar with the place of the guest.
 avatarRun++;sentAvatar=null;sendTries=0;avatar={phase:'idle',error:null};
 guest=idle(message);
 // The source that showed the motion of the host has no more use.
 if(host)tellGone([{id:host,name:''}]);
 syncPose();
 closePose();
}
// While the guest waits, this reads the answer of the host each second. In the room, it reads each
// `REQUEST_POLL_MS` whether the room and the place of the guest are still there.
async function watchSeat(run:number){
 const current=seat;
 if(run!==waitRun||!current)return;
 let delay=1000;
 try{
  const response=await post(`${relayRoot(current.relayUrl)}/${current.roomId}/wait`,{participantId:current.participantId,waitSecret:current.waitSecret});
  if(run!==waitRun)return;
  const ended=endMessage(response.status,guest.phase==='connected');
  if(ended){endGuest(ended);return;}
  const body=response.body as {status?:string;participantSecret?:string;wrappedKey?:string|null};
  if(guest.phase==='waiting'&&body.status==='approved'&&body.participantSecret){
   if(body.wrappedKey)await invoke('pose',{action:'unwrap',payload:{wrappedKey:body.wrappedKey}});
   try{await invoke('pose',{action:'connect',payload:{relayUrl:current.relayUrl,roomId:current.roomId,participantSecret:body.participantSecret}});}
   // The host accepted, but the motion channel did not open. The next read tries again, and the guest sees why it waits.
   catch(cause){if(run===waitRun)guest={...guest,error:failure('The motion channel did not open. Trying again',cause)};throw cause;}
   if(run!==waitRun)return;
   current.participantSecret=body.participantSecret;
   guest={...guest,phase:'connected',error:null};
   syncPose();
   syncAvatar();
  }
  if(guest.phase==='connected')delay=REQUEST_POLL_MS;
 }catch{/* The next read tries again. */}
 setTimeout(()=>{void watchSeat(run);},delay);
}

export const collab={
 get room(){return room;},
 get hosting(){return room.roomId!==null;},
 get starting(){return starting;},
 get hostError(){return hostError;},
 get guest(){return guest;},
 /** True while this app sends motion: a guest in a room with the consent, or a host that shares its motion. */
 get sending(){return sender()!==null;},
 /** Where this app is in a room, for the Debug part of the panel. */
 get seat(){
  if(room.roomId!==null)return {role:'host' as const,relayUrl:room.relayUrl,roomId:room.roomId,participantId:room.hostId??'',hostId:room.hostId??''};
  if(guest.phase!=='idle'&&seat)return {role:'guest' as const,relayUrl:seat.relayUrl,roomId:seat.roomId,participantId:guest.id,hostId:guest.hostId};
  return {role:null,relayUrl:'',roomId:'',participantId:'',hostId:''};
 },
 /** True while poses of other participants can come in: a host with a room, or a guest in a room. */
 get receiving(){return room.roomId!==null||guest.phase==='connected';},
 get characterId(){return characterId;},
 set characterId(value:string|null){characterId=value;},
 /** The model of the shared character. The scene owner sets it. A change in a room sends the new model (R46). */
 get avatarAssetId(){return avatarAssetId;},
 set avatarAssetId(value:string|null){if(value===avatarAssetId)return;avatarAssetId=value;shareAgain();},
 /** The avatar of the guest on its way to the host. */
 get avatar(){return avatar;},
 /** The participant IDs of the guests whose avatar the host takes now. */
 get avatarLoading(){return avatarLoading;},
 get name(){return name;},
 set name(value:string){name=value;remember();},
 get link(){return link;},
 set link(value:string){link=value;if(guest.phase==='idle'&&guest.error)guest=idle();},
 /** Calls the listener with the participant IDs of guests that left the room of this host, for each reason. */
 onGone(listener:(participantIds:string[])=>void){goneListeners.add(listener);return()=>{goneListeners.delete(listener);};},
 /** Calls the listener with the checked model of a guest. The host process keeps the bytes; the record names them. */
 onAvatar(listener:(event:{guest:RoomGuest;record:AssetRecord})=>void){avatarListeners.add(listener);return()=>{avatarListeners.delete(listener);};},
 /** Calls the listener with the participant IDs of guests that are in the room and took their avatar back. */
 onAvatarGone(listener:(participantIds:string[])=>void){avatarGoneListeners.add(listener);return()=>{avatarGoneListeners.delete(listener);};},
 /** An `opensekai://` join link that the OS gave to the app. It starts the join request at once: the person opened the link to join. */
 openLink(join:{roomId:string;secret:string},relayUrl:string|null|undefined){
  if(room.roomId!==null||guest.phase!=='idle'){toasts.push({variant:'info',message:'You are in a room. The invite link did not join.'},8000);return;}
  try{link=joinLink(join.roomId,join.secret.toLowerCase());}catch{link='';return;}
  // The person did not select this room in the app, so a stored consent does not give the model file to its host (R43).
  room={...room,shareAvatar:false};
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
   const created=response.body as {roomId:string;hostSecret:string;participantId:string;participantSecret:string;linkSecret:string;roomCode:string|null};
   await invoke('pose',{action:'connect',payload:{relayUrl:relay,roomId:created.roomId,participantSecret:created.participantSecret}});
   hostKey=keyBytes(prepared.publicKey);
   room=hostRoom({...room,relayUrl:relay},created,codeBytes);
   syncPose();
   pollRequests();
  }catch(cause){hostError=failure('Could not start hosting',cause);}finally{starting=false;}
 },
 /** Closes the room of this host. Each guest sees that the host ended the room. */
 async stop(){
  const {roomId,hostSecret,relayUrl}=room;
  if(!roomId||!hostSecret)return;
  endHosting();
  // The room is closed for this app already. A relay that did not get the call drops the room at its next start.
  try{await post(`${relayRoot(relayUrl)}/${roomId}/close`,{hostSecret});}catch{/* see above */}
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
 /** Removes a guest from the room, or refuses a join request. */
 async remove(id:string){
  const {roomId,hostSecret,relayUrl}=room,left=room.guests.filter(item=>item.id===id);
  if(!roomId||!hostSecret)return;
  try{
   const response=await post(`${relayRoot(relayUrl)}/${roomId}/remove`,{hostSecret,participantId:id});
   // 404: the guest left a moment ago. The result for the host is the same.
   if(response.status!==200&&response.status!==404){hostError='Could not remove the guest';return;}
  }catch(cause){hostError=failure('Could not remove the guest',cause);return;}
  room=withoutGuest(room,id);hostError=null;
  tellGone(left);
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
   const body=response.body as {roomId?:string;participantId?:string;waitSecret?:string;hostParticipantId?:string|null;hostPublicKey?:string|null};
   if(response.status===409){guest=idle('The room is full');return;}
   if(response.status!==200||!body.roomId||!body.participantId||!body.waitSecret){guest=idle(target.kind==='code'?'Could not find the room. Check the code.':'Could not find the room. Ask for a new link.');return;}
   const host=body.hostPublicKey?keyBytes(body.hostPublicKey):null;
   guest={phase:'waiting',id:body.participantId,hostId:typeof body.hostParticipantId==='string'?body.hostParticipantId:'',words:host?safetyWords(keyBytes(prepared.publicKey),host):null,error:null};
   seat={relayUrl:relay,roomId:body.roomId,participantId:body.participantId,waitSecret:body.waitSecret,participantSecret:null};
   void watchSeat(++waitRun);
  }catch(cause){guest=idle(failure('Could not join',cause));}
 },
 /** The guest leaves the room, or takes back a join request. The motion stops at once. */
 async leave(){
  const current=seat;
  if(!current)return;
  endGuest();
  try{await post(`${relayRoot(current.relayUrl)}/${current.roomId}/leave`,{participantId:current.participantId,waitSecret:current.waitSecret});}catch{/* The host removes a guest that does not answer. */}
 },
 setSendMotion(value:boolean){room={...room,sendMotion:value,remember:(value||room.shareAvatar)&&room.remember};remember();syncPose();},
 /** The guest gives the model of its character to the host, or takes it back. */
 setShareAvatar(value:boolean){room={...room,shareAvatar:value,remember:(value||room.sendMotion)&&room.remember};remember();shareAgain();},
 setRemember(value:boolean){room={...room,remember:value};remember();},
 /** The host shares the motion of its character with each guest of the room, or stops that. */
 setShareMotion(value:boolean){room={...room,shareMotion:value};syncPose();},
 setRate(value:30|60){room=setRate(room,value);syncPose();},
 /** Moves the delay value. The caller writes the scene on release (R26). */
 setDelay(value:number){room=setDelay(room,value);setRoomOffset(room.offsetMs);return room.offsetMs;},
};
