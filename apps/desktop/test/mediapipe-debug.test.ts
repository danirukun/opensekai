import {describe,it,expect} from 'vitest';
import {buildDebug,debugRows,sentBones} from '../src/tracking/mediapipe-debug';
const bone={rotation:[0,0,0,1] as [number,number,number,number],space:'normalized' as const};
const on={upperBody:true,hands:true};
describe('MediaPipe debug data (MediaPipe hands R6)',()=>{
 it('counts the hand and finger bones of each character side, the arms, and the chest',()=>{
  const sent=sentBones({bones:{chest:bone,leftLowerArm:bone,leftHand:bone,leftIndexProximal:bone,rightThumbDistal:bone,head:bone}});
  expect(sent).toEqual({chest:true,arms:['left'],handBones:{left:2,right:1}});
 });
 it('keeps the pose visibility gate and shows every hand point',()=>{
  const debug=buildDebug({width:640,height:480,face:true,pose:[{x:.1,y:.2,visibility:.9},{x:.3,y:.4,visibility:.1}],hands:[{landmarks:[{x:.5,y:.6,visibility:0}],label:'Left',score:.97}]},{bones:{}});
  expect(debug.pose).toEqual([[.1,.2,true],[.3,.4,false]]);
  expect(debug.hands).toEqual([{label:'Left',score:.97,points:[[.5,.6,true]]}]);
 });
 it('names the stage that dropped the hands',()=>{
  const pose=Array.from({length:33},()=>({x:.5,y:.5,visibility:1}));pose[23]={x:.4,y:.9,visibility:0};
  const debug=buildDebug({width:640,height:480,face:true,pose,hands:[{landmarks:[],label:'Right',score:.912}]},{bones:{chest:bone,rightLowerArm:bone,rightIndexProximal:bone}});
  expect(debugRows(debug,on)).toEqual({pose:'Shoulders',hands:'Right 0.91',arms:'Right',handBones:'Left 0, Right 1'});
  expect(debugRows(null,on)).toEqual({pose:'—',hands:'—',arms:'—',handBones:'—'});
  expect(debugRows(debug,{upperBody:false,hands:false})).toEqual({pose:'Off',hands:'Off',arms:'Off',handBones:'Off'});
  expect(debugRows({...debug,hands:[],sent:{chest:false,arms:[],handBones:{left:0,right:0}}},on)).toMatchObject({pose:'Not enough points',hands:'None',arms:'None'});
 });
});
