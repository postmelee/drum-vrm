import { describe, expect, it } from 'vitest';
import { CameraHistory } from '../src/camera-history';
import { regenerate, type CameraTrack, type Shot } from '../src/camera-track';
import type { SceneViewState } from '../src/scene';

function setup() {
  const view: SceneViewState = {view:'front',position:[0,2,4],target:[0,1,0],fov:35,near:.05};
  const wide: Shot = {start:-.5,lens:'wide',manual:false,locked:false,motion:0};
  const track: CameraTrack = {enabled:true,style:'live',strength:.7,shots:[
    {...wide,manual:true,from:view,to:{...view,fov:40}},
    {...wide,start:4,lens:'left',locked:true},
    {...wide,start:6,lens:'right',manual:true},
  ]};
  return {history:new CameraHistory(),track,wide,view};
}

describe('camera edit history',()=>{
  it('restores a whole regeneration in one step, including locks, keys and settings',()=>{
    const {history,track,wide} = setup();
    const before = structuredClone(track);
    history.edit({track},()=>{
      track.style = 'fixed';
      track.strength = .2;
      track.shots = regenerate([wide],track.shots);
    });
    const after = structuredClone(track);
    expect(track.shots.map(s=>s.lens)).toEqual(['wide','left','wide']);
    const undo = history.restore({track},'undo')!;
    expect(undo.track).toEqual(before);
    expect(history.canUndo).toBe(false);
    track.shots[1].locked = false;
    expect(history.restore(undo,'redo')!.track).toEqual(after);
    expect(history.canRedo).toBe(false);
  });

  it('isolates nested camera positions and inspection state from subsequent changes',()=>{
    const {history,track,view} = setup();
    track.enabled = false;
    const before = structuredClone({track,inspection:view});
    history.edit({track,inspection:view},()=>{
      track.shots[0].from!.position[1] = 3;
      track.enabled = true;
    });
    expect(history.restore({track},'undo')).toEqual(before);
  });

  it('keeps redo on a no-op, drops it on a new edit, and clears both stacks for a new score',()=>{
    const {history,track} = setup();
    for (const n of [.1,.2]) history.edit({track},()=>{track.strength=n;});
    const state = history.restore({track},'undo')!;
    history.edit(state,()=>{state.track.shots=structuredClone(state.track.shots);});
    expect(history.canRedo).toBe(true);
    history.edit(state,()=>{state.track.shots[1].locked=false;});
    expect(history.restore(state,'redo')).toBeUndefined();
    history.restore(state,'undo');
    expect(history.canUndo && history.canRedo).toBe(true);
    history.clear();
    expect(history.canUndo || history.canRedo).toBe(false);
  });

  it('bounds history at the last 50 edits',()=>{
    const {history,track} = setup();
    for (let i=1;i<=51;i++) history.edit({track},()=>{track.strength=i/100;});
    let state = {track};
    for (let i=0;i<50;i++) state=history.restore(state,'undo')!;
    expect(state.track.strength).toBe(.01);
    expect(history.canUndo).toBe(false);
  });
});
