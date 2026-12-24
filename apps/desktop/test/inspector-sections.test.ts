import {expect,it} from 'vitest';
import {makeAuthoringEntity} from '../src/editor/authoring';
import {currentSection,indexShows,isCollapsed,parseSectionState,sectionsFor,setCollapsed,START_STATE,toggleSection} from '../src/editor/inspector-sections';

const ids=(kind:Parameters<typeof makeAuthoringEntity>[0],expressions=false)=>sectionsFor(makeAuthoringEntity(kind,'id',[]),{expressions}).map(section=>section.label);

it('lists the sections of each kind in field order (R11)',()=>{
 expect(ids('camera')).toEqual(['Transform','Rendering','Grading','Effects','Lens','Control','Screenshot']);
 expect(ids('pointLight')).toEqual(['Transform','Light','Affect','Shadow']);
 expect(ids('ambientLight')).toEqual(['Transform','Light','Affect']);
 expect(ids('haze')).toEqual(['Transform','Haze']);
 expect(ids('environment')).toEqual(['Transform','Environment']);
 expect(ids('character')).toEqual(['Transform','Model','Lighting','Animation','Tracking','Physics']);
 expect(ids('character',true)).toEqual(['Transform','Model','Expressions','Lighting','Animation','Tracking','Physics']);
 expect(sectionsFor(makeAuthoringEntity('character','id',[]),{expressions:true,meshes:true}).map(section=>section.label)).toEqual(['Transform','Model','Expressions','Meshes','Lighting','Animation','Tracking','Physics']);
 expect(ids('mediapipe')).toEqual(['Receiver','Smoothing','Face','Diagnostics']);
});

it('puts Materials after Meshes for a character and after Prop for a prop, only when asked (B38 R29)',()=>{
 const labels=(kind:'character'|'prop',materials:boolean)=>sectionsFor(makeAuthoringEntity(kind,'id',[]),{expressions:false,meshes:true,materials}).map(section=>section.label);
 expect(labels('character',true)).toEqual(['Transform','Model','Meshes','Materials','Lighting','Animation','Tracking','Physics']);
 expect(labels('prop',true)).toEqual(['Transform','Prop','Physics','Materials']);
 expect(labels('character',false)).not.toContain('Materials');
 expect(labels('prop',false)).toEqual(['Transform','Prop','Physics']);
});
it('starts with the former Advanced sections collapsed and the rest expanded (R12)',()=>{
 expect(parseSectionState(null)).toEqual(START_STATE);
 for(const id of ['smoothing','face','diagnostics'])expect(isCollapsed(START_STATE,'tracking',id)).toBe(true);
 expect(isCollapsed(START_STATE,'tracking','receiver')).toBe(false);
 expect(isCollapsed(START_STATE,'light','shadow')).toBe(false);
 // The avatar Tracking section is another section than the tracking source kind.
 expect(isCollapsed(START_STATE,'avatar','tracking')).toBe(false);
});
it('gives the start state for an invalid or oversize stored value (R12)',()=>{
 for(const text of ['','not json','null','[]','{"version":2,"collapsed":[]}','{"version":1,"collapsed":"light:shadow"}','{"version":1,"collapsed":[1]}'])expect(parseSectionState(text)).toEqual(START_STATE);
 const big=JSON.stringify({version:1,collapsed:Array.from({length:400},(_,i)=>`light:section${i}`)});
 expect(big.length).toBeGreaterThan(4096);
 expect(parseSectionState(big)).toEqual(START_STATE);
 expect(parseSectionState('{"version":1,"collapsed":["light:shadow","light:shadow"]}')).toEqual({version:1,collapsed:['light:shadow']});
});
it('toggles a section and keeps the state through a save and a read (R12)',()=>{
 const affect=toggleSection(START_STATE,'light','affect');
 expect(isCollapsed(affect,'light','affect')).toBe(true);
 expect(isCollapsed(affect,'camera','affect')).toBe(false);
 const read=parseSectionState(JSON.stringify(affect));
 expect(read).toEqual(affect);
 const opened=toggleSection(read,'tracking','face');
 expect(isCollapsed(opened,'tracking','face')).toBe(false);
 expect(toggleSection(toggleSection(START_STATE,'light','affect'),'light','affect')).toEqual(START_STATE);
 expect(setCollapsed(START_STATE,'tracking','face',true)).toBe(START_STATE);
 expect(START_STATE.collapsed).toHaveLength(3);
});
it('puts Debug last for an avatar with a model and keeps it collapsed until the user opens it (Debug R1, R2)',()=>{
 expect(sectionsFor(makeAuthoringEntity('character','id',[]),{expressions:false,debug:true}).map(section=>section.label)).toEqual(['Transform','Model','Lighting','Animation','Tracking','Physics','Debug']);
 expect(isCollapsed(START_STATE,'avatar','debug')).toBe(true);
 // A state stored before Debug existed has no opened list.
 const stored=parseSectionState('{"version":1,"collapsed":["light:shadow"]}');
 expect(isCollapsed(stored,'avatar','debug')).toBe(true);
 const opened=toggleSection(stored,'avatar','debug');
 expect(opened).toEqual({version:1,collapsed:['light:shadow'],opened:['avatar:debug']});
 const read=parseSectionState(JSON.stringify(opened));
 expect(isCollapsed(read,'avatar','debug')).toBe(false);
 expect(isCollapsed(toggleSection(read,'avatar','debug'),'avatar','debug')).toBe(true);
 expect(parseSectionState('{"version":1,"collapsed":[],"opened":[1]}')).toEqual(START_STATE);
});
it('marks the last section whose top is at or above the scroll top plus 8 px (R14)',()=>{
 const tops=[0,300,700,1200];
 expect(currentSection(tops,0,400,2000)).toBe(0);
 expect(currentSection(tops,250,400,2000)).toBe(0);
 expect(currentSection(tops,292,400,2000)).toBe(1);
 expect(currentSection(tops,291,400,2000)).toBe(0);
 expect(currentSection(tops,800,400,2000)).toBe(2);
 expect(currentSection([20,300],0,400,2000)).toBe(0);
 // At the end of the scroll the last section is current, though its top is below the line.
 expect(currentSection(tops,1600,400,2000)).toBe(3);
 expect(currentSection(tops,1599.5,400,2000)).toBe(3);
 // A column that does not scroll marks the first section.
 expect(currentSection([0,100],0,400,400)).toBe(0);
 expect(currentSection([],0,400,2000)).toBe(-1);
});
it('shows the index only for two or more sections that do not fit (R13)',()=>{
 expect(indexShows(5,1800,1100,0)).toBe(true);
 expect(indexShows(5,900,1100,0)).toBe(false);
 expect(indexShows(5,1100,1100,0)).toBe(false);
 expect(indexShows(1,1800,1100,0)).toBe(false);
 // The index height does not count, so the index does not hide itself.
 expect(indexShows(5,1130,1100,40)).toBe(false);
 expect(indexShows(5,1150,1100,40)).toBe(true);
});
