<script lang="ts">
 import type {AvatarPhysics,Reply} from '@opensekai/contracts';
 import {settleCheckbox} from '../editor/live-fields';
 import {avatarPhysicsOf,withCollide} from '../editor/physics-fields';
 import ResetMark from './ResetMark.svelte';
 import {NO_MARKS,type ResetMarks} from '../editor/property-defaults';
 // The Physics section of a character (physics slice 4 R4). The Reaction field comes with slice 5.
 let {entityId,physics,revision,disabled=false,marks=NO_MARKS,oncommit}:{entityId:string;physics?:AvatarPhysics;marks?:ResetMarks;revision:number;disabled?:boolean;oncommit?:(id:string,physics:AvatarPhysics|null,revision:number)=>Promise<Reply<unknown>|undefined>}=$props();
 const collide=$derived(avatarPhysicsOf(physics).collide);
 const commit=(value:boolean)=>oncommit?.(entityId,withCollide(physics,value),revision);
</script>
<div class="avatar-physics"><div class="resettable"><label class="visibility-control"><input type="checkbox" checked={collide} disabled={disabled||!oncommit} onchange={async event=>{const box=event.currentTarget;settleCheckbox(box,await commit(box.checked),collide);}}/>Collide</label>{#if marks.changed.has('collide')}<ResetMark label="Collide" disabled={marks.disabled} onreset={()=>{void commit(marks.defaults.collide===true);}}/>{/if}</div></div>
<style>.avatar-physics>.resettable>:global(.reset-mark){left:auto;right:0}</style>
