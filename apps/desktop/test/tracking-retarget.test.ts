import {describe,it,expect} from 'vitest';
import {createRetargeter} from '../src/tracking/retarget';
import {TrackingSampleSchema} from '@opensekai/contracts';
const config={kind:'mediapipe' as const,enabled:true,deviceId:'',face:true,upperBody:true,hands:true,mirror:false};
const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
const face=(matrix=identity)=>({matrix,blendshapes:[{categoryName:'eyeBlinkLeft',score:.8},{categoryName:'jawOpen',score:.6}]});
const p=(x:number,y:number,z=0)=>({x,y,z,visibility:1});
function pose(){const a=Array.from({length:33},()=>p(0,0));a[11]=p(1,-1);a[12]=p(-1,-1);a[23]=p(.5,1);a[24]=p(-.5,1);a[13]=p(2,-1);a[15]=p(3,-1);a[14]=p(-2,-1);a[16]=p(-3,-1);return a;}
function hand(){const a=Array.from({length:21},()=>p(0,0));a[0]=p(0,0);for(const [start,y] of [[1,-.6],[5,-.3],[9,0],[13,.3],[17,.6]])for(let j=0;j<4;j++)a[start+j]=p(j+1,y);return a;}
describe('MediaPipe normalized retargeting',()=>{
 it('sends the face rotation in camera space from the first frame and clamps named ARKit weights',()=>{const r=createRetargeter();const t=Math.PI/6,c=Math.cos(t),n=Math.sin(t);const yaw=[c,0,-n,0,0,1,0,0,n,0,c,0,0,0,0,1];
  // The old retargeter kept the first face as neutral, so this first frame read 0°.
  const q=r.map({face:face(yaw)},config,'a',3,100).bones.head.rotation;expect(q[1]).toBeCloseTo(Math.sin(t/2));expect(q[3]).toBeCloseTo(Math.cos(t/2));
  const s=r.map({face:face()},config,'a',3,101);expect(s.bones.head.rotation).toEqual([0,0,0,1]);expect(s.expressions.eyeBlinkLeft).toBe(.8);expect(s.expressions.jawOpen).toBe(.6);expect(TrackingSampleSchema.safeParse(s).success).toBe(true);
  const clamped=r.map({face:{matrix:identity,blendshapes:[{categoryName:'jawOpen',score:1.4},{categoryName:'mouthClose',score:-.2}]}},config,'a',3,102).expressions;expect(clamped).toEqual({jawOpen:1,mouthClose:0});});
 it('keeps asymmetric arms local to their parent and omits root/legs',()=>{const a=pose();a[13]=p(1,0);a[15]=p(2,0);const s=createRetargeter().map({pose:a},config,'a',1,0);expect(s.bones.leftUpperArm.rotation).not.toEqual(s.bones.rightUpperArm.rotation);expect(s.bones.leftLowerArm.rotation).not.toEqual([0,0,0,1]);expect(s.root).toBeUndefined();expect(s.bones.leftUpperLeg).toBeUndefined();expect(TrackingSampleSchema.safeParse(s).success).toBe(true);});
 // The normalized space has the VRM 1 axes for each source; the renderer converts for VRM 0 (VRM 0 tracking axes R1).
 it('gives arms that hang down a turn about -Z on the left and +Z on the right',()=>{const a=pose();a[13]=p(1,0);a[15]=p(1,1);a[14]=p(-1,0);a[16]=p(-1,1);const s=createRetargeter().map({pose:a},config,'a',1,0);const h=Math.SQRT1_2;[0,0,-h,h].forEach((v,i)=>expect(s.bones.leftUpperArm.rotation[i]).toBeCloseTo(v,6));[0,0,h,h].forEach((v,i)=>expect(s.bones.rightUpperArm.rotation[i]).toBeCloseTo(v,6));});
 it('maps palm and finger bend with handedness',()=>{const a=hand();a[7]=p(2,-.3,-1);a[8]=p(2,-.3,-2);const s=createRetargeter().map({pose:pose(),hands:[{landmarks:a,handedness:'Left'}]},config,'a',1,0);expect(s.bones.leftHand).toBeDefined();expect(s.bones.leftIndexIntermediate.rotation).not.toEqual([0,0,0,1]);expect(s.bones.rightHand).toBeUndefined();expect(TrackingSampleSchema.safeParse(s).success).toBe(true);});
 it('mirrors side channels and reflections without non-unit rotations',()=>{const r=createRetargeter();const s=r.map({face:face(),pose:pose(),hands:[{landmarks:hand(),handedness:'Left'}]}, {...config,mirror:true},'a',1,0);expect(s.expressions.eyeBlinkRight).toBe(.8);expect(s.expressions.eyeBlinkLeft).toBeUndefined();expect(s.bones.rightHand).toBeDefined();expect(s.bones.rightIndexProximal).toBeDefined();expect(s.bones.leftHand).toBeUndefined();expect(TrackingSampleSchema.safeParse(s).success).toBe(true);});
 it('drops degenerate and nonfinite observations',()=>{const s=createRetargeter().map({pose:Array.from({length:33},()=>p(0,0)),face:face(Array(16).fill(NaN)),hands:[{landmarks:Array.from({length:21},()=>p(0,0)),handedness:'Left'}]},config,'a',1,0);expect(s.bones).toEqual({});expect(TrackingSampleSchema.safeParse(s).success).toBe(true);});
 it('keeps the face matrix translation as headPosition in meters',()=>{const m=[1,0,0,0,0,1,0,0,0,0,1,0,2,-3,-40,1];const s=createRetargeter().map({face:face(m)},config,'a',1,0);expect(s.headPosition![0]).toBeCloseTo(.02);expect(s.headPosition![1]).toBeCloseTo(-.03);expect(s.headPosition![2]).toBeCloseTo(-.4);expect(TrackingSampleSchema.safeParse(s).success).toBe(true);
  const mirrored=createRetargeter().map({face:face(m)},{...config,mirror:true},'a',1,0);expect(mirrored.headPosition![0]).toBeCloseTo(-.02);expect(mirrored.headPosition![1]).toBeCloseTo(-.03);expect(mirrored.headPosition![2]).toBeCloseTo(-.4);expect(TrackingSampleSchema.safeParse(mirrored).success).toBe(true);
  expect(createRetargeter().map({face:face([1,0,0,0])},config,'a',1,0).headPosition).toBeUndefined();});
});
function yawMatrix(angle:number){const c=Math.cos(angle),s=Math.sin(angle);return [c,0,-s,0,0,1,0,0,s,0,c,0,0,0,0,1];}
function yawPose(angle:number){const c=Math.cos(angle),s=Math.sin(angle);return pose().map(v=>({...v,x:c*v.x-s*v.z,z:s*v.x+c*v.z}));}
function compose(a:number[],b:number[]){return [a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];}
function expectRotation(actual:number[],expected:number[]){expect(Math.abs(actual.reduce((sum,v,i)=>sum+v*expected[i],0))).toBeCloseTo(1,6);}
describe('head and torso parent-local composition',()=>{
 it('keeps a stationary world head stationary while the torso turns',()=>{const r=createRetargeter(),angle=Math.PI/3;r.map({face:face()},config,'a',1,0);const sample=r.map({face:face(),pose:yawPose(angle)},config,'a',1,1);expectRotation(sample.bones.chest.rotation,[0,Math.sin(angle/2),0,Math.cos(angle/2)]);expectRotation(compose(sample.bones.chest.rotation,sample.bones.head.rotation),[0,0,0,1]);});
 it('does not double a matching head and torso turn',()=>{const r=createRetargeter(),angle=Math.PI/3;r.map({face:face()},config,'a',1,0);const sample=r.map({face:face(yawMatrix(angle)),pose:yawPose(angle)},config,'a',1,1);expectRotation(sample.bones.head.rotation,[0,0,0,1]);expectRotation(compose(sample.bones.chest.rotation,sample.bones.head.rotation),[0,Math.sin(angle/2),0,Math.cos(angle/2)]);});
 it.each([undefined,Array.from({length:33},()=>p(0,0))])('preserves face-only orientation when torso input is absent or degenerate',body=>{const r=createRetargeter(),angle=Math.PI/3;r.map({face:face()},config,'a',1,0);const sample=r.map({face:face(yawMatrix(angle)),pose:body},config,'a',1,1);expect(sample.bones.chest).toBeUndefined();expectRotation(sample.bones.head.rotation,[0,Math.sin(angle/2),0,Math.cos(angle/2)]);});
});

