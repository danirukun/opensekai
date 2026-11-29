<script lang="ts">
 import {untrack} from 'svelte';
 import {invoke} from '@tauri-apps/api/core';
 import {Button,Input,Select} from '@oshi-connect/ui';
 import type {AppApi,YouTubeStatus} from '@opensekai/contracts';
 import {youtubeStatusText} from '../editor/youtube';
 import {parseTheme} from '../editor/theme';
 import {theme} from '../editor/theme.svelte';
 import HelpButton from './HelpButton.svelte';
 import {joinLink} from '@opensekai/contracts';
 import {safetyWords} from '@opensekai/contracts';
 import {approveKnock,consentReady,createRoomBody,emptyGuestRoom,hostRoom,knockBody,knocksFromRelay,pastedJoin,relayRoot,setDelay,setRate,type GuestRoom} from '../editor/guest-room';
 import {setPoseRate,setPoseSending,setRoomOffset} from '../editor/pose-link';
 let {api,youtube,relayUrl,joinTarget=null,license=null,disabled=false,onchange,onDelay}:{api:AppApi|null;youtube?:YouTubeStatus;relayUrl?:string;joinTarget?:{roomId:string;secret:string}|null;license?:string|null;disabled?:boolean;onchange?:(status:YouTubeStatus)=>void;onDelay?:(ms:number)=>void}=$props();
 const stored=$derived(youtube?.link??'');
 const themeOptions=[{value:'system',label:'System'},{value:'light',label:'Light'},{value:'dark',label:'Dark'},{value:'dark-navy',label:'Dark Navy'}];
 let draft=$state(''),focused=$state(false),rejected=$state<string|null>(null),busy=$state(false);
 let relayDraft=$state(''),relayFocus=$state(false);
 let room=$state<GuestRoom>(emptyGuestRoom());
 let hostKey=$state<Uint8Array|null>(null),guestName=$state('guest'),joinDraft=$state(''),roomError=$state<string|null>(null),relayError=$state<string|null>(null);
 let guestId=$state(''),guestWords=$state<readonly [string,string,string]|null>(null),guestReady=$state(false);
 $effect(()=>{const url=relayUrl??'';untrack(()=>{if(!relayFocus)relayDraft=url;});});
 $effect(()=>{const join=joinTarget;if(!join)return;untrack(()=>{try{joinDraft=joinLink(join.roomId,join.secret.toLowerCase());}catch{joinDraft='';}});});
 async function commitRelay(){
  if(!api||relayDraft.trim()===(relayUrl??''))return;
  const reply=await api.integrationsSet({youtube:{link:stored},relay:{url:relayDraft.trim()||null}});
  if(reply.ok){room={...room,relayUrl:relayDraft.trim()};relayError=null;}else relayError=reply.error.message;
 }
 function syncPose(){
  setPoseRate(room.rate);
  setRoomOffset(room.offsetMs);
  setPoseSending({sending:guestReady&&consentReady(room,'motion'),participantId:guestId,hz:room.rate});
 }
 function changeDelay(value:number){room=setDelay(room,value);setRoomOffset(room.offsetMs);onDelay?.(room.offsetMs);}
 function changeRate(value:30|60){room=setRate(room,value);setPoseRate(value);syncPose();}
 function keyBytes(text:string){const raw=atob(text);return Uint8Array.from(raw,char=>char.charCodeAt(0));}
 async function postRoom(url:string,body:unknown){
  return invoke<{status:number;body:Record<string,unknown>}>('relay_call',{url,body});
 }
 async function openRoom(){
  roomError=null;
  const prepared=await invoke<{publicKey:string}>('pose',{action:'prepare',payload:{role:'host'}});
  hostKey=keyBytes(prepared.publicKey);
  const codeBytes=crypto.getRandomValues(new Uint8Array(4));
  const response=await postRoom(relayRoot(relayDraft.trim()),createRoomBody('host',codeBytes,prepared.publicKey));
  if(response.status!==200){roomError='Room';return;}
  const created=response.body as {roomId:string;hostSecret:string;participantSecret:string;linkSecret:string;roomCode:string|null};
  room=hostRoom({...room,relayUrl:relayDraft.trim()},created,codeBytes);
  await invoke('pose',{action:'connect',payload:{relayUrl:room.relayUrl,roomId:created.roomId,participantSecret:created.participantSecret}});
 }
 async function refreshKnocks(){
  if(!room.roomId||!room.hostSecret||!hostKey)return;
  const response=await postRoom(`${relayRoot(room.relayUrl)}/${room.roomId}/knocks`,{hostSecret:room.hostSecret});
  if(response.status!==200){roomError='Knocks';return;}
  const body=response.body as {knocks:{participantId:string;name:string;knockedAt:number;publicKey:string|null}[]};
  for(const knock of body.knocks){
   if(!knock.publicKey)continue;
   const wrapped=await invoke<{wrappedKey:string}>('pose',{action:'wrap',payload:{publicKey:knock.publicKey}});
   await postRoom(`${relayRoot(room.relayUrl)}/${room.roomId}/wrap`,{hostSecret:room.hostSecret,participantId:knock.participantId,wrappedKey:wrapped.wrappedKey});
  }
  room={...room,knocks:knocksFromRelay(body.knocks,hostKey,Date.now())};
 }
 async function approve(id:string){
  if(!room.roomId||!room.hostSecret)return;
  const response=await postRoom(`${relayRoot(room.relayUrl)}/${room.roomId}/approve`,{hostSecret:room.hostSecret,participantId:id});
  if(response.status!==200){roomError='Approve';return;}
  room=approveKnock(room,id);
 }
 async function pollWait(roomId:string,participantId:string,waitSecret:string){
  const response=await postRoom(`${relayRoot(relayDraft.trim())}/${roomId}/wait`,{participantId,waitSecret});
  const body=response.body as {status?:string;participantSecret?:string;wrappedKey?:string|null};
  if(response.status===410){roomError='Expired';return;}
  if(body.status==='approved'&&body.participantSecret){
   if(body.wrappedKey)await invoke('pose',{action:'unwrap',payload:{wrappedKey:body.wrappedKey}});
   await invoke('pose',{action:'connect',payload:{relayUrl:relayDraft.trim(),roomId,participantSecret:body.participantSecret}});
   guestReady=true;
   guestId=participantId;
   syncPose();
   roomError=null;
   return;
  }
  setTimeout(()=>{void pollWait(roomId,participantId,waitSecret);},1000);
 }
 async function knock(){
  const join=pastedJoin(joinDraft);if(!join){roomError='Link';return;}
  const prepared=await invoke<{publicKey:string}>('pose',{action:'prepare',payload:{role:'guest'}});
  const response=await postRoom(`${relayRoot(relayDraft.trim())}/${join.roomId}/knock`,knockBody(guestName.trim()||'guest',prepared.publicKey));
  if(response.status!==200){roomError='Knock';return;}
  const body=response.body as {participantId?:string;waitSecret?:string;hostPublicKey?:string|null};
  if(!body.participantId||!body.waitSecret){roomError='Knock';return;}
  guestId=body.participantId;
  const host=body.hostPublicKey?keyBytes(body.hostPublicKey):null;
  guestWords=host?safetyWords(keyBytes(prepared.publicKey),host):null;
  roomError='Waiting';
  void pollWait(join.roomId,body.participantId,body.waitSecret);
 }
 // The field follows changes of the stored link (an MCP client can change it) while the operator is not typing. A rejected text stays.
 $effect(()=>{const link=stored;untrack(()=>{if(!focused&&!busy)draft=link;});});
 async function commit(){
  if(!api||busy||draft.trim()===stored)return;
  busy=true;rejected=null;
  try{
   const reply=await api.integrationsSet({youtube:{link:draft.trim()||null}});
   if(reply.ok)onchange?.(reply.data);else rejected=reply.error.message;
  }catch{rejected='Network';}finally{busy=false;}
 }
