<script lang="ts">
 import {untrack} from 'svelte';
 import {Button,Input,Select,Textarea} from '@oshi-connect/ui';
 import {cameraOptions} from '../tracking/hidden-cameras';
 import {hiddenCameras} from '../tracking/hidden-cameras-store.svelte';
 import {FAILED_TRACKING_STATES,type Reply,type TrackingConfig,type TrackingStatus} from '@opensekai/contracts';
 import type {CameraDevice} from '../tracking/mediapipe';
 import {parseCameraList,trackingStateLabel,type FaceKitCommands} from '../editor/facekit';
 import {addressKey,parseTrackingConfig,reconcileDraft,matchingStatus,initialTrackingDraft,type Commit} from '../editor/live-fields';
 import ResetMark from './ResetMark.svelte';
 import {NO_MARKS,type ResetMarks} from '../editor/property-defaults';
 let {marks=NO_MARKS,entityId,config,generation,revision,disabled=false,oncommit,ontoggle,statuses=[],localAddresses=[],devices=[],faceKit=null,calibrated=false,unused=false,oncalibrate,onresetcalibration}:{faceKit?:FaceKitCommands|null;unused?:boolean;marks?:ResetMarks;calibrated?:boolean;oncalibrate?:(id:string,revision:number)=>Promise<Reply<unknown>|undefined>;onresetcalibration?:(id:string,revision:number)=>Promise<Reply<unknown>|undefined>;entityId:string;config:TrackingConfig;generation:number;revision:number;disabled?:boolean;oncommit?:Commit<TrackingConfig>;ontoggle?:(id:string,enabled:boolean,revision:number)=>Promise<unknown>;statuses?:TrackingStatus[];localAddresses?:string[];devices?:{deviceId:string;label:string}[]}=$props();
 const base=()=>initialTrackingDraft(config);
 let draft=$state(untrack(base)),invalid=$state(false);let key:string|null=null;
 const status=$derived(matchingStatus(statuses,entityId,generation));
 // A webcam tracker lists the browser cameras; a FaceKit tracker lists the host cameras (TRK-24 B33 R19).
 const facekit=$derived(config.kind==='facekit'),usesCamera=$derived('deviceId' in config);
 let hostCameras=$state<CameraDevice[]>([]),loads=0;
 async function loadCameras(list:FaceKitCommands['list']|undefined){const load=++loads;let next:CameraDevice[]=[];try{next=parseCameraList(await list?.());}catch{/* no list */}if(load===loads)hostCameras=next;}
 $effect(()=>{if(facekit){void entityId;void loadCameras(faceKit?.list);}});
 const cameras=$derived(facekit?hostCameras:devices);
 const options=$derived(cameraOptions(cameras,hiddenCameras.state.hidden,'deviceId' in config?config.deviceId:''));
 $effect(()=>{if(usesCamera)hiddenCameras.setDevices(cameras);});
 const failed=$derived(status!==undefined&&(FAILED_TRACKING_STATES as readonly string[]).includes(status.state));
 $effect(()=>{const next=reconcileDraft(key,{entityId,revision},untrack(()=>draft),base());if(next.key!==key){draft=next.values;invalid=false;}key=next.key;});
 // The VMC sender calibrates, so only phone, webcam, OpenSeeFace, and FaceKit sources show Calibrate (B6 R7, B20 R7).
 const calibrates=$derived(config.kind!=='vmc'&&config.kind!=='remote');
 let calibrationError=$state<{entityId:string;message:string}|null>(null);
 async function calibration(send?:(id:string,revision:number)=>Promise<Reply<unknown>|undefined>){calibrationError=null;const reply=await send?.(entityId,revision);if(reply&&!reply.ok)calibrationError={entityId,message:reply.error.message};}
 // A reset sends the scene config with one field at its default and discards the unsaved text of the form (B17 R7).
 function reset(id:string){
  // A FaceKit config has no reset field.
  if(config.kind==='facekit')return;
  const value=marks.defaults[id];
  const next=config.kind==='remote'?{...config,offsetMs:Number(value)}:config.kind==='mediapipe'?{...config,[id]:value===true}:id==='address'?{...config,[addressKey(config)]:value}:{...config,[id]:value};
  void oncommit?.(entityId,next as TrackingConfig,revision);
 }
 function apply(){const parsed=parseTrackingConfig(draft.config,draft);invalid=!parsed;if(parsed)void oncommit?.(entityId,parsed,revision);}
