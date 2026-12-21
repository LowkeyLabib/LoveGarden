import type {Point,WalkingMap} from './characters.ts';
import type {Kitten} from './kitten.ts';
import {advance,route,type Shontu} from './shontu.ts';
import {groundPoint,iso} from './world.ts';

type Site={x:number;y:number};
type Visitor='adult'|'kitten';
type Visit={paths:Partial<Record<Visitor,Point[]>>;deadline:number;wake:number};
// These are the two open-front sleeping pads, outside the solid rear wall.
export const beds={adult:{x:-10,y:16},kitten:{x:12,y:16}};
/**
 * What blocks walking, in garden tiles from the house's anchor: its back walls and roofed middle.
 * The open porch in front stays walkable, so both cats can reach their beds wherever the house is
 * placed. Decorations still keep the whole house clear.
 */
export const catHouseWalls={u:-.4,v:-.4,halfU:1.05,halfV:1.05};
/** The post between the beds. Too thin for the coarse walking map, whose paths only test their corners. */
export const catHousePost={u:.78,v:.78,halfU:.12,halfV:.12};
const firstNapMs=30000;
export class CatHouse{
 private sites:Site[]=[];private next=0;private round=0;private visit?:Visit;
 reset(sites=this.sites){this.sites=sites;this.visit=undefined;this.next=0;}
 has(who:Visitor){return !!this.visit?.paths[who];}
 step(now:number,dt:number,map:WalkingMap,adult:Shontu,kitten:Kitten){
  if(!this.sites.length)return;
  // A fresh run of the garden starts with up to 25 s of both cats walking over from the last one:
  // its first nap waits until then, so they never chase a cat who is already off to a house.
  if(!this.next)this.next=now+firstNapMs;
  if(!this.visit&&now>=this.next){
   this.next=now+4000;
   const visitors:Visitor[]=this.round%4===1?['adult']:this.round%4===3?['kitten']:['adult','kitten'];
   if(visitors.includes('adult')&&adult.reserved||visitors.includes('kitten')&&kitten.lift>0)return;
   const start=iso(kitten.point.u,kitten.point.v);
   const near=(s:Site)=>Math.hypot(start.x-s.x,start.y-s.y);
   for(const site of [...this.sites].sort((a,b)=>near(a)-near(b))){
    const paths:Visit['paths']={};
    for(const who of visitors){
     const bed=beds[who],pet=who==='adult'?adult:kitten;
     const walk=route(map,pet.point,groundPoint(site.x+bed.x,site.y+bed.y));
     if(walk)paths[who]=walk;
    }
    if(visitors.every(w=>paths[w])){
     for(const who of visitors)(who==='adult'?adult:kitten).cancel();
     this.visit={paths,deadline:now+85000,wake:0};this.round++;break;
    }
   }
  }
  const visit=this.visit;if(!visit)return;
  let settled=true;
  for(const who of ['adult','kitten'] as const){
   const path=visit.paths[who];if(!path)continue;
   const pet=who==='adult'?adult:kitten;
   if(!advance(pet,path,dt*(who==='adult'?24:38),map)){this.reset();return;}
   if(path.length){pet.art='walk';settled=false;}
   else{pet.direction=who==='adult'?'se':'sw';pet.art=who==='adult'?'loaf':'curl';}
  }
  if(settled&&!visit.wake)visit.wake=now+24000+(this.round%3)*4000;
  if(visit.wake?now>=visit.wake:now>=visit.deadline){
   this.visit=undefined;this.next=now+52000+(this.round%3)*9000;
  }
 }
}
