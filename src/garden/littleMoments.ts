import {atOffset,benchDirection,benchLane,contactOffsets,facings,bodyOffset,walkFacing,type BenchSite} from './positions.ts';
import {catRows} from './shontu.ts';
import {groundPoint,iso,scenery} from './world.ts';
import type {CharacterPose,Person,Point,WalkingMap} from './characters.ts';

export const activities={
 hands:[15,30,9,100], hug:[4,7,7,140], shoulder:[20,35,4,240], stars:[25,40,4,290],
 flower:[6,10,4,200], chase:[8,15,6,150], hair:[4,6,3,210], dance:[20,35,2,300],
 cuddle:[25,45,2,320], kiss:[3,5,1,420],
} as const; // Minimum/maximum duration, selection weight, individual cooldown (seconds).
export type Moment=keyof typeof activities;
export type MomentPose={kind:Moment;elapsed:number;duration:number;initiator:Person;facing?:CharacterPose['direction']};
export const momentRows=['hands','hug','shoulder','stars','flower','chase','hair','dance','cuddle','kiss','receive-kiss',...catRows] as const;
export const momentRow=(m:MomentPose,person:Person)=>m.kind==='kiss'&&m.initiator!==person?'receive-kiss':m.kind;
export function momentFrame(m:MomentPose){
 const {kind,elapsed:t,duration:d}=m;
 if(t<320||d-t<320)return 0;
 if(kind==='hands'||kind==='chase')return Math.floor(t/(kind==='hands'?165:111))%4;
 if(t<480||d-t<480)return 0;
 if(kind==='flower'||kind==='kiss'||kind==='hair')return Math.min(3,Math.floor(t*4/d));
 return 1+Math.floor(t/(kind==='dance'?490:1050))%3;
}
type XY={x:number;y:number};
type Pair<T>=[T,T];
type Mover={point:Point;direction:CharacterPose['direction'];pose:CharacterPose['pose']};
const screen=(p:Point)=>iso(p.u,p.v);
const gap=(a:XY,b:XY)=>Math.hypot(a.x-b.x,a.y-b.y);
const distance=(a:Point,b:Point)=>gap(screen(a),screen(b));
const ground=(p:XY)=>groundPoint(p.x,p.y);
const shift=(p:XY,x:number,y:number)=>({x:p.x+x,y:p.y+y});
const toward=(a:XY,b:XY):CharacterPose['direction']=>(b.y<a.y?'n':'s')+(b.x<a.x?'w':'e') as CharacterPose['direction'];
const trees=scenery.filter(s=>['oak','willow','cherry'].includes(s.name));
const lawns=[[-3,3],[7,18.5],[12,15],[21,6],[10,-4],[2,21],[-4,17],[16,11.8],[5,8.5]].map(([u,v])=>iso(u,v));
function random(seed:number){
 let value=seed|0;
 return ()=>{value=(Math.imul(value,1664525)+1013904223)|0;return (value>>>0)/4294967296;};
}
export function selectMoment(now:number,night:boolean,last:Moment|null,cooldowns:ReadonlyMap<Moment,number>,roll:number){
 const choices=(Object.keys(activities) as Moment[]).filter(k=>k!==last&&(k!=='stars'||night)&&now>=(cooldowns.get(k)??0));
 const weight=(k:Moment)=>activities[k][2]*(night&&(k==='dance'||k==='cuddle')?2:1);
 let ticket=roll*choices.reduce((sum,k)=>sum+weight(k),0);
 return choices.find(k=>(ticket-=weight(k))<0);
}
function movingTargets(kind:Moment,c:XY,t:number,duration:number):Pair<Point>{
 const phase=t*(kind==='chase'?.00165:.0011),lead=kind==='chase'?.8*(1-t/duration):0;
 const path=(a:number)=>shift(c,29*Math.sin(a),13*Math.cos(a));
 if(kind==='chase'){
  const a=path(phase-lead-1.16),b=path(phase);
  return [ground(a),ground(b)];
 }
 return [ground(shift(path(phase),-10,0)),ground(shift(path(phase),10,1))];
}
type Site={center:XY;points:Pair<Point>;routes:Pair<Point[]>;bench:boolean;seatBench?:BenchSite};
function handsWalk(c:XY,t:number){
 const a=t*.00135;
 const center=shift(c,28*Math.sin(a),13*Math.cos(a));
 const u=28*Math.cos(a)-26*Math.sin(a),v=-28*Math.cos(a)-26*Math.sin(a);
 const angle=Math.atan2(v,u)*180/Math.PI;
 const facing=facings[(Math.round(angle/90)+4)%4];
 const pair=[7.9,-7.9].map(side=>ground(atOffset(center,bodyOffset(side,0,angle)))) as Pair<Point>;
 return {pair,facing};
}
function momentSite(kind:Moment,actors:Pair<Mover>,map:WalkingMap,bench:BenchSite|undefined,duration:number):Site|null{
 const hosts=['labib','mehezad'] as const;
 const mid=shift(screen(actors[0].point),(screen(actors[1].point).x-screen(actors[0].point).x)/2,
  (screen(actors[1].point).y-screen(actors[0].point).y)/2);
 const sitting=kind==='cuddle';
 const centers=sitting?bench?[bench]:[]:[mid,...lawns].sort((a,b)=>gap(a,mid)-gap(b,mid));
 for(const center of centers){
  const moving=kind==='hands'||kind==='chase';
  const track=(t:number)=>kind==='hands'?handsWalk(center,t).pair:movingTargets(kind,center,t,duration);
  const points:Pair<Point>=sitting&&bench?hosts.map(p=>benchLane(bench,p)) as Pair<Point>:
   moving?track(0):contactOffsets(kind).map(offset=>ground(atOffset(center,offset))) as Pair<Point>;
  if(!points.every(p=>map.canWalk(p)))continue;
  if(!sitting&&![[0,0],[17,0],[-17,0],[0,8],[0,-8]].every(([x,y])=>map.canWalk(ground(shift(center,x,y)))))continue;
  if(moving){
   let safe=true,last=points;
   for(let t=120;t<duration;t+=120){
    const next=track(t);
    if(!next.every((p,i)=>map.canTravel(last[i],p))){safe=false;break;}
    last=next;
   }
   if(!safe)continue;
  }
  const routes:Pair<Point[]>=[[],[]];
  let reachable=true;
  for(const i of [0,1] as const){
   const entry=sitting&&bench?benchLane(bench,hosts[i],12):points[i];
   const route=map.path(actors[i].point,entry);
   if(!route||!map.canTravel(route.at(-1)??actors[i].point,entry)||!map.canTravel(entry,points[i])){
    reachable=false;break;
   }
   routes[i]=[...route,entry,...(sitting?[points[i]]:[])];
  }
  if(reachable)return {center,points,routes,bench:sitting,seatBench:sitting?bench:undefined};
 }
 return null;
}

