<script lang="ts">
 import {Button} from '@oshi-connect/ui';
 import type {AssetLoadStatus} from '@opensekai/renderer';
 import {stageLabel} from '../editor/load-status';
 let {entries,names,ondismiss}:{entries:AssetLoadStatus[];names:Record<string,string>;ondismiss:(entityId:string)=>void}=$props();
</script>
{#if entries.length}
 <div class="load-overlay" role="status" aria-live="polite">
  <div class="load-card">
   {#each entries as entry (entry.entityId)}
    <div class="load-row">
     <div class="load-title">{names[entry.entityId]?`Loading ${names[entry.entityId]}`:'Loading'}</div>
     <div class={['load-stage', { failed: entry.stage==='failed' }]}>{stageLabel(entry)}</div>
     {#if entry.stage==='failed'}<Button variant="ghost" onclick={()=>ondismiss(entry.entityId)}>Dismiss</Button>
     {:else if entry.progress===null}<progress max="1" aria-label={stageLabel(entry)}></progress>
     {:else}<progress max="1" value={entry.progress} aria-label={stageLabel(entry)}></progress>{/if}
    </div>
   {/each}
  </div>
 </div>
{/if}
<style>
 .load-overlay{position:absolute;right:12px;bottom:12px;width:min(260px,calc(100% - 24px));pointer-events:none;z-index:3}
 .load-card{pointer-events:auto;display:grid;gap:8px;padding:10px 12px;background:var(--ds-color-toolbar);border:1px solid var(--ds-color-border);border-radius:6px;box-shadow:0 4px 16px color-mix(in srgb, var(--ds-color-shadow-strong) 50%, transparent)}
 .load-row{display:grid;gap:4px}.load-title{font-size:12px;font-weight:600;color:var(--ds-color-text)}.load-stage{font-size:11px;color:var(--ds-color-text-muted)}.load-stage.failed{color:var(--ds-color-error)}
 progress{width:100%;height:4px;accent-color:var(--ds-color-accent)}
</style>
