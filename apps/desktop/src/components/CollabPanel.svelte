<script lang="ts">
 import {invoke} from '@tauri-apps/api/core';
 import {Button,Input,Select} from '@oshi-connect/ui';
 import {collab} from '../editor/collab.svelte';
 import {poseRate,type PoseStats,type RoomGuest} from '../editor/guest-room';
 import {avatarLicense,licenseLines,type AvatarFacts} from '../editor/guest-avatar';
 let {relayUrl,characters=[],disabled=false,onadmit,ondelay}:{relayUrl?:string|null;characters?:{id:string;name:string;assetId:string|null}[];disabled?:boolean;onadmit?:(guest:RoomGuest)=>void;ondelay?:(ms:number)=>void}=$props();
 const room=$derived(collab.room),guest=$derived(collab.guest),seat=$derived(collab.seat);
 let copied=$state(false);
 async function copy(){try{await navigator.clipboard.writeText(room.link??'');copied=true;}catch{copied=false;}}
 async function accept(id:string){const admitted=await collab.accept(id);if(admitted)onadmit?.(admitted);}
 // The stored choice can name a character that is gone. Then the first character sends, as in the session.
 const character=$derived(characters.find(item=>item.id===collab.characterId)?.id??characters[0]?.id??'');
 // The consent shows what the guest gives: the model of the shared character, and the license facts of its file (R44).
 const sharedAsset=$derived(characters.find(item=>item.id===character)?.assetId??null);
 let facts=$state.raw<AvatarFacts|null>(null);
 $effect(()=>{
  const assetId=sharedAsset;
  facts=null;
  if(!room.shareAvatar||!assetId)return;
  let stale=false;
  invoke<AvatarFacts>('guest_avatar',{action:'describe',payload:{assetId}}).then(value=>{if(!stale)facts=value;},()=>{/* Without the facts, the panel shows only the sentence about the copy. */});
  return()=>{stale=true;};
 });
 const license=$derived(facts?[facts.name,...licenseLines(avatarLicense(facts.version,facts.meta))]:[]);
 // The Debug part reads the counts of the pose channel each second, only while it is open.
 let debugOpen=$state(false),stats=$state.raw<PoseStats|null>(null),rates=$state({tx:0,rx:0});
 $effect(()=>{
  if(!debugOpen)return;
  let last:{stats:PoseStats;at:number}|null=null,stopped=false;
  const read=async()=>{
   try{
    const next=await invoke<PoseStats>('pose',{action:'stats',payload:{}}),at=performance.now();
    if(stopped)return;
    if(last)rates={tx:poseRate(last.stats.txFrames,next.txFrames,at-last.at),rx:poseRate(last.stats.rxFrames,next.rxFrames,at-last.at)};
    last={stats:next,at};stats=next;
   }catch{/* The next read tries again. */}
  };
  void read();
  const timer=setInterval(()=>{void read();},1000);
  return()=>{stopped=true;clearInterval(timer);};
 });
 const kib=(bytes:number)=>`${(bytes/1024).toFixed(1)} KiB`;
