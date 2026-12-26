<script lang="ts">
 import {untrack} from 'svelte';
 import type {TrackingConfig,TrackingStatus} from '@opensekai/contracts';
 import {nextPacketRate,type PacketRate} from '../editor/tracking-diagnostics';
 import {trackingStateLabel} from '../editor/facekit';
 import {debugRows} from '../tracking/mediapipe-debug';
 import {mediaPipeDebug} from '../tracking/mediapipe-debug-store.svelte';
 import MediaPipeSkeleton from './MediaPipeSkeleton.svelte';
 let {sourceId,config,generation,status}:{sourceId:string;config:TrackingConfig;generation:number;status?:TrackingStatus}=$props();
 const kind=$derived(config.kind);
 let rate=$state<PacketRate|null>(null);
 $effect(()=>{const next=status;rate=next?nextPacketRate(untrack(()=>rate),next,performance.now()):null;});
 // The open section asks the tracker for debug data of this source (MediaPipe hands R6).
 $effect(()=>{if(kind==='mediapipe')return mediaPipeDebug.watch(sourceId);});
 const debug=$derived(kind==='mediapipe'?mediaPipeDebug.frame(sourceId):null);
 const unknown='—';
 const rows=$derived.by(()=>{
  const base=[
   ['State',status?trackingStateLabel(status.state):'stopped'],
   ['Generation',String(generation)],
   ['Packets',status?String(status.packets):unknown],
   ['Invalid packets',status?String(status.invalidPackets):unknown],
   ...(status?.unmatchedPackets?[['Unmatched packets',String(status.unmatchedPackets)]]:[]),
   ['Packet rate',rate?.perSecond!=null?`${rate.perSecond.toFixed(1)}/s`:unknown],
   ...(kind==='mediapipe'||kind==='facekit'?[['Inference',status?.inferenceMs!==undefined?`${status.inferenceMs.toFixed(1)} ms`:unknown]]:[]),
  ];
  if(config.kind!=='mediapipe')return base;
  const extra=debugRows(debug,config);
  return [...base,['Pose',extra.pose],['Arms',extra.arms],['Hands',extra.hands],['Hand bones',extra.handBones]];
 });
</script>
<div class="diagnostics">
 <dl>{#each rows as [term,value]}<dt>{term}</dt><dd>{value}</dd>{/each}</dl>
 {#if config.kind==='mediapipe'&&config.enabled}<MediaPipeSkeleton {debug}/>{/if}
</div>
<style>
 .diagnostics{display:grid;gap:12px;min-width:0}
 dl{display:grid;grid-template-columns:max-content 1fr;gap:6px 16px;margin:0;font-size:12px}
 dt{color:var(--ds-color-text-muted)}
 dd{margin:0;font-variant-numeric:tabular-nums;color:var(--ds-color-text)}
</style>
