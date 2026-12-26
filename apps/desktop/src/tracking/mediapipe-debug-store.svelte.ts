import type {MediaPipeDebug} from './mediapipe-debug';
// One module store between the tracker in the editor window and the Diagnostics section (MediaPipe hands R6).
// The tracker asks the worker for debug data only for a source that an open section watches.
const watchers=new Map<string,number>();
// Raw state: each frame replaces the record, so the points are not wrapped in proxies.
let frames=$state.raw<Record<string,MediaPipeDebug>>({});
export const mediaPipeDebug={
 frame:(sourceId:string):MediaPipeDebug|null=>frames[sourceId]??null,
 wanted:(sourceId:string)=>(watchers.get(sourceId)??0)>0,
 publish(sourceId:string,debug:MediaPipeDebug){if(this.wanted(sourceId))frames={...frames,[sourceId]:debug};},
 /** Returns the stop function. The last stop for a source clears its frame. */
 watch(sourceId:string){watchers.set(sourceId,(watchers.get(sourceId)??0)+1);let stopped=false;
  return ()=>{if(stopped)return;stopped=true;const left=(watchers.get(sourceId)??1)-1;if(left>0)watchers.set(sourceId,left);else{watchers.delete(sourceId);const {[sourceId]:_gone,...rest}=frames;frames=rest;}};},
};
