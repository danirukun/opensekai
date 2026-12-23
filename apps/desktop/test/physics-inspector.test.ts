import {expect,it,vi} from 'vitest';
import {AvatarPhysicsSchema,LIMITS,MeshPhysicsSchema,PHYSICAL_PROPS_MESSAGE,PHYSICS_DEFAULTS,PHYSICS_RANGES,SceneEntitySchema,makeSmokeScene,type AppApi,type AvatarPhysics,type MeshPhysics,type SceneEntity,type SceneView} from '@opensekai/contracts';
import {createSession} from '@opensekai/session';
import {makeAuthoringEntity} from '../src/editor/authoring';
import {createEditorModel} from '../src/editor/model';
import {isCollapsed,sectionsFor,START_STATE} from '../src/editor/inspector-sections';
import {changedFields,defaultsFor,resetFieldIds,valuesFor} from '../src/editor/property-defaults';
import {BODY_OPTIONS,DEFAULT_AVATAR_PHYSICS,PHYSICS_NUMBER_FIELDS,REACTION_RANGE,SHAPE_OPTIONS,avatarPhysicsOf,bodyOf,shownAvatarFields,shownMeshFields,withBody,withCollide,withMeshValue,withReaction} from '../src/editor/physics-fields';
import {fromSlider,parseInRange,toSlider} from '../src/editor/slider';

type Mesh=Extract<SceneEntity,{kind:'mesh'}>;
type Avatar=Extract<SceneEntity,{kind:'avatar'}>;
const transform={position:[0,1,0] as [number,number,number],rotation:[0,0,0,1] as [number,number,number,number],scale:[1,1,1] as [number,number,number]};
const box=(id:string,physics?:MeshPhysics):Mesh=>({id,name:id,visible:true,transform,kind:'mesh',source:{kind:'box'},...(physics?{physics}:{})});
const group:MeshPhysics={body:'dynamic',shape:'sphere',mass:2,bounce:0.4,friction:0.6};
const defaults:MeshPhysics={body:'dynamic',shape:'box',mass:PHYSICS_DEFAULTS.mass,bounce:PHYSICS_DEFAULTS.bounce,friction:PHYSICS_DEFAULTS.friction};
const character=(physics?:AvatarPhysics):Avatar=>{const added=makeAuthoringEntity('character','performer',[]);if(added.kind!=='avatar')throw new Error('character');return {...added,...(physics?{physics}:{})};};
const labels=(entity:SceneEntity,options:Partial<Parameters<typeof sectionsFor>[1]>={})=>sectionsFor(entity,{expressions:false,...options}).map(section=>section.label);
const BASE=['visible','position','rotation','scale'];