</script>
<form onsubmit={event=>{event.preventDefault();apply();}}><fieldset disabled={disabled||!oncommit}>
 {#if unused}<p class="private">No character uses this source. Use Set up tracking on a character.</p>{/if}
 {#snippet mark(id:string,label:string)}{#if marks.changed.has(id)}<ResetMark {label} disabled={marks.disabled} onreset={()=>reset(id)}/>{/if}{/snippet}
 {#if draft.config.kind==='mediapipe'}<Select label="Camera" bind:value={draft.config.deviceId} {options}/>{#each [['face','Face'],['upperBody','Upper body'],['hands','Hands'],['mirror','Mirror']] as const as [option,label] (option)}<div class="resettable"><label class="option"><input type="checkbox" checked={draft.config[option]} onchange={event=>{if(draft.config.kind==='mediapipe')draft.config[option]=event.currentTarget.checked;}}/>{label}</label>{@render mark(option,label)}</div>{/each}
 {:else if draft.config.kind==='facekit'}<Select label="Camera" bind:value={draft.config.deviceId} {options}/><p class="private">Uses a private macOS API. It can stop after a macOS update.</p>
 {:else if draft.config.kind==='remote'}<Input label="Participant" bind:value={draft.config.participantId}/><label class="option">Delay<input type="range" min="0" max="2000" step="100" bind:value={draft.offsetMs}/><span>{draft.offsetMs}</span></label>
 {:else}{@const addressLabel=draft.config.kind==='ifacialmocap'?'Phone address':'Sender address'}<div class="resettable"><Input label="Bind address" bind:value={draft.bindAddress}/>{@render mark('bindAddress','Bind address')}</div><div class="resettable"><Input label="Port" bind:value={draft.port}/>{@render mark('port','Port')}</div><div class="resettable"><Input label={addressLabel} bind:value={draft.address}/>{@render mark('address',addressLabel)}</div>{/if}<Button type="submit" variant="ghost">Apply</Button></fieldset></form>
 {#if usesCamera}<div class="hidden-cameras"><Textarea label="Hidden cameras" rows={5} value={hiddenCameras.state.text} oninput={event=>hiddenCameras.setText(event.currentTarget.value)} state={hiddenCameras.state.alert?'error':'default'}/>{#if hiddenCameras.state.alert}<p role="alert">{hiddenCameras.state.alert}</p>{/if}<Button type="button" variant="ghost" onclick={hiddenCameras.restoreDefaults}>Restore defaults</Button></div>{/if}
 {#if config.kind==='ifacialmocap'&&localAddresses.length}<dl class="addresses"><dt>Computer address</dt><dd>{#each localAddresses as address (address)}<span>{address}</span>{/each}</dd></dl>{/if}
 <div class="runtime-block"><div class="runtime"><Button disabled={disabled||!ontoggle} onclick={()=>{void ontoggle?.(entityId,!config.enabled,revision);}}>{config.enabled?'Stop':'Start'}</Button>{#if status}<span class={{ 'status-positive': status.state==='receiving' }}>{trackingStateLabel(status.state)}</span>{:else if !config.enabled}<span>stopped</span>{/if}{#if calibrates}<Button variant="secondary" disabled={disabled||!oncalibrate||status?.state!=='receiving'} onclick={()=>calibration(oncalibrate)}>Calibrate</Button>{#if calibrated}<Button variant="ghost" disabled={disabled||!onresetcalibration} onclick={()=>calibration(onresetcalibration)}>Reset</Button>{/if}{/if}</div>{#if status?.state==='permissionNeeded'&&faceKit}<Button type="button" variant="secondary" {disabled} onclick={()=>{void faceKit?.openSettings().catch(()=>{});}}>Open Settings</Button>{/if}</div>
 {#if invalid}<p role="alert">Use a valid address and port. Enable a tracking channel to start.</p>{/if}{#if failed&&status?.error}<p role="alert">{status.error}</p>{/if}{#if calibrationError?.entityId===entityId}<p role="alert">{calibrationError.message}</p>{/if}
<style>form{padding:0 0 16px}.hidden-cameras{display:grid;gap:8px;justify-items:start;padding:0 0 16px}.hidden-cameras :global(textarea),.hidden-cameras>:global(*:first-child){width:100%}.hidden-cameras p[role=alert]{margin:0}fieldset{display:grid;gap:10px;border:0;padding:0;margin:0;min-width:0}.private{margin:0;font-size:12px;color:var(--ds-color-text-muted)}.option{display:flex;gap:8px;align-items:center;font-size:12px}.runtime-block{display:grid;gap:10px;justify-items:start;padding-bottom:20px}.runtime{display:flex;flex-wrap:wrap;gap:12px;align-items:center;font-size:12px}.runtime span{white-space:nowrap}p[role=alert]{margin:0 0 16px;font-size:12px}.addresses{display:grid;grid-template-columns:max-content 1fr;gap:6px 16px;margin:0 0 16px;font-size:12px}.addresses dt{color:var(--ds-color-text-muted)}.addresses dd{display:grid;gap:4px;margin:0;font-variant-numeric:tabular-nums;color:var(--ds-color-text);user-select:text}</style>
