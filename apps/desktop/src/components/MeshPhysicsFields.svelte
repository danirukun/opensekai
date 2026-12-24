<script lang="ts">
 import {Select} from '@oshi-connect/ui';
 import type {MeshPhysics,Reply} from '@opensekai/contracts';
 import {BODY_OPTIONS,PHYSICS_NUMBER_FIELDS,SHAPE_OPTIONS,bodyOf,meshPhysicsValues,shownMeshFields,withBody,withMeshValue,type MeshFieldId,type MeshNumberId} from '../editor/physics-fields';
 import SliderField from './SliderField.svelte';
 import ResetMark from './ResetMark.svelte';
 import {NO_MARKS,type ResetMarks} from '../editor/property-defaults';
 // The Physics section of a prop (physics slice 4 R2, R3). Each change sends the full group, or null for Off.
 let {entityId,physics,revision,disabled=false,marks=NO_MARKS,oncommit}:{entityId:string;physics?:MeshPhysics;marks?:ResetMarks;revision:number;disabled?:boolean;oncommit?:(id:string,physics:MeshPhysics|null,revision:number)=>Promise<Reply<unknown>|undefined>}=$props();
 const off=$derived(disabled||!oncommit);
 const shown=$derived(shownMeshFields(physics));
 const commit=(next:MeshPhysics|null)=>oncommit?.(entityId,next,revision);
 const set=(id:MeshFieldId,value:unknown)=>physics?commit(withMeshValue(physics,id,value)):undefined;
 // A slider sends its value on release. No patch goes out during the drag, because the operation is not live (D7).
 const slid:Partial<Record<MeshNumberId,number>>={};
 const release=(id:MeshNumberId)=>{const value=slid[id];delete slid[id];if(value!==undefined)void set(id,value);};
 // A refused change puts the select back to the scene value.
 async function setBody(select:HTMLSelectElement){
  const next=withBody(physics,select.value),reply=next===undefined?undefined:await commit(next);
  if(!reply?.ok)select.value=bodyOf(physics);
 }
 async function setShape(select:HTMLSelectElement){
  const reply=await set('shape',select.value);
  if(!reply?.ok)select.value=meshPhysicsValues(physics).shape;
 }
</script>
{#snippet mark(id:MeshFieldId,label:string)}{#if marks.changed.has(id)}<ResetMark {label} disabled={marks.disabled} onreset={()=>{void set(id,marks.defaults[id]);}}/>{/if}{/snippet}
<fieldset class="mesh-physics" disabled={off}>
 <div class="resettable"><Select label="Body" value={bodyOf(physics)} options={BODY_OPTIONS} disabled={off} onchange={event=>setBody(event.currentTarget)}/>{#if marks.changed.has('body')}<ResetMark label="Body" disabled={marks.disabled} onreset={()=>{void commit(null);}}/>{/if}</div>
 {#if physics}
  <div class="resettable"><Select label="Shape" value={physics.shape} options={SHAPE_OPTIONS} disabled={off} onchange={event=>setShape(event.currentTarget)}/>{@render mark('shape','Shape')}</div>
  {#each PHYSICS_NUMBER_FIELDS as [id,label,range] (id)}{#if shown.includes(id)}
   <div class="resettable"><SliderField {label} value={physics[id]} {range} disabled={off} onlive={value=>{slid[id]=value;}} onend={()=>release(id)} oncommit={value=>{void set(id,value);}}/>{@render mark(id,label)}</div>
  {/if}{/each}
 {/if}
</fieldset>
<!-- A section clips a mark at the left of its fields, so the mark is at the right of the label row, as in Materials. -->
<style>.mesh-physics{border:0;padding:0;margin:0;min-width:0;display:grid;gap:10px}.mesh-physics>.resettable>:global(.reset-mark){left:auto;right:0}</style>