function makeSite(kind:Moment,actors:Pair<Mover>,map:WalkingMap,bench:XY,leader:Person,duration:number):Site|null{
 const origin=screen(actors[leader==='labib'?0:1].point);
 const seated=kind==='shoulder',moving=kind==='chase'||kind==='hands';
 const outside=kind==='stars'||kind==='dance'||moving;
 const centers=seated?[bench]:kind==='cuddle'?trees.map(t=>shift(t,18,13)):
  outside?[...lawns]:[screen(actors[leader==='labib'?1:0].point),...lawns];
 if(outside||kind==='cuddle')centers.sort((a,b)=>gap(a,origin)-gap(b,origin));
 for(const c of centers){
  const space=kind==='hug'||kind==='kiss'||kind==='cuddle'?17:kind==='flower'?25:kind==='hair'?21:18;
  const points:Pair<Point>=moving?movingTargets(kind,c,0,duration):kind==='stars'?
   [ground(shift(c,-3,-7)),ground(shift(c,3,7))]:
   [ground(shift(c,-space/2,seated?-2:-1)),ground(shift(c,space/2,1))];
  if(!seated&&!points.every(p=>map.canWalk(p)))continue;
  if(kind==='stars'||kind==='dance'){
   if(![[-21,0],[21,0],[0,-10],[0,10]].every(([x,y])=>map.canWalk(ground(shift(c,x,y)))))continue;
  }
  if(moving){
   let clear=true;
   for(let t=0;t<duration&&clear;t+=100){
    const pair=movingTargets(kind,c,t,duration);
    clear=pair.every(p=>map.canWalk(p));
   }
   if(!clear)continue;
  }
  const routes:Pair<Point[]>=[[],[]];
  let reachable=true;
  for(const i of [0,1] as const){
   const dest=points[i],entry=seated?ground(shift(screen(dest),-12,16)):dest;
   const route=map.path(actors[i].point,entry);
   if(!route||!map.canTravel(route.at(-1)??actors[i].point,entry)){reachable=false;break;}
   routes[i]=[...route,entry,...(seated?[dest]:[])];
  }
  if(reachable)return {center:c,points,routes,bench:seated};
 }
 return null;
}
/**
 * How someone is getting round their partner on the way to a moment. `side` is the way round
 * they have committed to (0 until they first have to step aside) and `circling` how long, in
 * seconds, they have been near her without reaching the next corner of their route. They may
 * change sides once if the first way round is blocked; after that they wait where they are.
 */
