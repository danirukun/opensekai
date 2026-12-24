<script lang="ts">
 import type {AvatarPhysics,Reply} from '@opensekai/contracts';
 import {settleCheckbox} from '../editor/live-fields';
 import {REACTION_RANGE,avatarPhysicsOf,shownAvatarFields,withCollide,withReaction} from '../editor/physics-fields';
 import SliderField from './SliderField.svelte';
 import ResetMark from './ResetMark.svelte';
 import {NO_MARKS,type ResetMarks} from '../editor/property-defaults';
 // The Physics section of a character (physics slice 4 R4, slice 5 R20). Each change sends the full group, or null for the default group.
 let {entityId,physics,revision,disabled=false,marks=NO_MARKS,oncommit}:{entityId:string;physics?:AvatarPhysics;marks?:ResetMarks;revision:number;disabled?:boolean;oncommit?:(id:string,physics:AvatarPhysics|null,revision:number)=>Promise<Reply<unknown>|undefined>}=$props();
 const off=$derived(disabled||!oncommit);
 const collide=$derived(avatarPhysicsOf(physics).collide);
 const reaction=$derived(avatarPhysicsOf(physics).reaction);
 const commit=(value:boolean)=>oncommit?.(entityId,withCollide(physics,value),revision);
 const setReaction=(value:number)=>{const next=withReaction(physics,value);return next===undefined?undefined:oncommit?.(entityId,next,revision);};
 // The slider sends its value on release. No patch goes out during the drag, because the operation is not live (slice 4 D7).
 let slid:number|undefined;
 const release=()=>{const value=slid;slid=undefined;if(value!==undefined)void setReaction(value);};
</script>
<div class="avatar-physics">
 <div class="resettable"><label class="visibility-control"><input type="checkbox" checked={collide} disabled={off} onchange={async event=>{const box=event.currentTarget;settleCheckbox(box,await commit(box.checked),collide);}}/>Collide</label>{#if marks.changed.has('collide')}<ResetMark label="Collide" disabled={marks.disabled} onreset={()=>{void commit(marks.defaults.collide===true);}}/>{/if}</div>
 {#if shownAvatarFields(physics).includes('reaction')}
  <div class="resettable"><SliderField label="Reaction" value={reaction} range={REACTION_RANGE} disabled={off} onlive={value=>{slid=value;}} onend={release} oncommit={value=>{void setReaction(value);}}/>{#if marks.changed.has('reaction')}<ResetMark label="Reaction" disabled={marks.disabled} onreset={()=>{void setReaction(Number(marks.defaults.reaction));}}/>{/if}</div>
 {/if}
</div>
<style>.avatar-physics{display:grid;gap:10px;min-width:0}.avatar-physics>.resettable>:global(.reset-mark){left:auto;right:0}</style>