</script>
<section class="settings-panel">
 <div class="panel-heading"><h2>Settings</h2><HelpButton topic="settings"/></div>
 <h3>Appearance</h3>
 <div class="group"><Select label="Theme" value={theme.preference} options={themeOptions} onchange={event=>theme.set(parseTheme(event.currentTarget.value))}/></div>
 <h3>Relay</h3>
 <form onsubmit={event=>{event.preventDefault();void commitRelay();}} onfocusin={()=>{relayFocus=true;}} onfocusout={()=>{relayFocus=false;}}>
  <fieldset disabled={disabled||!api}>
   <Input label="Relay URL" bind:value={relayDraft} onchange={()=>{void commitRelay();}}/>
   {#if relayError}<p class="status" role="alert">{relayError}</p>{/if}
  </fieldset>
 </form>
 <h3>Guest room · Beta</h3>
 <fieldset class="room" disabled={disabled}>
  <div class="room-actions">
   <Button type="button" variant="secondary" onclick={()=>{void openRoom();}}>Open room</Button>
   <Button type="button" variant="secondary" onclick={()=>{void refreshKnocks();}}>Knocks</Button>
   <Button type="button" variant="secondary" onclick={()=>{void knock();}}>Knock</Button>
  </div>
  <Select label="Rate" value={String(room.rate)} options={[{value:'60',label:'60 Hz'},{value:'30',label:'30 Hz'}]} onchange={event=>changeRate(event.currentTarget.value==='30'?30:60)}/>
  {#if room.link}<p class="status">{room.link}</p>{/if}
  {#if room.code}<p class="status">{room.code}</p>{/if}
  {#if guestId}<p class="status">{guestId}</p>{/if}
  {#if guestWords}<p class="status">{guestWords.join(' ')}</p>{/if}
  {#if room.knocks.length}<ul>{#each room.knocks as knock (knock.id)}<li><span>{knock.name}</span><span>{knock.id}</span><span>{knock.words?.join(' ')??''}</span><Button type="button" variant="secondary" onclick={()=>{void approve(knock.id);}}>Approve</Button></li>{/each}</ul>{/if}
  <Input label="Join link" bind:value={joinDraft}/>
  <Input label="Name" bind:value={guestName}/>
  <label class="option"><input type="checkbox" bind:checked={room.shareAvatar} onchange={syncPose}/>Share avatar</label>
  <label class="option"><input type="checkbox" bind:checked={room.sendMotion} onchange={syncPose}/>Send motion</label>
  <label class="option"><input type="checkbox" bind:checked={room.rememberAvatar} onchange={syncPose}/>Remember avatar consent</label>
  <label class="option"><input type="checkbox" bind:checked={room.rememberMotion} onchange={syncPose}/>Remember motion consent</label>
  {#if license}<p class="status">{license}</p>{/if}
  <p class="status">Anyone who can render a model can extract it.</p>
  <label class="option">Delay<input type="range" min="0" max="2000" step="100" value={room.offsetMs} oninput={event=>changeDelay(Number(event.currentTarget.value))}/><span>{room.offsetMs}</span></label>
  {#if roomError}<p class="status">{roomError}</p>{/if}
 </fieldset>
 <h3>Integrations</h3>
 <form onsubmit={event=>{event.preventDefault();void commit();}} onfocusin={()=>{focused=true;}} onfocusout={()=>{focused=false;}}><fieldset disabled={disabled||!api}>
  <legend>YouTube</legend>
  <Input label="Stream link" bind:value={draft} onchange={()=>{void commit();}}/>
  <p class={{ status: true, 'status-positive': rejected===null&&youtube?.state==='live' }} role="status">{rejected===null?youtubeStatusText(youtube):`Error: ${rejected}`}</p>
 </fieldset></form>
</section>
<style>.settings-panel{padding:24px;flex:1;width:100%;max-width:560px;min-width:0;overflow:auto;box-sizing:border-box}.settings-panel .panel-heading{margin-bottom:24px}.settings-panel h3{font-size:11px;color:var(--ds-color-text-muted);margin-bottom:12px}.group{margin-bottom:28px}fieldset{display:grid;gap:10px;border:0;padding:0;margin:0;min-width:0;max-width:100%}legend{font-size:12px;color:var(--ds-color-text-muted);margin-bottom:10px;padding:0}.status{margin:0 0 12px;font-size:12px;color:var(--ds-color-text-muted);overflow-wrap:anywhere}.status.status-positive{background:var(--ds-color-lime);color:var(--ds-color-on-lime)}.option{display:flex;gap:8px;align-items:center;font-size:12px;margin-bottom:8px;min-width:0}.room-actions{display:flex;flex-wrap:wrap;gap:8px;min-width:0;max-width:100%}ul{margin:0 0 12px;padding:0;list-style:none;display:grid;gap:8px;min-width:0}li{display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:12px;min-width:0}</style>