type Steer={side:number;circling:number;turned:boolean};
const steer=():Steer=>({side:0,circling:0,turned:false});
/** Seconds of stepping round a partner before the moment is given up and both carry on with their day. */
export const circlingLimit=2.5;
/** Facing for a step, with the same hysteresis as ordinary walking so tiny sideways moves never flip it. */
const stepFacing=(actor:Mover,from:Point,to:Point)=>walkFacing(actor.direction,from,to);
function approach(actor:Mover,route:Point[],budget:number,other:Mover,map:WalkingMap,seated:boolean,way:Steer,seconds:number){
 actor.pose='idle';
 while(route.length){
  const a=screen(actor.point),neighbor=screen(other.point);
  // Skip grid corners when a clear final approach goes round a seated partner.
  if(route.length>1&&gap(a,neighbor)<48){
   const goal=route[route.length-1],end=screen(goal);
   const dx=end.x-a.x,dy=end.y-a.y;
   const f=Math.max(0,Math.min(1,((neighbor.x-a.x)*dx+(neighbor.y-a.y)*dy)/(dx*dx+dy*dy||1)));
   if(gap(shift(a,dx*f,dy*f),neighbor)>=10&&map.canTravel(actor.point,goal))route.splice(0,route.length-1);
  }
  const dest=route[0],b=screen(dest),length=gap(a,b);
  if(length<.01){route.shift();continue;}
  if(budget<=0)break;
  const t=Math.min(1,budget/length),p={x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};
  if(gap(p,neighbor)<10&&gap(p,neighbor)<gap(a,neighbor)){
   // Step round the partner. Whichever way round looks shorter is chosen once and then kept:
   // re-choosing every step lets someone whose spot is straight behind her rock between the
   // two sides forever, turning left and right on the spot.
   const goal=screen(route[route.length-1]),angle=Math.atan2(a.y-neighbor.y,a.x-neighbor.x);
   const delta=Math.min(.38,budget/11);
   const around=(side:number)=>{
    const theta=angle+side*delta,q=shift(neighbor,Math.cos(theta)*10.8,Math.sin(theta)*10.8);
    return gap(a,q)<=budget+.1&&map.canTravel(actor.point,ground(q))?q:null;
   };
   if(!way.side)way.side=gap(around(1)??a,goal)<=gap(around(-1)??a,goal)&&around(1)?1:-1;
   let q=around(way.side);
   if(!q&&!way.turned&&(q=around(-way.side))){way.side=-way.side;way.turned=true;}
   way.circling+=seconds;
   if(q){const there=ground(q);actor.direction=stepFacing(actor,actor.point,there);actor.point=there;actor.pose='walk';}
   return;
  }
  // Close beside her, a clear step does not end the detour: it can lead straight back to the
  // side just left. Only reaching the next corner of the route does.
  if(gap(a,neighbor)<16)way.circling+=seconds;
  if(!seated&&map.canWalk(actor.point)&&!map.canTravel(actor.point,ground(p)))return;
  const there=ground(p);
  actor.direction=stepFacing(actor,actor.point,there);actor.point=there;actor.pose='walk';
  if(t<1)return;
  Object.assign(way,steer());
  route.shift();budget-=length;
 }
}

