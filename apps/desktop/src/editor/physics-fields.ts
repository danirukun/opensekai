import {MESH_PHYSICS_BODIES,MESH_PHYSICS_SHAPES,PHYSICS_DEFAULTS,PHYSICS_RANGES,type AvatarPhysics,type MeshPhysics} from '@opensekai/contracts';
import type {SliderRange} from './slider';
// The value rules of the Physics sections of a prop and a character (physics slice 4 R2 to R4, slice 5 R20).
export type BodyChoice='off'|MeshPhysics['body'];
export type MeshNumberId='mass'|'bounce'|'friction';
export type MeshFieldId='shape'|MeshNumberId;
const option=(value:string)=>({value,label:value.charAt(0).toUpperCase()+value.slice(1)});
export const BODY_OPTIONS=['off',...MESH_PHYSICS_BODIES].map(option);
export const SHAPE_OPTIONS=MESH_PHYSICS_SHAPES.map(option);
// The limits are the contract limits. The mass slider stops at 100 kg; a typed mass can go to the limit.
const range=(key:keyof typeof PHYSICS_RANGES,shape:Pick<SliderRange,'curve'|'sliderMax'>):SliderRange=>({min:PHYSICS_RANGES[key][0],max:PHYSICS_RANGES[key][1],step:0.01,...shape});
export const PHYSICS_NUMBER_FIELDS:readonly (readonly [MeshNumberId,string,SliderRange])[]=[['mass','Mass (kg)',range('mass',{curve:'cubic',sliderMax:100})],['bounce','Bounce',range('bounce',{curve:'linear'})],['friction','Friction',range('friction',{curve:'linear'})]];
const MESH_DEFAULTS={shape:'box',mass:PHYSICS_DEFAULTS.mass,bounce:PHYSICS_DEFAULTS.bounce,friction:PHYSICS_DEFAULTS.friction} as const;
export const bodyOf=(physics?:MeshPhysics):BodyChoice=>physics?.body??'off';
// The Inspector values of a prop. A prop without a group shows Off; its other values are the defaults.
export const meshPhysicsValues=(physics?:MeshPhysics):Omit<MeshPhysics,'body'>&{body:BodyChoice}=>({body:'off',...MESH_DEFAULTS,...physics});
const isBody=(value:string):value is MeshPhysics['body']=>(MESH_PHYSICS_BODIES as readonly string[]).includes(value);
// The group after a Body change: `null` for Off, the defaults when the body leaves Off (V1), and `undefined` for a value that is not a body.
export const withBody=(physics:MeshPhysics|undefined,body:string):MeshPhysics|null|undefined=>body==='off'?null:isBody(body)?{...MESH_DEFAULTS,...physics,body}:undefined;
// Mass has no effect on a Fixed prop, so its field does not show (V2).
export const shownMeshFields=(physics?:MeshPhysics):MeshFieldId[]=>!physics?[]:physics.body==='dynamic'?['shape','mass','bounce','friction']:['shape','bounce','friction'];
// The full group with one value changed. The model checks the value.
export const withMeshValue=(physics:MeshPhysics,id:MeshFieldId,value:unknown):MeshPhysics=>({...physics,[id]:value});
export const DEFAULT_AVATAR_PHYSICS:AvatarPhysics=Object.freeze({collide:true,reaction:PHYSICS_DEFAULTS.reaction});
export const avatarPhysicsOf=(physics?:AvatarPhysics):AvatarPhysics=>physics??DEFAULT_AVATAR_PHYSICS;
// The group after a Collide change, with the stored reaction; `null` when it is the default group (D6).
const groupOrNull=(next:AvatarPhysics):AvatarPhysics|null=>next.collide===DEFAULT_AVATAR_PHYSICS.collide&&next.reaction===DEFAULT_AVATAR_PHYSICS.reaction?null:next;
export const withCollide=(physics:AvatarPhysics|undefined,collide:boolean):AvatarPhysics|null=>groupOrNull({...avatarPhysicsOf(physics),collide});
export const REACTION_RANGE=range('reaction',{curve:'linear'});
// The group after a Reaction change, with the stored Collide; `null` when it is the default group, and `undefined` (no patch) for a value out of the range.
export const withReaction=(physics:AvatarPhysics|undefined,reaction:number):AvatarPhysics|null|undefined=>
 Number.isFinite(reaction)&&reaction>=REACTION_RANGE.min&&reaction<=REACTION_RANGE.max?groupOrNull({...avatarPhysicsOf(physics),reaction}):undefined;
// The Reaction field shows when Collide is on.
export const shownAvatarFields=(physics?:AvatarPhysics):string[]=>avatarPhysicsOf(physics).collide?['collide','reaction']:['collide'];