// tasks-vision 1.2.2 gives each hand landmark `visibility: 0`: the hand model has no visibility output (MediaPipe hands R1).
// `h` takes the retarget frame (x to the subject's left, y up, z to the camera) and gives the library shape.
const h=(x:number,y:number,z:number)=>({x,y:-y,z:-z,visibility:0});
// A hand at the VRM 1 rest: the fingers along the arm, the palm down, and the thumb side forward (+Z).
function restHand(side:'left'|'right'){const sign=side==='left'?1:-1,a=Array.from({length:21},()=>h(0,0,0));
 for(const [start,z] of [[1,.05],[5,.02],[9,0],[13,-.02],[17,-.04]] as const)for(let j=0;j<4;j++)a[start+j]=h(sign*(.04+.02*j),0,z);return a;}
const turn=(q:readonly number[],v:readonly number[])=>{const [x,y,z,w]=q,c1=[y*v[2]-z*v[1],z*v[0]-x*v[2],x*v[1]-y*v[0]].map(n=>n*2),c2=[y*c1[2]-z*c1[1],z*c1[0]-x*c1[2],x*c1[1]-y*c1[0]];return v.map((n,i)=>n+w*c1[i]+c2[i]);};
describe('MediaPipe hands (MediaPipe hands R1–R4)',()=>{
 it('accepts hand landmarks without a visibility score',()=>{const s=createRetargeter().map({hands:[{landmarks:restHand('left'),handedness:'Left'}]},config,'a',1,0);expect(s.bones.leftIndexProximal).toBeDefined();expect(s.bones.leftThumbMetacarpal).toBeDefined();expect(TrackingSampleSchema.safeParse(s).success).toBe(true);});
 it('sends no hand bone without the lower arm of that side',()=>{const s=createRetargeter().map({hands:[{landmarks:restHand('left'),handedness:'Left'}]},config,'a',1,0);expect(s.bones.leftHand).toBeUndefined();expect(s.bones.leftLowerArm).toBeUndefined();});
 it('gives a palm-down hand with the thumb forward the rest rotation',()=>{const s=createRetargeter().map({pose:pose(),hands:[{landmarks:restHand('left'),handedness:'Left'},{landmarks:restHand('right'),handedness:'Right'}]},config,'a',1,0);
  expectRotation(s.bones.leftHand.rotation,[0,0,0,1]);expectRotation(s.bones.rightHand.rotation,[0,0,0,1]);expectRotation(s.bones.leftIndexProximal.rotation,[0,0,0,1]);});
 it('bends a finger toward the palm about -Z on the left and +Z on the right',()=>{const left=restHand('left'),right=restHand('right');left[7]=h(.07,-.015,.02);left[8]=h(.075,-.03,.02);right[7]=h(-.07,-.015,.02);right[8]=h(-.075,-.03,.02);
  const s=createRetargeter().map({pose:pose(),hands:[{landmarks:left,handedness:'Left'},{landmarks:right,handedness:'Right'}]},config,'a',1,0);
  expect(s.bones.leftIndexIntermediate.rotation[2]).toBeLessThan(-.1);expect(s.bones.rightIndexIntermediate.rotation[2]).toBeGreaterThan(.1);
  expect(turn(s.bones.leftIndexIntermediate.rotation,[1,0,0])[1]).toBeLessThan(0);expect(turn(s.bones.rightIndexIntermediate.rotation,[-1,0,0])[1]).toBeLessThan(0);});
 it('tracks the chest and the arms from the shoulders when the hips are out of view',()=>{const angle=Math.PI/6,a=yawPose(angle);a[23]={...a[23],visibility:0};a[24]={...a[24],visibility:0};
  const s=createRetargeter().map({pose:a},config,'a',1,0);expectRotation(s.bones.chest.rotation,[0,Math.sin(angle/2),0,Math.cos(angle/2)]);expect(s.bones.leftUpperArm).toBeDefined();expect(s.bones.rightLowerArm).toBeDefined();expect(TrackingSampleSchema.safeParse(s).success).toBe(true);});
});
