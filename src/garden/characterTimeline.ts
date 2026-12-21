import {CharacterDirector,directionTo,type CharacterPose} from './characters.ts';
import type {GardenState} from '../lib/types';
import {groundPoint} from './world.ts';
import {isActiveFlower} from '../lib/flowers.ts';

export const characterStepMs=80;
const sharedInterval=240_000;
// Longest walk over to a fresh run before they are simply placed there. A cat napping in a house
// behind the north fence needs about 30 s to get round to the middle of the garden.
const handoverMs=40_000;
const handoverPoints=(poses:CharacterPose[],director:CharacterDirector)=>({
 ...Object.fromEntries(poses.map(p=>[p.person,groundPoint(p.x,p.y)])),shontu:director.cat.point,kitten:director.kitten.point});
const sleepingArt=new Set(['belly','curl','side','loaf']);

export class CharacterTimeline {
 private shared:CharacterDirector;
 private readonly precise:boolean;
 constructor(precise=false){this.precise=precise;this.shared=new CharacterDirector(true,precise);}
 private local:CharacterDirector|null=null;
 /** The shared garden, run alongside the local scene while the two walk back into step with it. */
 private shadow:{director:CharacterDirector;tick:number;since:number}|null=null;
 private get director(){return this.local??this.shared;}
 private tick:number|null=null;
 private anchor=NaN;
 private state?:GardenState;
 private layout='';
 private wasReduced=false;
 private peek?:{at:number;art:string;x:number;y:number};
 previous:CharacterPose[]=[];
 current:CharacterPose[]=[];
 progress=1;

 cat(now:number,reduced:boolean){
  const frame=this.director.cat.frame(now,reduced);
  if(!reduced&&this.director.kitten.reaction){
   frame.art=this.director.kitten.reaction;
   frame.direction=directionTo(this.director.cat.point,this.director.kitten.point);
  }
  if(this.peek){
   const elapsed=now-this.peek.at;
   if(elapsed<0||elapsed>=1550||frame.art!==this.peek.art||!this.canPeek(frame)||
    Math.hypot(frame.x-this.peek.x,frame.y-this.peek.y)>1)this.peek=undefined;
   else{
    frame.art+='-peek';
    frame.frame=reduced?1:elapsed<125?0:elapsed<800?1:elapsed<1320?2:3;
   }
  }
  return frame;
 }
 private canPeek(frame:ReturnType<CharacterDirector['cat']['frame']>){
  return !this.state?.angryMode&&!this.state?.noDataMode&&!this.director.cat.reserved&&
   this.director.cat.activity==='nap'&&frame.lift===0&&sleepingArt.has(frame.art);
 }
 shontuIsSleeping(now:number,reduced:boolean){return this.canPeek(this.director.cat.frame(now,reduced));}
 get isPeeking(){return !!this.peek;}
 peekAtShontu(now:number,reduced:boolean){
  const {x,y,art}=this.director.cat.frame(now,reduced);
  if(this.shontuIsSleeping(now,reduced)&&!this.peek)this.peek={at:now,x,y,art};
 }
 shontuContact(now:number){return this.director.cat.contact(now);}
 kittenContact(now:number){return this.director.kitten.contact(now);}
 kitten(now:number,reduced:boolean){return this.director.kitten.frame(now,reduced);}

 pause(){this.tick=null;this.peek=undefined;this.local?.pause();}

 sample(state:GardenState,now:number,reduced:boolean){
  const target=Math.floor(now/characterStepMs)*characterStepMs;
  const block=state.epoch+Math.floor((target-state.epoch)/sharedInterval)*sharedInterval;
  const anchor=Math.floor(block/characterStepMs)*characterStepMs;
  const last=this.state;
  const modeChanged=!!last&&(last.angryMode!==state.angryMode||last.rainbowMode!==state.rainbowMode);
  let layoutChanged=false;
  if(!last||last.decorations!==state.decorations||last.seeds!==state.seeds||this.precise&&last.gifts!==state.gifts){
   const decorations=state.decorations.map(d=>[d.slot,d.placement_u,d.placement_v,d.catalog_id,d.inventory_id,d.facing].join('/')).sort();
   const plants=state.seeds.filter(s=>isActiveFlower(s,target)).map(s=>[s.id,s.spot,s.planted_at,s.watered_at,s.opened_at].join('/')).sort();
   const gifts=this.precise?state.gifts.filter(g=>!g.claimed_at).map(g=>[g.id,g.location]).sort():[];
   const layout=JSON.stringify([decorations,plants,gifts]);
   layoutChanged=layout!==this.layout;this.layout=layout;
  }
  this.state=state;

  // A new shared block, or a decoration moved: rather than jumping both of them to where a fresh
  // run of the shared garden has them, keep this run going and let them walk over to it.
  const flowing=this.tick!==null&&target>=this.tick&&target-this.tick<=1000;
  if(!this.local&&!state.boombox&&!reduced&&flowing&&!modeChanged&&last?.sharedBoombox===state.sharedBoombox&&
   this.wasReduced===reduced&&(anchor!==this.anchor||layoutChanged)){
   this.local=this.shared;
   this.local.cat.cancel();this.local.kitten.cancel();
   this.anchor=anchor;
  }

  if(state.boombox&&!this.local){
   this.local=new CharacterDirector(false,this.precise);
   this.local.adopt(this.current,this.shared);
   this.tick=null;
  }else if(!state.boombox&&this.local&&!this.local.boomboxAway){
   // The local scene lasts until Labib has carried the boombox back into the cottage,
   // then both walk to where the shared garden has them before it takes over.
   if(!this.shadow&&!reduced){
    const director=new CharacterDirector(true,this.precise);
    let tick=anchor,poses=director.update(state,anchor,0);
    while(tick<target){tick+=characterStepMs;poses=director.update(state,tick,characterStepMs/1000);}
    this.shadow={director,tick,since:target};
    this.local.handover=handoverPoints(poses,director);
   }
   if(reduced||this.local.caughtUp()||target-(this.shadow?.since??target)>handoverMs){
    this.local=null;
    this.shadow=null;
    this.tick=null;
   }
  }else if(state.boombox&&this.shadow){
   this.shadow=null;
   if(this.local)this.local.handover=undefined;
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
    this.shared=new CharacterDirector(true,this.precise);
    this.anchor=anchor;
    this.tick=anchor;
    this.current=this.shared.update(state,anchor,0);
    this.previous=this.current;
   }
   if(this.tick===null)this.tick=target;
   while(this.tick<target){
    this.tick+=characterStepMs;
    this.previous=this.current;
    if(this.shadow&&this.local&&this.shadow.tick<this.tick){
     this.shadow.tick=this.tick;
     this.local.handover=handoverPoints(this.shadow.director.update(state,this.tick,characterStepMs/1000),this.shadow.director);
    }
    this.current=this.director.update(state,this.tick,characterStepMs/1000);
   }
  }
  this.progress=Math.max(0,Math.min(1,(now-target)/characterStepMs));
  return this.current;
 }
}