it('lists Physics after Prop or Transform and before Materials for a prop, and after Tracking for a character (R1)',()=>{
 const prop=makeAuthoringEntity('prop','id',[]);
 expect(labels(prop)).toEqual(['Transform','Prop','Physics']);
 expect(labels(prop,{materials:true})).toEqual(['Transform','Prop','Physics','Materials']);
 expect(labels(box('box'))).toEqual(['Transform','Physics']);
 expect(labels(character())).toEqual(['Transform','Model','Lighting','Animation','Tracking','Physics']);
 expect(labels(character(),{debug:true})).toEqual(['Transform','Model','Lighting','Animation','Tracking','Physics','Debug']);
 expect(sectionsFor(box('box'),{expressions:false}).find(section=>section.label==='Physics')).toEqual({id:'physics',label:'Physics'});
 expect(isCollapsed(START_STATE,'mesh','physics')).toBe(false);
 expect(isCollapsed(START_STATE,'avatar','physics')).toBe(false);
});
it('gives the default group when Body leaves Off, keeps the values between Dynamic and Fixed, and gives null for Off (R2, V1)',()=>{
 expect(BODY_OPTIONS).toEqual([{value:'off',label:'Off'},{value:'dynamic',label:'Dynamic'},{value:'fixed',label:'Fixed'}]);
 expect(SHAPE_OPTIONS).toEqual([{value:'box',label:'Box'},{value:'sphere',label:'Sphere'},{value:'capsule',label:'Capsule'}]);
 expect(bodyOf(undefined)).toBe('off');
 expect(bodyOf(group)).toBe('dynamic');
 expect(withBody(undefined,'dynamic')).toEqual(defaults);
 expect(withBody(undefined,'fixed')).toEqual({...defaults,body:'fixed'});
 expect(MeshPhysicsSchema.safeParse(withBody(undefined,'fixed')).success).toBe(true);
 expect(withBody(group,'fixed')).toEqual({...group,body:'fixed'});
 expect(withBody(group,'off')).toBeNull();
 expect(withBody(undefined,'off')).toBeNull();
 // Not a body of the contract: no change is written.
 expect(withBody(group,'kinematic')).toBeUndefined();
});
it('shows no field for Off, and no Mass for Fixed (R2, R3, V2)',()=>{
 expect(shownMeshFields(undefined)).toEqual([]);
 expect(shownMeshFields(group)).toEqual(['shape','mass','bounce','friction']);
 expect(shownMeshFields({...group,body:'fixed'})).toEqual(['shape','bounce','friction']);
});
it('writes the full group for one changed value (R3)',()=>{
 expect(withMeshValue(group,'mass',5)).toEqual({...group,mass:5});
 expect(withMeshValue(group,'shape','capsule')).toEqual({...group,shape:'capsule'});
 // A Fixed prop keeps its mass in the group.
 expect(withMeshValue({...group,body:'fixed'},'friction',1)).toEqual({...group,body:'fixed',friction:1});
});
it('has one number field for each number of the group, with the contract ranges (R3)',()=>{
 expect(PHYSICS_NUMBER_FIELDS.map(([key,label])=>[key,label])).toEqual([['mass','Mass (kg)'],['bounce','Bounce'],['friction','Friction']]);
 for(const [key,,range] of PHYSICS_NUMBER_FIELDS){
  expect([key,range.min,range.max]).toEqual([key,...PHYSICS_RANGES[key]]);
  const accepts=(value:number)=>MeshPhysicsSchema.safeParse({...group,[key]:value}).success;
  expect([key,accepts(range.min),accepts(range.max)]).toEqual([key,true,true]);
  expect([key,accepts(range.min-range.step),accepts(range.max+range.step)]).toEqual([key,false,false]);
 }
});
it('gives each slider only values of the contract, and the mass slider fine steps near the default (R3)',()=>{
 for(const [key,,range] of PHYSICS_NUMBER_FIELDS){
  for(const t of [0,0.001,0.25,0.5,0.75,0.999,1])expect([key,t,MeshPhysicsSchema.safeParse({...group,[key]:fromSlider(t,range)}).success]).toEqual([key,t,true]);
  expect(parseInRange(String(range.max),range)).toBe(range.max);
  expect(parseInRange(String(range.max+range.step),range)).toBeNull();
 }
 const mass=PHYSICS_NUMBER_FIELDS[0]![2];
 expect(fromSlider(1,mass)).toBe(100);
 expect(toSlider(PHYSICS_RANGES.mass[1],mass)).toBe(1);
 // The default mass is not at the first steps of the slider.
 expect(toSlider(PHYSICS_DEFAULTS.mass,mass)).toBeGreaterThan(0.2);
});
it('shows Collide on for a character without a group, keeps the stored reaction, and gives null for the default group (R4, D6)',()=>{
 expect(DEFAULT_AVATAR_PHYSICS).toEqual({collide:true,reaction:PHYSICS_DEFAULTS.reaction});
 expect(AvatarPhysicsSchema.safeParse(DEFAULT_AVATAR_PHYSICS).success).toBe(true);
 expect(avatarPhysicsOf(undefined)).toEqual(DEFAULT_AVATAR_PHYSICS);
 expect(avatarPhysicsOf({collide:false,reaction:0.5})).toEqual({collide:false,reaction:0.5});
 expect(withCollide(undefined,false)).toEqual({collide:false,reaction:PHYSICS_DEFAULTS.reaction});
 expect(withCollide({collide:false,reaction:PHYSICS_DEFAULTS.reaction},true)).toBeNull();
 expect(withCollide(undefined,true)).toBeNull();
 expect(withCollide({collide:false,reaction:0.5},true)).toEqual({collide:true,reaction:0.5});
 expect(withCollide({collide:true,reaction:0.5},false)).toEqual({collide:false,reaction:0.5});
});
it('marks the physics fields that show and that differ from the default (R6)',()=>{
 expect(resetFieldIds(box('box'))).toEqual([...BASE,'body']);
 expect(resetFieldIds(box('box',group))).toEqual([...BASE,'body','shape','mass','bounce','friction']);
 expect(resetFieldIds(box('box',{...group,body:'fixed'}))).toEqual([...BASE,'body','shape','bounce','friction']);
 expect(resetFieldIds(makeAuthoringEntity('prop','id',[]))).toEqual([...BASE,'body']);
 expect(defaultsFor(box('box'))).toMatchObject({body:'off',shape:'box',mass:PHYSICS_DEFAULTS.mass,bounce:PHYSICS_DEFAULTS.bounce,friction:PHYSICS_DEFAULTS.friction});
 expect(valuesFor(box('box',group))).toMatchObject({...group});
 expect([...changedFields(box('box'))]).toEqual(['position']);
 expect([...changedFields(box('box',defaults))]).toEqual(['position','body']);
 expect([...changedFields(box('box',group))]).toEqual(['position','body','shape','mass','bounce','friction']);
 // The mass of a Fixed prop does not show, so it has no mark.
 expect([...changedFields(box('box',{...group,body:'fixed'}))]).toEqual(['position','body','shape','bounce','friction']);
 expect(resetFieldIds(character()).slice(-2)).toEqual(['collide','reaction']);
 expect(defaultsFor(character()).collide).toBe(true);
 expect(changedFields(character()).has('collide')).toBe(false);
 expect(changedFields(character({collide:true,reaction:0.5})).has('collide')).toBe(false);
 expect(changedFields(character({collide:false,reaction:1})).has('collide')).toBe(true);
});
// Physics slice 5 R20: the Reaction field of a character.
it('gives the Reaction field the range of the contract, and shows it when Collide is on (slice 5 R20)',()=>{
 expect(REACTION_RANGE).toEqual({min:PHYSICS_RANGES.reaction[0],max:PHYSICS_RANGES.reaction[1],step:0.01,curve:'linear'});
 expect([REACTION_RANGE.min,REACTION_RANGE.max]).toEqual([0,2]);
 // A typed value out of the range gives no patch: the field does not commit it.
 expect(parseInRange('2',REACTION_RANGE)).toBe(2);
 expect(parseInRange('0',REACTION_RANGE)).toBe(0);
 expect(parseInRange('2.01',REACTION_RANGE)).toBeNull();
 expect(parseInRange('-0.01',REACTION_RANGE)).toBeNull();
 expect(fromSlider(toSlider(0.5,REACTION_RANGE),REACTION_RANGE)).toBe(0.5);
 expect(shownAvatarFields(undefined)).toEqual(['collide','reaction']);
 expect(shownAvatarFields({collide:true,reaction:0})).toEqual(['collide','reaction']);
 expect(shownAvatarFields({collide:false,reaction:1.5})).toEqual(['collide']);
});
it('keeps Collide on a Reaction change, gives null for the default group, and gives no group for a value out of the range (slice 5 R20)',()=>{
 expect(withReaction(undefined,0.5)).toEqual({collide:true,reaction:0.5});
 expect(withReaction({collide:false,reaction:PHYSICS_DEFAULTS.reaction},0.5)).toEqual({collide:false,reaction:0.5});
 expect(withReaction({collide:false,reaction:0.5},PHYSICS_DEFAULTS.reaction)).toEqual({collide:false,reaction:PHYSICS_DEFAULTS.reaction});
 expect(withReaction({collide:true,reaction:0.5},PHYSICS_DEFAULTS.reaction)).toBeNull();
 expect(withReaction(undefined,PHYSICS_DEFAULTS.reaction)).toBeNull();
 for(const value of PHYSICS_RANGES.reaction){
  expect(withReaction(undefined,value)).toEqual({collide:true,reaction:value});
  expect(AvatarPhysicsSchema.safeParse(withReaction(undefined,value)).success).toBe(true);
 }
 for(const value of [-0.01,2.01,Number.NaN,Number.POSITIVE_INFINITY])expect(withReaction({collide:true,reaction:0.5},value)).toBeUndefined();
 // An edit of Collide keeps the stored reaction, also while the Reaction field does not show.
 expect(withCollide(withReaction(undefined,1.5)!,false)).toEqual({collide:false,reaction:1.5});
 expect(withCollide({collide:false,reaction:1.5},true)).toEqual({collide:true,reaction:1.5});
});
it('marks Reaction when it shows and is not the default, and its reset gives the default (slice 5 R20)',()=>{
 expect(defaultsFor(character()).reaction).toBe(PHYSICS_DEFAULTS.reaction);
 expect(valuesFor(character()).reaction).toBe(PHYSICS_DEFAULTS.reaction);
 expect(valuesFor(character({collide:true,reaction:0.5}))).toMatchObject({collide:true,reaction:0.5});
 expect(changedFields(character()).has('reaction')).toBe(false);
 expect(changedFields(character({collide:true,reaction:0.5})).has('reaction')).toBe(true);
 expect(changedFields(character({collide:true,reaction:0.5})).has('collide')).toBe(false);
 // The field does not show when Collide is off, so it has no mark.
 expect(resetFieldIds(character({collide:false,reaction:0.5})).at(-1)).toBe('collide');
 expect(changedFields(character({collide:false,reaction:0.5})).has('reaction')).toBe(false);
 expect(withReaction({collide:true,reaction:0.5},Number(defaultsFor(character()).reaction))).toBeNull();
 expect(withReaction({collide:false,reaction:0.5},Number(defaultsFor(character()).reaction))).toEqual({collide:false,reaction:PHYSICS_DEFAULTS.reaction});
});