type Session={kind:Moment;initiator:Person;duration:number;site:Site;deadline:number;started:number|null;hugAfter:boolean;steer:Pair<Steer>};
/** Cosmetic state only. Routes and timing are local, keyed to the existing garden clock. */
export class LittleMoments{
 private session:Session|null=null;
 private next=0;
 private last:Moment|null=null;
 private cooldowns=new Map<Moment,number>();
 private readonly shared:boolean;
 private readonly precise:boolean;
 constructor(shared=false,precise=false){this.precise=precise;this.shared=shared;}
 get active(){return this.session!==null;}
 private schedule(now:number){this.next=now+45000+random(Math.floor(now/80))()*75000;}
 cancel(now:number){this.session=null;this.schedule(now);}
 begin(kind:Moment,now:number,night:boolean,actors:Pair<Mover>,map:WalkingMap,bench:XY,roll:()=>number,seatBench?:BenchSite){
  if(this.active||kind==='stars'&&!night)return false;
  const [min,max]=activities[kind],duration=(min+(max-min)*roll())*1000;
  const initiator=kind==='flower'||kind==='hair'?'labib':roll()<.5?'labib':'mehezad';
  const site=this.precise?momentSite(kind,actors,map,seatBench,duration):makeSite(kind,actors,map,bench,initiator,duration);
  if(!site)return false;
  this.session={kind,initiator,duration,site,deadline:now+20000,started:null,hugAfter:kind==='chase'&&roll()<.3,steer:[steer(),steer()]};
  return true;
 }
 step(now:number,dt:number,night:boolean,eligible:boolean,actors:Pair<Mover>,map:WalkingMap,bench:XY,seatBench?:BenchSite){
  if(!this.next)this.next=now+(this.shared?22000:80000)+random(Math.floor(now/80))()*(this.shared?16000:40000);
  if(!this.session&&eligible&&now>=this.next){
   this.schedule(now);
   const roll=random(Math.floor(now/80)),kind=selectMoment(now,night,this.last,this.cooldowns,roll());
   if(kind)this.begin(kind,now,night,actors,map,bench,roll,seatBench);
  }
  const s=this.session;if(!s)return null;
  if(s.kind==='stars'&&!night||s.started===null&&now>s.deadline){this.cancel(now);return null;}
  if(s.started===null){
   for(const i of [0,1] as const)approach(actors[i],s.site.routes[i],dt*38,actors[1-i],map,s.site.bench&&!this.precise,s.steer[i],dt);
   // Still circling a partner who is in the way of the spot: give the moment up so both go
   // back to their routine and pick somewhere new, instead of standing pressed behind her.
   if(s.steer.some(w=>w.circling>=circlingLimit)){this.cancel(now);return null;}
   if(s.site.routes.some(r=>r.length))return {bench:false};
   s.started=now;
  }
  const elapsed=now-s.started;
  if(elapsed>=s.duration){
   this.last=s.kind;this.cooldowns.set(s.kind,now+activities[s.kind][3]*1000);
   if(s.hugAfter&&now>=(this.cooldowns.get('hug')??0)&&distance(actors[0].point,actors[1].point)<32){
    const site=this.precise?momentSite('hug',actors,map,seatBench,4300):makeSite('hug',actors,map,bench,s.initiator,4300);
    if(!site){this.cancel(now);return null;}
    s.site=site;s.deadline=now+6000;s.steer=[steer(),steer()];
    s.kind='hug';s.hugAfter=false;s.duration=4300;s.started=null;
    return {bench:false};
   }
   this.cancel(now);return null;
  }
  let facing:CharacterPose['direction']|undefined;
  if(s.kind==='dance'&&!this.precise){
   const beat=elapsed*.0009,turn=Math.sin(beat),angle=turn*1.08;
   for(const i of [0,1] as const){
    const side=i===0?-1:1,p=ground(shift(s.site.center,side*9*Math.cos(angle),side*(1+7*Math.sin(angle))));
    if(!map.canTravel(actors[i].point,p)){this.cancel(now);return null;}
    actors[i].point=p;actors[i].pose='walk';
    actors[i].direction=toward(screen(p),s.site.center);
   }
  }else if(s.kind==='hands'||s.kind==='chase'){
   const fixed=this.precise&&s.kind==='hands';
   const hands=fixed?handsWalk(s.site.center,elapsed):null;
   const t=Math.min(elapsed+80,s.duration);
   const targets=hands?.pair??movingTargets(s.kind,s.site.center,elapsed,s.duration);
   const next=fixed?handsWalk(s.site.center,t).pair:movingTargets(s.kind,s.site.center,t,s.duration);
   facing=hands?.facing;
   for(const i of [0,1] as const){
    if(!map.canTravel(actors[i].point,targets[i])){this.cancel(now);return null;}
    actors[i].point=targets[i];actors[i].direction=toward(screen(targets[i]),screen(next[i]));actors[i].pose='walk';
   }
  }else{
   for(const i of [0,1] as const){
    actors[i].pose=s.site.bench||s.kind==='cuddle'?'sit':'idle';
    actors[i].direction=s.site.seatBench?benchDirection(s.site.seatBench):s.kind==='stars'?'se':i===0?'se':'sw';
   }
  }
  const moment:MomentPose={kind:s.kind,elapsed,duration:s.duration,initiator:s.initiator,facing};
  return {moment,bench:s.site.bench};
 }
}
