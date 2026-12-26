<script lang="ts">
 import {HAND_LINKS,POSE_LINKS,type DebugPoint,type MediaPipeDebug} from '../tracking/mediapipe-debug';
 // The landmarks of the last frame in a selfie view (mirrored), with no camera image (MediaPipe hands R6).
 let {debug}:{debug:MediaPipeDebug|null}=$props();
 let canvas=$state<HTMLCanvasElement>();
 const aspect=$derived(debug&&debug.width>0&&debug.height>0?`${debug.width} / ${debug.height}`:'4 / 3');
 function draw(target:HTMLCanvasElement,frame:MediaPipeDebug|null){
  const ratio=globalThis.devicePixelRatio||1,width=Math.round(target.clientWidth*ratio),height=Math.round(target.clientHeight*ratio);
  if(width===0||height===0)return;
  if(target.width!==width||target.height!==height){target.width=width;target.height=height;}
  const context=target.getContext('2d');if(!context)return;
  context.clearRect(0,0,width,height);if(!frame)return;
  const style=getComputedStyle(target),color=(name:string)=>style.getPropertyValue(name).trim()||style.color;
  const muted=color('--ds-color-text-muted'),sides={Left:color('--ds-color-accent'),Right:color('--ds-color-primary')};
  const at=(p:DebugPoint)=>[(1-p[0])*width,p[1]*height] as const;
  const links=(points:readonly DebugPoint[],pairs:readonly (readonly [number,number])[],stroke:string,all:boolean)=>{
   context.strokeStyle=stroke;context.lineWidth=2*ratio;context.beginPath();
   for(const [a,b] of pairs){const p=points[a],q=points[b];if(!p||!q||(!all&&(!p[2]||!q[2])))continue;const [x1,y1]=at(p),[x2,y2]=at(q);context.moveTo(x1,y1);context.lineTo(x2,y2);}
   context.stroke();
  };
  const dots=(points:readonly DebugPoint[],fill:string)=>{context.fillStyle=fill;for(const p of points){if(!p[2])continue;const [x,y]=at(p);context.beginPath();context.arc(x,y,2.5*ratio,0,Math.PI*2);context.fill();}};
  if(frame.pose){links(frame.pose,POSE_LINKS,muted,false);dots(POSE_LINKS.flat().map(i=>frame.pose![i]).filter((p):p is DebugPoint=>!!p),muted);}
  context.font=`${12*ratio}px system-ui, sans-serif`;
  for(const hand of frame.hands){const stroke=sides[hand.label as keyof typeof sides]??muted;links(hand.points,HAND_LINKS,stroke,true);dots(hand.points,stroke);
   const wrist=hand.points[0];if(wrist){const [x,y]=at(wrist);context.fillStyle=stroke;context.fillText(hand.label.slice(0,1)||'?',x+6*ratio,y+14*ratio);}}
 }
 $effect(()=>{if(canvas)draw(canvas,debug);});
</script>
<canvas bind:this={canvas} style:aspect-ratio={aspect} aria-label="Tracked landmarks"></canvas>
<style>
 canvas{display:block;width:100%;background:var(--ds-color-surface);border:1px solid var(--ds-color-border);border-radius:4px}
</style>
