import {expect,it} from 'vitest';
import type {SceneEntity} from '@opensekai/contracts';
import {makeAuthoringEntity} from '../src/editor/authoring';
import {groupEntities} from '../src/editor/asset-groups';
const camera=(id:string)=>makeAuthoringEntity('camera',id,[]);
const tracking=(kind:'vmc'|'ifacialmocap'|'openseeface'|'mediapipe'|'facekit',id:string)=>makeAuthoringEntity(kind,id,[]);
it('groups stable asset types and preserves scene order inside each group',()=>{
 const base=camera('base');
 const avatar={...base,id:'avatar',kind:'avatar',assetId:'avatar_asset'} as SceneEntity;
 const prop={...base,id:'prop',kind:'mesh',source:{kind:'box'}} as SceneEntity;
 const entities=[tracking('mediapipe','mp'),camera('second'),prop,tracking('vmc','v'),avatar,camera('first'),tracking('ifacialmocap','i'),tracking('openseeface','o')];
 expect(groupEntities(entities).map(group=>[group.key,group.entities.map(entity=>entity.id)])).toEqual([['camera',['second','first']],['avatar',['avatar']],['mesh',['prop']],['vmc',['v']],['ifacialmocap',['i']],['openseeface',['o']],['mediapipe',['mp']]]);
 expect(groupEntities([tracking('openseeface','o')])[0]?.label).toBe('OpenSeeFace Receivers');
 expect(groupEntities([makeAuthoringEntity('remote','r',[])]).map(group=>[group.key,group.label])).toEqual([['remote','Guests']]);
});
it('omits empty groups and retains hidden matches in case-insensitive search',()=>{
 const hidden={...camera('hidden'),name:'Side Camera',visible:false};
 expect(groupEntities([tracking('vmc','v'),hidden],' SIDE ').map(group=>group.entities)).toEqual([[hidden]]);
 expect(groupEntities([hidden],'absent')).toEqual([]);
 expect(groupEntities([])).toEqual([]);
});
it('puts the environment group before cameras',()=>{
 const stage=makeAuthoringEntity('environment','stage',[]);
 expect(groupEntities([camera('c'),stage]).map(group=>group.key)).toEqual(['environment','camera']);
});
it('puts an FPS counter in the Overlays group after the trackers (B19 R6)',()=>{
 const counter=makeAuthoringEntity('fpsCounter','fps',[]);
 expect(groupEntities([counter,tracking('vmc','v')]).map(group=>[group.key,group.label])).toEqual([['vmc','VMC Receivers'],['overlay','Overlays']]);
});
it('puts VMC senders in their own group after the VMC receivers (B21 R5)',()=>{
 const sender=makeAuthoringEntity('vmcSender','out',[]);
 expect(groupEntities([sender,tracking('ifacialmocap','i'),tracking('vmc','v')]).map(group=>[group.key,group.label])).toEqual([['vmc','VMC Receivers'],['vmcSender','VMC Senders'],['ifacialmocap','iFacialMocap Receivers']]);
});
it('puts a FaceKit tracker in its own group after the MediaPipe trackers',()=>{
 expect(groupEntities([tracking('facekit','f'),tracking('mediapipe','mp')]).map(group=>[group.key,group.label,group.entities.map(entity=>entity.id)])).toEqual([['mediapipe','MediaPipe Trackers',['mp']],['facekit','FaceKit Trackers',['f']]]);
});