const editor=async(scene:SceneView=makeSmokeScene())=>{
 const session=createSession(scene,'physics-editor');
 const unsupported=vi.fn(async()=>({ok:false as const,error:{code:'UNSUPPORTED' as const,message:'',ids:[]}}));
 const scenePatch=vi.fn<AppApi['scenePatch']>(async params=>session.applyPatch(params));
 const api={appStatus:unsupported,sceneInspect:vi.fn(async()=>({ok:true as const,data:session.inspect()})),scenePatch} as unknown as AppApi;
 const model=createEditorModel(api);await model.load();
 const entity=(id:string)=>session.inspect().entities.find(item=>item.id===id)!;
 return {model,scenePatch,entity};
};
it('sends one setMeshPhysics patch for a prop and removes the group with null (R5)',async()=>{
 const {model,scenePatch,entity}=await editor();
 const before=entity('marker');
 expect((await model.setMeshPhysics('marker',group)).ok).toBe(true);
 expect(entity('marker')).toMatchObject({physics:group});
 expect(scenePatch.mock.calls.at(-1)![0].operations).toEqual([{kind:'setMeshPhysics',entityId:'marker',physics:group}]);
 expect((await model.setMeshPhysics('marker',null)).ok).toBe(true);
 // The field is absent, so a scene with default values has no group in the file (D6).
 expect(entity('marker')).toStrictEqual(before);
 expect('physics' in entity('marker')).toBe(false);
 expect(SceneEntitySchema.safeParse(entity('marker')).success).toBe(true);
 expect(scenePatch).toHaveBeenCalledTimes(2);
 expect((await model.setMeshPhysics('performer',group)).ok).toBe(false);
 expect((await model.setMeshPhysics('marker',{...group,mass:0})).ok).toBe(false);
 expect((await model.setMeshPhysics('marker',{...group,shape:'cone'} as never)).ok).toBe(false);
 expect((await model.setMeshPhysics('marker',group,7)).ok).toBe(false);
 expect(scenePatch).toHaveBeenCalledTimes(2);
});
it('sends one setAvatarPhysics patch for a character and removes the group with null (R5)',async()=>{
 const {model,scenePatch,entity}=await editor();
 const before=entity('performer'),off={collide:false,reaction:PHYSICS_DEFAULTS.reaction};
 expect((await model.setAvatarPhysics('performer',off)).ok).toBe(true);
 expect(entity('performer')).toMatchObject({physics:off});
 expect(scenePatch.mock.calls.at(-1)![0].operations).toEqual([{kind:'setAvatarPhysics',entityId:'performer',physics:off}]);
 expect((await model.setAvatarPhysics('performer',withCollide(off,true))).ok).toBe(true);
 expect(entity('performer')).toStrictEqual(before);
 expect(SceneEntitySchema.safeParse(entity('performer')).success).toBe(true);
 expect(scenePatch).toHaveBeenCalledTimes(2);
 expect((await model.setAvatarPhysics('marker',off)).ok).toBe(false);
 expect((await model.setAvatarPhysics('performer',{collide:false,reaction:3})).ok).toBe(false);
 expect(scenePatch).toHaveBeenCalledTimes(2);
});
it('sends one setAvatarPhysics patch for a Reaction change, and the default value removes the group (slice 5 R20)',async()=>{
 const {model,scenePatch,entity}=await editor();
 const before=entity('performer'),soft=withReaction(before.kind==='avatar'?before.physics:undefined,0.5)!;
 expect((await model.setAvatarPhysics('performer',soft)).ok).toBe(true);
 expect(entity('performer')).toMatchObject({physics:{collide:true,reaction:0.5}});
 expect(scenePatch.mock.calls.at(-1)![0].operations).toEqual([{kind:'setAvatarPhysics',entityId:'performer',physics:{collide:true,reaction:0.5}}]);
 expect((await model.setAvatarPhysics('performer',withCollide(soft,false))).ok).toBe(true);
 expect(entity('performer')).toMatchObject({physics:{collide:false,reaction:0.5}});
 expect((await model.setAvatarPhysics('performer',withReaction(withCollide(soft,false)!,2)!)).ok).toBe(true);
 expect(entity('performer')).toMatchObject({physics:{collide:false,reaction:2}});
 expect((await model.setAvatarPhysics('performer',withCollide({collide:false,reaction:2},true))).ok).toBe(true);
 expect((await model.setAvatarPhysics('performer',withReaction({collide:true,reaction:2},PHYSICS_DEFAULTS.reaction)!)).ok).toBe(true);
 expect(entity('performer')).toStrictEqual(before);
 expect(scenePatch).toHaveBeenCalledTimes(5);
});
it('keeps the limit message of a refused physical prop for the Inspector alert, and the prop stays Off (R5)',async()=>{
 const scene=makeSmokeScene();
 scene.entities.push(...Array.from({length:LIMITS.physicalProps},(_,index)=>box(`physical_${index}`,group)),box('plain'));
 const {model,entity}=await editor(scene);
 const reply=await model.setMeshPhysics('plain',withBody(undefined,'dynamic')!);
 expect(reply).toMatchObject({ok:false,error:{code:'INVALID_INPUT'}});
 expect(model.read()).toMatchObject({error:'INVALID_INPUT',errorMessage:PHYSICAL_PROPS_MESSAGE,pending:false});
 expect(bodyOf((model.read().scene!.entities.find(item=>item.id==='plain') as Mesh).physics)).toBe('off');
 expect('physics' in entity('plain')).toBe(false);
 // The next change that applies clears the message.
 expect((await model.setMeshPhysics('physical_0',null)).ok).toBe(true);
 expect(model.read()).toMatchObject({error:null,errorMessage:null});
});
