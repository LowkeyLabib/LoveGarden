import {CharacterDirector,directionTo,type CharacterPose} from './characters.ts';
import type {GardenState} from '../lib/types';
import {isActiveFlower} from '../lib/flowers.ts';

export const characterStepMs=80;
const sharedInterval=240_000;

export class CharacterTimeline {
 private shared=new CharacterDirector(true);
 private local:CharacterDirector|null=null;
 private get director(){return this.local??this.shared;}
 private tick:number|null=null;
 private anchor=NaN;
 private state?:GardenState;
 private layout='';
 private wasReduced=false;
 previous:CharacterPose[]=[];
 current:CharacterPose[]=[];
 progress=1;

 cat(now:number,reduced:boolean){
  const frame=this.director.cat.frame(now,reduced);
  if(!reduced&&this.director.kitten.reaction){
   frame.art=this.director.kitten.reaction;
   frame.direction=directionTo(this.director.cat.point,this.director.kitten.point);
  }
  return frame;
 }
 kitten(now:number,reduced:boolean){return this.director.kitten.frame(now,reduced);}

 pause(){this.tick=null;this.local?.pause();}

 sample(state:GardenState,now:number,reduced:boolean){
  const target=Math.floor(now/characterStepMs)*characterStepMs;
  const block=state.epoch+Math.floor((target-state.epoch)/sharedInterval)*sharedInterval;
  const anchor=Math.floor(block/characterStepMs)*characterStepMs;
  const last=this.state;
  const modeChanged=!!last&&(last.angryMode!==state.angryMode||last.rainbowMode!==state.rainbowMode);
  let layoutChanged=false;
  if(!last||last.decorations!==state.decorations||last.seeds!==state.seeds){
   const decorations=state.decorations.map(d=>[d.slot,d.catalog_id,d.inventory_id].join('/')).sort();
   const plants=state.seeds.filter(s=>isActiveFlower(s,target)).map(s=>[s.id,s.spot,s.planted_at,s.watered_at,s.opened_at].join('/')).sort();
   const layout=JSON.stringify([decorations,plants]);
   layoutChanged=layout!==this.layout;this.layout=layout;
  }
  this.state=state;

  if(state.boombox&&!this.local){
   this.local=new CharacterDirector();
   this.local.adopt(this.current);
   this.tick=null;
  }else if(!state.boombox&&this.local){
   this.local=null;
   this.tick=null;
  }
  const changedMotion=this.wasReduced!==reduced||last?.sharedBoombox!==state.sharedBoombox;
  const gap=this.tick===null||target<this.tick||target-this.tick>1000;
  const rebuild=!this.local&&(gap||changedMotion||modeChanged||layoutChanged||anchor!==this.anchor);
  this.wasReduced=reduced;

  if(reduced||this.local&&(gap||changedMotion)){
   this.tick=target;
   this.current=this.director.update(state,target,0,reduced);
   this.previous=this.current;
  }else{
   if(rebuild){
    // Reconstruct the same bounded segment after joining, a clock jump or a
    // public layout change. Every viewer runs the same fixed simulation ticks.
    this.shared=new CharacterDirector(true);
    this.anchor=anchor;
    this.tick=anchor;
    this.current=this.shared.update(state,anchor,0);
    this.previous=this.current;
   }
   if(this.tick===null)this.tick=target;
   while(this.tick<target){
    this.tick+=characterStepMs;
    this.previous=this.current;
    this.current=this.director.update(state,this.tick,characterStepMs/1000);
   }
  }
  this.progress=Math.max(0,Math.min(1,(now-target)/characterStepMs));
  return this.current;
 }
}