</script>
{#snippet shared(what:string)}
 {#if characters.length>1}<Select label="Character" value={character} options={characters.map(item=>({value:item.id,label:item.name}))} onchange={event=>{collab.characterId=event.currentTarget.value;}}/>
 {:else if !characters.length}<p class="status">Add a character to {what}.</p>{/if}
{/snippet}
{#snippet rate()}
 <Select label="Rate" value={String(room.rate)} options={[{value:'60',label:'60 Hz'},{value:'30',label:'30 Hz'}]} onchange={event=>collab.setRate(event.currentTarget.value==='30'?30:60)}/>
{/snippet}
<section class="collab-panel">
 <div class="panel-heading"><h2>Collab · Beta</h2></div>
 {#if guest.phase==='idle'}
  <h3>Host</h3>
  <fieldset {disabled}>
   {#if !collab.hosting}
    <div><Button type="button" variant={collab.link.trim()?'secondary':'primary'} disabled={collab.starting} onclick={()=>{void collab.start(relayUrl);}}>Start hosting</Button></div>
   {:else}
    <div class="invite"><span class="link" title={room.link}>{room.link}</span><Button type="button" variant={room.knocks.length?'secondary':'primary'} onclick={copy}>{copied?'Copied':'Copy link'}</Button></div>
    {#if room.code}<p class="status">Room code <span class="words code">{room.code}</span></p>{/if}
    {#if room.knocks.length||room.guests.length}
     <ul aria-label="Guests">
      {#each room.knocks as knock (knock.id)}<li><span class="who">{knock.name} wants to join</span>{#if knock.words}<span class="words">{knock.words.join(' ')}</span>{/if}<Button type="button" variant="primary" onclick={()=>{void accept(knock.id);}}>Accept</Button><Button type="button" variant="ghost" onclick={()=>{void collab.remove(knock.id);}}>Decline</Button></li>{/each}
      {#each room.guests as member (member.id)}<li><span class="who">{member.name}{#if collab.avatarLoading.includes(member.id)}<span class="status" role="status">&nbsp;· Loading avatar…</span>{/if}</span><Button type="button" variant="ghost" onclick={()=>{void collab.remove(member.id);}}>Remove</Button></li>{/each}
     </ul>
     {#if room.knocks.some(knock=>knock.words)}<p class="status">Accept a guest only when the guest tells you the same words.</p>{/if}
    {/if}
    {#if room.guests.length}<label class="option">Delay<input type="range" min="0" max="2000" step="100" value={room.offsetMs} oninput={event=>{collab.setDelay(Number(event.currentTarget.value));}} onchange={()=>ondelay?.(room.offsetMs)}/><span>{room.offsetMs} ms</span></label>{/if}
    <label class="option"><input type="checkbox" checked={room.shareMotion} onchange={event=>collab.setShareMotion(event.currentTarget.checked)}/>Share my motion with guests</label>
    {#if room.shareMotion}{@render shared('send its motion')}{@render rate()}{/if}
    <div><Button type="button" variant="secondary" onclick={()=>{void collab.stop();}}>Stop hosting</Button></div>
   {/if}
   {#if collab.hostError}<p class="status" role="alert">{collab.hostError}</p>{/if}
  </fieldset>
 {/if}
 {#if !collab.hosting}
  <h3>Join</h3>
  <form onsubmit={event=>{event.preventDefault();void collab.join(relayUrl);}}><fieldset {disabled}>
   {#if guest.phase==='idle'}
    <Input label="Room code or invite link" bind:value={collab.link}/>
    <Input label="Name" bind:value={collab.name}/>
   {:else if guest.phase==='waiting'}<p class="status" role="status">Waiting for the host{#if guest.words}. Tell the host these words: <span class="words">{guest.words.join(' ')}</span>{/if}</p>
   {:else}<p class="status" role="status"><span class="status-positive">Connected</span></p>{/if}
   <label class="option"><input type="checkbox" checked={room.shareAvatar} onchange={event=>collab.setShareAvatar(event.currentTarget.checked)}/>Share my avatar</label>
   {#if room.shareAvatar&&sharedAsset}
    {#if license.length}<p class="status">{license.join(' · ')}</p>{/if}
    {#if facts?.tooLarge}<p class="status" role="alert">This avatar is larger than 256 MB. The host does not get it.</p>
    {:else}<p class="status">The host gets the model. Anyone who can show a model can copy it.</p>{/if}
   {/if}
   {#if collab.avatar.phase==='sending'}<p class="status" role="status">Sending your avatar…</p>
   {:else if collab.avatar.phase==='failed'}<p class="status" role="alert">{collab.avatar.error}</p>{/if}
   <label class="option"><input type="checkbox" checked={room.sendMotion} onchange={event=>collab.setSendMotion(event.currentTarget.checked)}/>Send my motion</label>
   {#if room.shareAvatar||room.sendMotion}
    <label class="option"><input type="checkbox" checked={room.remember} onchange={event=>collab.setRemember(event.currentTarget.checked)}/>Remember</label>
    {@render shared(room.sendMotion?'send its motion':'share it')}
    {#if room.sendMotion}{@render rate()}{/if}
   {/if}
   {#if guest.phase==='idle'}<div><Button type="submit" variant={collab.link.trim()?'primary':'secondary'}>Join</Button></div>
   {:else}<div><Button type="button" variant="secondary" onclick={()=>{void collab.leave();}}>{guest.phase==='waiting'?'Cancel':'Leave'}</Button></div>{/if}
   {#if guest.error}<p class="status" role="alert">{guest.error}</p>{/if}
  </fieldset></form>
 {/if}
 <details class="debug" ontoggle={event=>{debugOpen=event.currentTarget.open;}}>
  <summary>Debug</summary>
  <dl>
   <dt>Role</dt><dd>{seat.role??'none'}</dd>
   <dt>Relay</dt><dd>{seat.relayUrl||'—'}</dd>
   <dt>Room ID</dt><dd>{seat.roomId||'—'}</dd>
   <dt>My ID</dt><dd>{seat.participantId||'—'}</dd>
   {#if seat.role==='guest'}<dt>Host ID</dt><dd>{seat.hostId||'—'}</dd>{/if}
   <dt>Pose channel</dt><dd>{stats?.channel?'open':'closed'}{stats&&!stats.roomKey?', no room key':''}</dd>
   <dt>Sending as</dt><dd>{collab.sending?seat.participantId:'not sending'}</dd>
   <dt>Sent</dt><dd>{stats?.txFrames??0} poses · {rates.tx.toFixed(1)} Hz · {kib(stats?.txBytes??0)} · {stats?.txDropped??0} dropped</dd>
   <dt>Received</dt><dd>{stats?.rxFrames??0} poses · {rates.rx.toFixed(1)} Hz · {kib(stats?.rxBytes??0)} · {stats?.rxRejected??0} rejected</dd>
  </dl>
 </details>
</section>
<style>.collab-panel{padding:24px;flex:1;width:100%;max-width:560px;min-width:0;overflow:auto;box-sizing:border-box}.collab-panel .panel-heading{margin-bottom:24px}.collab-panel h3{font-size:11px;color:var(--ds-color-text-muted);margin-bottom:12px}fieldset{display:grid;gap:10px;border:0;padding:0;margin:0 0 28px;min-width:0;max-width:100%}.invite{display:flex;gap:8px;align-items:center;min-width:0}.link{flex:1;min-width:0;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;user-select:text}.status{margin:0;font-size:12px;color:var(--ds-color-text-muted);overflow-wrap:anywhere}.status-positive{background:var(--ds-color-lime);color:var(--ds-color-on-lime);padding:0 4px}.words{font-weight:600;color:var(--ds-color-text)}.code{font-size:14px;letter-spacing:.12em;user-select:text;margin-left:6px}.option{display:flex;gap:8px;align-items:center;font-size:12px;min-width:0}ul{margin:0;padding:0;list-style:none;display:grid;gap:8px;min-width:0}li{display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:12px;min-width:0}.who{flex:1;min-width:0}.debug{font-size:12px;color:var(--ds-color-text-muted)}.debug summary{cursor:pointer;font-size:11px;font-weight:600}.debug dl{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:6px 16px;margin:12px 0 0}.debug dt{white-space:nowrap}.debug dd{margin:0;color:var(--ds-color-text);font-variant-numeric:tabular-nums;overflow-wrap:anywhere;user-select:text}</style>
