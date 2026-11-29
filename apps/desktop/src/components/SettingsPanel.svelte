<script lang="ts">
 import {untrack} from 'svelte';
 import {Input,Select} from '@oshi-connect/ui';
 import type {AppApi,YouTubeStatus} from '@opensekai/contracts';
 import {youtubeStatusText} from '../editor/youtube';
 import {DEFAULT_RELAY_URL} from '@opensekai/contracts';
 import {parseTheme} from '../editor/theme';
 import {theme} from '../editor/theme.svelte';
 import HelpButton from './HelpButton.svelte';
 let {api,youtube,relayUrl,disabled=false,onchange}:{api:AppApi|null;youtube?:YouTubeStatus;relayUrl?:string;disabled?:boolean;onchange?:(status:YouTubeStatus)=>void}=$props();
 const stored=$derived(youtube?.link??'');
 const themeOptions=[{value:'system',label:'System'},{value:'light',label:'Light'},{value:'dark',label:'Dark'},{value:'dark-navy',label:'Dark Navy'}];
 let draft=$state(''),focused=$state(false),rejected=$state<string|null>(null),busy=$state(false);
 let relayDraft=$state(''),relayFocus=$state(false);
 let relayError=$state<string|null>(null);
 $effect(()=>{const url=relayUrl??'';untrack(()=>{if(!relayFocus)relayDraft=url;});});
 async function commitRelay(){
  if(!api||relayDraft.trim()===(relayUrl??''))return;
  const reply=await api.integrationsSet({youtube:{link:stored},relay:{url:relayDraft.trim()||null}});
  relayError=reply.ok?null:reply.error.message;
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
   <Input label="Relay URL" placeholder={DEFAULT_RELAY_URL} bind:value={relayDraft} onchange={()=>{void commitRelay();}}/>
   {#if relayError}<p class="status" role="alert">{relayError}</p>{/if}
  </fieldset>
 </form>
 <h3>Integrations</h3>
 <form onsubmit={event=>{event.preventDefault();void commit();}} onfocusin={()=>{focused=true;}} onfocusout={()=>{focused=false;}}><fieldset disabled={disabled||!api}>
  <legend>YouTube</legend>
  <Input label="Stream link" bind:value={draft} onchange={()=>{void commit();}}/>
  <p class={{ status: true, 'status-positive': rejected===null&&youtube?.state==='live' }} role="status">{rejected===null?youtubeStatusText(youtube):`Error: ${rejected}`}</p>
 </fieldset></form>
</section>
<style>.settings-panel{padding:24px;flex:1;width:100%;max-width:560px;min-width:0;overflow:auto;box-sizing:border-box}.settings-panel .panel-heading{margin-bottom:24px}.settings-panel h3{font-size:11px;color:var(--ds-color-text-muted);margin-bottom:12px}.group{margin-bottom:28px}fieldset{display:grid;gap:10px;border:0;padding:0;margin:0;min-width:0;max-width:100%}legend{font-size:12px;color:var(--ds-color-text-muted);margin-bottom:10px;padding:0}.status{margin:0 0 12px;font-size:12px;color:var(--ds-color-text-muted);overflow-wrap:anywhere}.status.status-positive{background:var(--ds-color-lime);color:var(--ds-color-on-lime)}</style>
