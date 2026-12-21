import {Shontu,type HumanCatPose} from './shontu.ts';
import {Kitten} from './kitten.ts';
import {CatHouse,catHouseWalls} from './catHouse.ts';
import {LittleMoments,type MomentPose} from './littleMoments.ts';
import {clockState} from '../lib/clock.mjs';
import type {GardenState,Seed} from '../lib/types';
import {iso,groundPoint,scenery,decorationPoint,grid,pondRadius,spots,retiredSpots,decorationRadius,spotById} from './world.ts';
import {isActiveFlower,flowerExpiresAt} from '../lib/flowers.ts';
import {CastReviewSpace} from './castReviewSpace.ts';
import {benchDirection,benchLane,benchSites,bodyOffset,walkFacing,type BenchSite} from './positions.ts';
import {benchScoot,DedicationMoves,PassingWave} from './gardenTouches.ts';
import {swingApproach,swingSeat,swingTogether,swingTogetherMs} from './swing.ts';
export type Person='labib'|'mehezad';
export type Pose='idle'|'walk'|'sit'|'plant'|'water'|'sad'|'smoke';
export type Direction='se'|'sw'|'ne'|'nw';
export type Point={u:number;v:number};
export type Gesture='lookout'|'light'|'smoking'|'surprised'|'hurry'|'scold'|'bonk'|'snatch'|'throw'|'embarrassed';
export type CharacterPose={person:Person;pose:Pose;direction:Direction;frame:number;x:number;y:number;depth:number;hearts:boolean;gesture?:Gesture;gestureTime?:number;boombox?:boolean;away?:boolean;door?:number;idleHeart?:boolean;moment?:MomentPose;catPose?:HumanCatPose;bench?:BenchSite;swing?:BenchSite;swingUntil?:number;standing?:number;smokeHeld?:boolean;smokeContact?:{elapsed:number;flip:boolean};touch?:{pose:'shoe-tap'|'speaker-tilt'|'passing-wave';frame:number}};
type Job={key:string;seedId:string;kind:'plant'|'water';spot:number;time:number};
type Actor={person:Person;point:Point;direction:Direction;pose:Pose;route:Point[];goal:string;queue:Job[];job:Job|null;holdUntil:number;blocked:boolean;retryAt:number;seat?:BenchSite;standUntil?:number};
type Activity={target:Point;goal:string;rest?:Pose;seat?:Point;bench?:BenchSite;speed?:number};
const inverse=groundPoint;
const walkBounds={minU:grid.minU+1,maxU:grid.maxU-1,minV:grid.minV+1,maxV:grid.maxV-1};
const distance=(a:Point,b:Point)=>{const aa=iso(a.u,a.v),bb=iso(b.u,b.v);return Math.hypot(aa.x-bb.x,aa.y-bb.y);};
const between=(a:Point,b:Point,t:number):Point=>({u:a.u+(b.u-a.u)*t,v:a.v+(b.v-a.v)*t});
// Screen length of one tile along an iso axis. Walking is paced in ground distance on this
// scale, so a stroll keeps the same speed and stride in every direction across the screen.
const axisLength=Math.hypot(16,8);
const groundLength=(a:Point,b:Point)=>Math.hypot(b.u-a.u,b.v-a.v)*axisLength;
export {walkFacing};
export function directionTo(a:Point,b:Point):Direction{const aa=iso(a.u,a.v),bb=iso(b.u,b.v);return `${bb.y<aa.y?'n':'s'}${bb.x<aa.x?'w':'e'}`;}
const size=(name:string)=>name==='cottage'?1.7:name==='sign'?1:name==='fountain'?1.1:/oak|pine|willow|cherry|tree/.test(name)?.85:name==='bench'?.65:/bush|hydrangea|rock/.test(name)?.55:.3;
export class WalkingMap{
 private obstacles:{point:Point;halfU:number;halfV:number}[];
 private storm:boolean;
 private walkableCells=new Map<string,boolean>();
 private walkableEdges=new Map<string,boolean>();
 private beds:typeof spots;
 private footprints?:CastReviewSpace;
 get precise(){return !!this.footprints;}
 constructor(decorations:GardenState['decorations'],storm=false,outerMask=0,layout?:{state:GardenState;now:number}){
  if(layout){this.footprints=new CastReviewSpace();this.footprints.sync(layout.state,layout.now);}
  this.beds=outerMask?[...spots,...retiredSpots.filter((_,i)=>outerMask&(1<<i))]:spots;
  this.storm=storm;
  const square=(point:Point,r:number)=>({point,halfU:r,halfV:r});
  this.obstacles=[
   ...scenery.filter(s=>/oak|pine|willow|cherry|cottage|sign|bench|bush|hydrangea|rock/.test(s.name)).map(s=>square(inverse(s.x,s.y),size(s.name))),
   ...decorations.flatMap(d=>{
    const p=decorationPoint(d);if(!p)return [];
    if(d.catalog_id==='cat-house'){const {u,v,halfU,halfV}=catHouseWalls;return [{point:{u:p.u+u,v:p.v+v},halfU,halfV}];}
    return [square(p,decorationRadius(d.catalog_id)||size(d.catalog_id))];
   }),
  ];
 }
 canWalk(p:Point){
  if(p.u<walkBounds.minU||p.u>walkBounds.maxU||p.v<walkBounds.minV||p.v>walkBounds.maxV)return false;
  if(this.footprints)return this.footprints.clear(iso(p.u,p.v),.32);
  if(this.storm)return true;
  if(pondRadius(p.u,p.v)<1.11)return false;
  if(this.beds.some(spot=>Math.abs(p.u-spot.u)<.8&&Math.abs(p.v-spot.v)<.8))return false;
  return !this.obstacles.some(o=>Math.abs(p.u-o.point.u)<o.halfU&&Math.abs(p.v-o.point.v)<o.halfV);
 }
 canTravel(from:Point,to:Point){
  const steps=Math.max(1,Math.ceil(distance(from,to)/2));
  for(let i=1;i<=steps;i++)if(!this.canWalk(between(from,to,i/steps)))return false;
  return true;
 }
 private nearest(p:Point,connected=false,avoid?:Point):Point|null{
  let best:Point|null=null,score=Infinity;
  const clearance=avoid?Math.min(19,distance(p,avoid)):0;
  const search=(minU:number,maxU:number,minV:number,maxV:number)=>{
   for(let u=minU;u<=maxU;u+=.5)for(let v=minV;v<=maxV;v+=.5){
    const q={u,v},d=distance(q,p);
    if(d<score&&this.cellIsWalkable(q)&&(!connected||this.canTravel(p,q))&&
     (!avoid||distance(q,avoid)>=clearance&&distance(between(p,q,.5),avoid)>=clearance-.01)){best=q;score=d;}
   }
  };
  const u=Math.round(p.u*2)/2,v=Math.round(p.v*2)/2;
  search(Math.max(walkBounds.minU,u-2),Math.min(walkBounds.maxU,u+2),Math.max(walkBounds.minV,v-2),Math.min(walkBounds.maxV,v+2));
  if(score>24)search(walkBounds.minU,walkBounds.maxU,walkBounds.minV,walkBounds.maxV);
  return best;
 }
 private cellIsWalkable(point:Point){
  if(point.u<walkBounds.minU||point.u>walkBounds.maxU||point.v<walkBounds.minV||point.v>walkBounds.maxV)return false;
  const key=`${point.u},${point.v}`;
  const cached=this.walkableCells.get(key);
  if(cached!==undefined)return cached;
  const valid=this.canWalk(point);
  this.walkableCells.set(key,valid);
  return valid;
 }
 private edgeIsWalkable(from:Point,to:Point){
  if(!this.footprints)return true;
  const key=`${from.u+to.u},${from.v+to.v}`;
  const cached=this.walkableEdges.get(key);
  if(cached!==undefined)return cached;
  const clear=this.canTravel(from,to);
  this.walkableEdges.set(key,clear);
  return clear;
 }
 path(from:Point,to:Point,avoid?:Point):Point[]|null{
  const start=this.nearest(from,this.canWalk(from),avoid),end=this.nearest(to);if(!start||!end)return null;
  const clearance=avoid?Math.min(19,distance(start,avoid)):0;
  const key=(p:Point)=>`${p.u},${p.v}`,queue=[start],parents=new Map<string,Point|null>([[key(start),null]]);let found:Point|null=null;
  for(let i=0;i<queue.length;i++){
   const p=queue[i];if(key(p)===key(end)){found=p;break;}
   for(const [du,dv] of [[.5,0],[0,.5],[-.5,0],[0,-.5]]){
    const q={u:p.u+du,v:p.v+dv};
    if(!parents.has(key(q))&&this.cellIsWalkable(q)&&this.edgeIsWalkable(p,q)&&(!avoid||distance(q,avoid)>=clearance)){
     parents.set(key(q),p);queue.push(q);
    }
   }
  }
  if(!found)return null;
  const route:Point[]=[];for(let p:Point|null=found;p;p=parents.get(key(p))??null)route.unshift(p);
  if(distance(from,route[0])<.5)route.shift();
  // Routes end on the exact target when it is reachable, never on a grid cell just past it.
  if(this.footprints&&this.canWalk(to)&&distance(route[route.length-1]??from,to)>.01)route.push(to);
  return this.footprints?this.straighten(from,route,avoid,clearance):route;
 }
 /**
  * The grid search walks in half-tile steps along the two axes, which reads as a staircase with a
  * turn every few steps. Keep only the corners that are needed: from each corner, go straight to
  * the farthest later point that is still a clear, walkable line.
  */
 private straighten(from:Point,route:Point[],avoid:Point|undefined,clearance:number){
  if(route.length<3)return route;
  const clear=(a:Point,b:Point)=>{
   if(!this.canTravel(a,b))return false;
   if(!avoid)return true;
   const steps=Math.max(1,Math.ceil(distance(a,b)/2));
   for(let i=0;i<=steps;i++)if(distance(between(a,b,i/steps),avoid)<clearance)return false;
   return true;
  };
  const start=this.canWalk(from)?from:route[0];
  const out:Point[]=[];
  let anchor=start,i=start===route[0]?1:0;
  if(start===route[0])out.push(route[0]);
  while(i<route.length){
   let j=i;
   while(j+1<route.length&&clear(anchor,route[j+1]))j++;
   out.push(route[j]);anchor=route[j];i=j+1;
  }
  return out;
 }
}
const actor=(person:Person,point:Point):Actor=>({person,point,direction:'se',pose:'idle',route:[],goal:'',queue:[],job:null,holdUntil:0,blocked:false,retryAt:0});
const stroll:Point[]=[{u:5.5,v:4.5},{u:11,v:4.5},{u:17,v:4.5},{u:17,v:12.5},{u:11,v:12.5},{u:5.5,v:12.5}];
const socialKinds=new Set(['garden-swing','picnic-spot','romantic-gazebo','rose-heart-arch','koi-pond']);
const quietSpots=[{u:4.5,v:5.5},{u:5.5,v:8.5},{u:5.5,v:12.5},{u:3,v:3.5}];
const wanderTargets=[
 [{u:19,v:4.5},{u:17,v:11.5},{u:11,v:13},{u:14,v:4.5}],
 [{u:17,v:9.5},{u:5.5,v:8.5},{u:5.5,v:12.5},{u:11,v:4.5}],
];
function hash(value:number){
 const mixed=Math.imul(value^0x6a09e667,0x45d9f3b);
 const scrambled=Math.imul(mixed^(mixed>>>16),0x45d9f3b);
 return (scrambled^(scrambled>>>16))>>>0;
}
const normalGap=28,closeGap=20;
const cycleMs=120_000;
const smokingCooldown=8*60_000;
const sceneDuration=2800;
/** The scenery cottage at (15,2): its door on the south-west face, and the spot on the path just outside it. */
export const cottageDoor:Point={u:15.39,v:2.97};
const cottagePorch:Point={u:15.6,v:4};
const doorStepMs=700,insideMs=2600,doorMs=450;
const unitDoor=(ms:number)=>Math.max(0,Math.min(1,ms/doorMs));
type BoxTrip={kind:'fetch'|'return';stage:'to-door'|'opening'|'entering'|'inside'|'leaving';at:number;from:Point;box:boolean};
type SmokingScene=
 |{kind:'sneak-away';spot:Point;until:number}
 |{kind:'smoking';started:number;until:number}
 |{kind:'caught';detected:number;until:number;arrived:number|null;approach:Point;flip?:boolean}
 |{kind:'embarrassed';started:number;until:number};
type Mark={point:Point;at:number};

/** Arc-length marks preserve the corners of the leader's actual route. */
class WalkingTrail{
 private marks:Mark[];
 constructor(point:Point){this.marks=[{point,at:0}];}
 get end(){return this.marks[this.marks.length-1].at;}
 get start(){return this.marks[0].at;}
 add(point:Point){
  // A short step back (she hesitated, or stepped aside for him) is not part of the way she went:
  // replayed by whoever follows it, it becomes a twitch on the spot. Only the newest few pixels
  // are ever dropped, and the follower always walks at least 20 behind, so his place is untouched.
  while(this.marks.length>2){
   const before=this.marks[this.marks.length-2].point,{point:last,at}=this.marks[this.marks.length-1];
   const back=(last.u-before.u)*(point.u-last.u)+(last.v-before.v)*(point.v-last.v)<0;
   if(!back||at-this.marks[this.marks.length-2].at>6)break;
   this.marks.pop();
  }
  const last=this.marks[this.marks.length-1],length=distance(last.point,point);
  if(length<.001)return;
  this.marks.push({point,at:last.at+length});
  while(this.marks.length>2&&this.marks[1].at<this.end-140)this.marks.shift();
 }
 point(at:number){
  const index=this.marks.findIndex(mark=>mark.at>=at);
  if(index<0)return this.marks[this.marks.length-1].point;
  const end=this.marks[index],start=this.marks[index-1];
  return start?between(start.point,end.point,(at-start.at)/(end.at-start.at)):end.point;
 }
 route(from:number,to:number){
  const corners=this.marks.filter(mark=>mark.at>Math.min(from,to)&&mark.at<Math.max(from,to));
  if(to<from)corners.reverse();
  return [...corners.map(mark=>mark.point),this.point(to)];
 }
}

function advance(a:Actor,seconds:number,speed:number,other?:Point,onStep?:(point:Point)=>void,map?:WalkingMap,gap=17){
 // `remaining` is a walking budget; `moved` is returned in screen length, which trails are measured in.
 let remaining=seconds*speed,moved=0;
 while(a.route.length&&remaining>0){
  const next=a.route[0],length=distance(a.point,next);
  const scale=map?.precise&&length>.001?length/groundLength(a.point,next):1;
  const step=Math.min(remaining*scale,length);
  const point=step>=length?next:between(a.point,next,step/length);
  // A standing character yields space. Routes still progress if the pair starts close.
  if(other&&distance(point,other)<gap&&distance(point,other)<distance(a.point,other)-.001)break;
  if(map&&!map.canTravel(a.point,point)){a.route=[];a.blocked=true;break;}
  if(length>.01)a.direction=map?.precise?walkFacing(a.direction,a.point,next):directionTo(a.point,next);
  a.point=point;onStep?.(point);moved+=step;remaining-=step/scale;
  if(step>=length)a.route.shift();
 }
 return moved;
}
/** Cosmetic actors: observe successful public changes, never call game mutations. */
export class CharacterDirector{
 private labib=actor('labib',{u:5.5,v:6.5});
 private mehezad=actor('mehezad',{u:17,v:9.5});
 private actors=[this.labib,this.mehezad];
 private trail=new WalkingTrail(this.mehezad.point);
 private followingAt:number|null=null;
 private followSpeed=0;
 private followWalking=false;
 private followStill=0;
 private joinAt:number|null=null;
 private retryFollowAt=0;
 private stoppedAt=0;
 private viewedMs=0;
 private lastNow:number|null=null;
 private nextSmokeAt=0;
 private smokeBlock:number|null=null;
 readonly cat=new Shontu();
 readonly kitten=new Kitten();
 private catHouse=new CatHouse();
 private restSites:{x:number;y:number}[]=[];
 private moments:LittleMoments;
 private scene:SmokingScene|null=null;
 private previousSeeds:Map<string,Seed>|null=null;
 private seeds:Seed[]|null=null;
 private decorations:GardenState['decorations']|null=null;
 private storm=false;
 private map=new WalkingMap([]);
 private outerMask=0;
 private nextOuterExpiry=Infinity;
 private boxStage:'house'|'bench'='house';
 private trip?:BoxTrip;
 /** True while the boombox is out of the cottage: in Labib's hands, on the bench, or on its way back. */
 get boomboxAway(){return !!this.trip||this.boxStage==='bench';}
 /** Where the shared garden has each person right now. After a song both walk there, so the hand-back has no jump. */
 handover?:Partial<Record<Person|'shontu'|'kitten',Point>>;
 private catsThere=false;
 caughtUp(){return !!this.handover&&this.catsThere&&this.actors.every(a=>{const t=this.handover![a.person];return !t||Math.hypot(a.point.u-t.u,a.point.v-t.v)<.3;});}
 private door={open:false,at:-1e9};
 private setDoor(open:boolean,now:number){if(this.door.open!==open)this.door={open,at:now-(1-unitDoor(now-this.door.at))*doorMs};}
 doorOpenness(now:number){const t=unitDoor(now-this.door.at);return this.door.open?t:1-t;}
 /** Labib's walk between the garden and the cottage. Returns true once he is back out on the porch. */
 private stepTrip(a:Actor,trip:BoxTrip,seconds:number,now:number){
  const time=now-trip.at,next=(stage:BoxTrip['stage'])=>{trip.stage=stage;trip.at=now;};
  if(trip.stage==='to-door'){
   this.walk(a,{target:cottagePorch,goal:'boombox-house'},seconds,now);
   // Standing up from the bench takes a moment before the walk has a route.
   const arrived=a.goal==='boombox-house'&&!a.route.length&&(a.blocked||Math.hypot(a.point.u-cottagePorch.u,a.point.v-cottagePorch.v)<1.5);
   if(arrived){trip.from={...a.point};a.pose='idle';a.direction=directionTo(a.point,cottageDoor);this.setDoor(true,now);next('opening');}
   return false;
  }
  a.route=[];a.goal='boombox-house';a.blocked=false;
  if(trip.stage==='opening'){
   a.pose='idle';a.direction=directionTo(trip.from,cottageDoor);
   if(time>=doorMs)next('entering');
   return false;
  }
  if(trip.stage==='inside'){
   a.point={...cottageDoor};a.pose='idle';
   if(time>=insideMs-doorMs)this.setDoor(true,now);
   if(time>=insideMs){trip.box=trip.kind==='fetch';next('leaving');}
   return false;
  }
  const [from,to]=trip.stage==='entering'?[trip.from,cottageDoor]:[cottageDoor,cottagePorch];
  const t=Math.min(1,time/doorStepMs);
  a.point=between(from,to,t);a.pose='walk';a.direction=directionTo(from,to);
  if(t<1)return false;
  this.setDoor(false,now);
  if(trip.stage==='entering'){trip.box=false;next('inside');return false;}
  a.pose='idle';
  return true;
 }
 private dedicationMoves=new DedicationMoves();
 private wave=new PassingWave(now=>hash(Math.floor(now/80))/4294967296);
 private rainSmokeAt=0;
 private bench=scenery.find(s=>s.name==='bench')!;
 private benchSite?:BenchSite;
 private gifts?:GardenState['gifts'];

 private readonly shared:boolean;
 private readonly precise:boolean;
 constructor(shared=false,precise=false){this.precise=precise;this.shared=shared;this.moments=new LittleMoments(shared,precise);}

 adopt(poses:CharacterPose[],from?:CharacterDirector){
  if(from){
   this.cat.point={...from.cat.point};this.cat.direction=from.cat.direction;
   this.kitten.point={...from.kitten.point};this.kitten.direction=from.kitten.direction;
  }
  for(const actor of this.actors){
   const pose=poses.find(p=>p.person===actor.person);
   if(pose){actor.point=inverse(pose.x,pose.y);actor.direction=pose.direction;actor.seat=pose.bench??pose.swing;actor.pose=pose.pose;}
  }
  this.resetTrail();
 }

 pause(){
  this.cat.cancel();
  this.kitten.cancel();this.catHouse.reset();
  if(this.moments.active)this.moments.cancel(this.lastNow??0);
  if(this.scene)this.nextSmokeAt=(this.lastNow??0)+smokingCooldown;
  this.scene=null;
  this.lastNow=null;
  this.wave.reset();
  this.resetTrail();
 }

 private resetTrail(){
  this.trail=new WalkingTrail(this.mehezad.point);
  this.followingAt=null;this.joinAt=null;this.retryFollowAt=0;this.stoppedAt=0;
  if(this.labib.goal==='follow'){this.labib.goal='';this.labib.route=[];}
 }

 private readyToLeave(a:Actor,goal:string,now:number){
  if(!this.precise||!a.seat||a.goal===goal)return true;
  a.standUntil??=now+570;
  if(now<a.standUntil)return false;
  a.standUntil=undefined;
  a.seat=undefined;
  return true;
 }

 private walk(a:Actor,activity:Activity,seconds:number,now:number,other?:Point,onStep?:(point:Point)=>void){
  const {target,goal,rest='idle',seat,bench,speed=34}=activity;
  if(!this.readyToLeave(a,goal,now))return 0;
  if(a.goal!==goal){
   a.goal=goal;a.holdUntil=0;a.retryAt=now+500;
   const route=this.map.path(a.point,target);
   a.blocked=route===null;a.route=route??[];
   if(route&&seat&&(!this.precise||this.map.canTravel(route.at(-1)??a.point,seat)))a.route.push(seat);
   else if(seat&&this.precise){a.blocked=true;a.route=[];}
   if(a.blocked&&a.job){a.job=null;a.goal='';}
  }
  // Yielding is for someone walking. A partner already seated on this bench cannot make way,
  // and the bench's footprint keeps the arrival out of her seat, so walk on round her.
  const partner=this.actors.find(actor=>actor!==a);
  const seated=bench&&partner?.pose==='sit'&&partner.seat?.key===bench.key;
  // Bench lanes keep the two seats 14.2 apart, and each approach point 11.4 from the other
  // seat, so the gap near a bench must stay under 11.4 or whoever arrives second is stuck.
  const moved=advance(a,seconds,speed,seated?undefined:other,onStep,this.precise?this.map:undefined,bench?10:17);
  if(moved<.01&&a.route.length&&other&&now>=a.retryAt){
   a.retryAt=now+1200;
   const detour=this.map.path(a.point,target,other);
   if(detour&&(!seat||!this.precise||this.map.canTravel(detour.at(-1)??a.point,seat)))a.route=seat?[...detour,seat]:detour;
  }
  a.pose=moved>.01?'walk':a.route.length||a.blocked||distance(a.point,seat??target)>28?'idle':rest;
  if(!a.route.length&&a.job&&!a.blocked){
   const spot=spotById.get(a.job.spot);
   if(spot)a.direction=directionTo(a.point,spot);
   if(!a.holdUntil)a.holdUntil=now+4200;
   if(now>=a.holdUntil){a.job=null;a.goal='';a.holdUntil=0;a.pose='idle';}
  }
  a.seat=a.pose==='sit'?bench:undefined;
  if(seat&&a.pose==='sit')a.direction=bench?benchDirection(bench):goal.startsWith('bench-')?'sw':'se';
  if(a.pose==='sad')a.direction='se';
  return moved;
 }

 private follow(seconds:number,now:number,gap:number){
  const a=this.labib,b=this.mehezad;
  if(!this.readyToLeave(a,'follow',now))return;
  if(a.goal!=='follow'){
   a.goal='follow';a.route=[];
   this.followingAt=null;this.joinAt=null;this.retryFollowAt=0;
   this.followSpeed=0;this.followWalking=false;this.followStill=0;
  }
  const targetAt=this.trail.end-gap;
  a.pose='idle';
  if(targetAt<this.trail.start){
   a.direction=directionTo(a.point,b.point);
   return;
  }
  if(this.followingAt!==null&&this.followingAt<this.trail.start)this.followingAt=null;
  if(this.joinAt!==null&&this.joinAt<this.trail.start){this.joinAt=null;a.route=[];}
  if(this.followingAt===null&&this.joinAt===null&&now>=this.retryFollowAt){
   const target=this.trail.point(targetAt);
   if(distance(a.point,target)<.1)this.followingAt=targetAt;
   else{
    const route=this.map.path(a.point,target);
    const end=route?.[route.length-1]??a.point;
    if(route&&this.map.canTravel(end,target)){
     a.route=[...route,target];this.joinAt=targetAt;
    }
    this.retryFollowAt=now+1200;
   }
  }
  if(this.followingAt!==null&&this.precise)this.followPaced(a,b,targetAt,seconds);
  else if(this.followingAt!==null){
   const difference=targetAt-this.followingAt;
   const speed=difference<0?15:difference>14?43:Math.min(34,16+difference*2);
   const step=Math.sign(difference)*Math.min(Math.abs(difference),speed*seconds);
   a.route=Math.abs(step)>.02?this.trail.route(this.followingAt,this.followingAt+step):[];
   const moved=advance(a,seconds,speed,b.point,undefined,this.precise?this.map:undefined);
   this.followingAt+=Math.sign(difference)*moved;
   if(moved>.01){
    a.pose='walk';
    if(difference<0)a.direction=directionTo(a.point,b.point);
   }
  }else if(this.joinAt!==null){
   if(advance(a,seconds,44,b.point,undefined,this.precise?this.map:undefined)>.01)a.pose='walk';
   if(!a.route.length){this.followingAt=this.joinAt;this.joinAt=null;}
   else if(a.pose==='idle'&&now>=this.retryFollowAt){this.joinAt=null;a.route=[];}
  }
  if(a.pose==='idle'&&(!this.precise||this.followStill>=.6))a.direction=directionTo(a.point,b.point);
 }

 /**
  * Pacing for walking behind Mehezad on her trail. He never steps backwards: when he is
  * close behind her he slows and waits, and he only sets off again once she has a few steps' lead.
  * The pace eases up and down instead of jumping between speeds.
  */
 private followPaced(a:Actor,b:Actor,targetAt:number,seconds:number){
  const lead=targetAt-this.followingAt!;
  if(this.followWalking?lead<.75:lead>7)this.followWalking=!this.followWalking;
  const cruise=34+Math.max(0,Math.min(9,(lead-10)*.6));
  const arrive=Math.sqrt(2*95*Math.max(0,lead));
  const want=this.followWalking?Math.min(cruise,arrive):0;
  this.followSpeed=want<this.followSpeed?want:Math.min(want,this.followSpeed+70*seconds);
  const step=Math.min(Math.max(0,lead),this.followSpeed*seconds*2);
  a.route=step>.02?this.trail.route(this.followingAt!,this.followingAt!+step):[];
  const moved=a.route.length?advance(a,seconds,this.followSpeed,b.point,undefined,this.map):0;
  this.followingAt!+=moved;
  if(moved>.01){a.pose='walk';this.followStill=0;}
  else{this.followStill+=seconds;if(this.followWalking&&this.followStill>.3)this.followSpeed=0;}
 }

 private updateSmoking(now:number,cycle:number,phase:number,busy:boolean){
  const a=this.labib,b=this.mehezad;
  const separation=distance(a.point,b.point);
  if(busy&&this.scene?.kind!=='embarrassed'){
   this.scene=null;
   return;
  }
  const scene=this.scene;
  if(!scene){
   // One hashed opportunity per twelve-minute block. Viewers share the
   // slot through the garden epoch, and missed opportunities are never replayed.
   const block=Math.floor(cycle/6),roll=hash(block),slot=block%2===0?2:1+2*(roll%2);
   const start=6+((roll>>>16)%4);
   if((!this.shared&&this.viewedMs<60_000)||now<this.nextSmokeAt||this.smokeBlock===block||
    cycle<0||cycle%6!==slot||phase<start||phase>=14||separation<90)return;
   const spot=quietSpots.filter(p=>this.map.canWalk(p)&&distance(p,b.point)>100&&distance(p,a.point)>14)
    .sort((p,q)=>distance(p,a.point)-distance(q,a.point))[0];
   if(!spot||distance(spot,a.point)>145)return;
   this.smokeBlock=block;this.nextSmokeAt=now+smokingCooldown;
   this.scene={kind:'sneak-away',spot,until:now+7000};
  }else if(scene.kind==='sneak-away'){
   if(now>=scene.until||separation<85)this.scene=null;
   else if(distance(a.point,scene.spot)<12&&!a.route.length){
    this.scene={kind:'smoking',started:now,until:now+18_000};
   }
  }else if(scene.kind==='smoking'){
   if(now>=scene.until)this.scene=null;
   else if(now-scene.started>=2200&&separation<83){
    const here=iso(a.point.u,a.point.v);
    const reach=this.precise?bodyOffset(0,22,-38):{x:21,y:2};
    const approach=[-1,1].map(sign=>({point:inverse(here.x+sign*reach.x,here.y+reach.y),flip:sign<0}))
     .filter(p=>this.map.canWalk(p.point)).sort((p,q)=>distance(p.point,b.point)-distance(q.point,b.point))[0];
    if(approach)this.scene={kind:'caught',detected:now,until:now+6800,arrived:null,approach:approach.point,flip:approach.flip};
   }
  }else if(scene.kind==='caught'){
   if(scene.arrived!==null){
    if(now-scene.arrived>=sceneDuration)this.scene={kind:'embarrassed',started:now,until:now+30_000};
   }else if(this.precise?distance(b.point,scene.approach)<1.8:separation<=29)scene.arrived=now;
   else if(now>=scene.until)this.scene=null;
  }else if(now>=scene.until)this.scene=null;
 }

 private gesture(person:Person,now:number):{gesture?:Gesture;gestureTime?:number;smokeHeld?:boolean}{
  const scene=this.scene;
  if(!scene)return {};
  const labib=person==='labib';
  if(scene.kind==='smoking'&&labib){
   const time=now-scene.started;
   return {gesture:time<1100?'lookout':time<2200?'light':'smoking',gestureTime:time};
  }
  if(scene.kind==='caught'){
   if(scene.arrived===null)return {gesture:labib?'surprised':'hurry',gestureTime:now-scene.detected,smokeHeld:labib&&this.precise};
   const time=now-scene.arrived;
   if(labib)return time<1050?{gesture:'surprised',gestureTime:now-scene.detected}:
    {gesture:'embarrassed',gestureTime:time-1050};
   return {gesture:time<650?'scold':time<1050?'bonk':time<1700?'snatch':'throw',gestureTime:time};
  }
  if(scene.kind==='embarrassed'&&labib&&now-scene.started<3200)return {gesture:'embarrassed',gestureTime:now-scene.started};
  return {};
 }
 update(state:GardenState,now:number,elapsed:number,reduced=false):CharacterPose[]{
  const pair=this.updatePeople(state,now,elapsed,reduced);
  if(!reduced){
   const free=!state.noDataMode&&!state.angryMode&&!state.boombox&&!this.scene&&!this.moments.active&&!this.cat.reserved&&
    !this.actors.some(a=>a.job||a.queue.length);
   this.wave.step(now,pair,free);
   if(!this.catHouse.has('kitten')&&!this.handover)this.kitten.step(now,Math.max(0,Math.min(elapsed,.2)),this.map,pair,this.cat,free);
   if(state.boombox)this.dedicationMoves.step(now,!!state.musicPlaying&&!state.noDataMode,pair);
   else this.dedicationMoves.reset();
  }
  return pair;
 }
 private benchPosition(actor:Actor,other:Actor,box=false){
  const partner=(a:Actor)=>{
   const labib=a===this.labib;
   return {...iso(a.point.u,a.point.v),person:a.person,seated:a.pose==='sit'&&a.goal.startsWith('bench-'),
    approaching:a.goal.startsWith('bench-')&&!a.blocked,seat:{x:this.bench.x+(box?labib?-9:9:labib?-14:7),y:this.bench.y+(box?3:labib?-5:5)}};
  };
  if(this.precise&&actor.seat)return iso(actor.point.u,actor.point.v);
  const first=partner(actor);
  return {x:first.x+benchScoot(first,partner(other)),y:first.y};
 }
 private updatePeople(state:GardenState,now:number,elapsed:number,reduced:boolean):CharacterPose[]{
  if(elapsed>1||this.lastNow!==null&&Math.abs(now-this.lastNow-elapsed*1000)>5000)this.pause();
  const previousTime=this.lastNow;
  this.lastNow=now;
  const seconds=Math.min(.2,Math.max(0,elapsed));
  if(reduced)this.pause();
  else if(!state.angryMode)this.viewedMs+=seconds*1000;
  const previousDecorations=this.decorations;
  const layoutChanged=previousDecorations!==state.decorations&&(!previousDecorations||
   previousDecorations.length!==state.decorations.length||state.decorations.some(next=>
    !previousDecorations.some(old=>old.slot===next.slot&&old.placement_u===next.placement_u&&old.placement_v===next.placement_v&&old.catalog_id===next.catalog_id&&old.inventory_id===next.inventory_id&&old.facing===next.facing)));
  this.decorations=state.decorations;
  let bedsChanged=false;
  if(this.seeds!==state.seeds||now>=this.nextOuterExpiry){
   let mask=0;this.nextOuterExpiry=Infinity;
   for(const seed of state.seeds){
    const index=seed.spot-spots.length;
    if(index<0||index>=retiredSpots.length||!isActiveFlower(seed,now))continue;
    mask|=1<<index;
    if(seed.opened_at)this.nextOuterExpiry=Math.min(this.nextOuterExpiry,flowerExpiresAt(seed)!);
   }
   bedsChanged=mask!==this.outerMask;this.outerMask=mask;
  }
  if(layoutChanged||bedsChanged||this.storm!==state.angryMode||this.precise&&this.gifts!==state.gifts){
   this.gifts=state.gifts;
   if(this.moments.active)this.moments.cancel(now);
   this.cat.cancel();
   this.kitten.cancel();
   this.catHouse.reset(state.decorations.flatMap(d=>{const p=decorationPoint(d);return d.catalog_id==='cat-house'&&p?[p]:[];}));
   this.restSites=state.decorations.flatMap(d=>{const p=decorationPoint(d);return p?[p]:[];});
   const stormChanged=this.storm!==state.angryMode;
   this.storm=state.angryMode;this.map=new WalkingMap(state.decorations,false,this.outerMask,this.precise?{state,now}:undefined);
   if(!this.map.canWalk(this.kitten.point)){
    const exit=this.map.path(this.kitten.point,{u:5.5,v:6.5})?.find(p=>this.map.canWalk(p));
    if(exit)this.kitten.point=exit;
   }
   if(!this.storm&&!this.map.canWalk(this.cat.point)){
    const exit=this.map.path(this.cat.point,{u:5.5,v:7.5})?.find(p=>this.map.canWalk(p));
    if(exit)this.cat.point=exit;
   }
   const placed=[...state.decorations].filter(d=>d.catalog_id==='bench'&&(d.facing??0)===0&&decorationPoint(d)).sort((a,b)=>a.inventory_id.localeCompare(b.inventory_id))[0];
   this.bench=placed?{name:'bench',...decorationPoint(placed)!}:scenery.find(s=>s.name==='bench')!;
   if(this.precise){
    const sites=benchSites(state.decorations);
    this.benchSite=sites.find(site=>this.actors.every(a=>this.map.canWalk(benchLane(site,a.person))&&
     this.map.canTravel(benchLane(site,a.person,12),benchLane(site,a.person))));
    if(this.benchSite)this.bench={name:'bench',...this.benchSite};
    // Layout edits may happen while someone stands in the new footprint.
    for(const a of this.actors)if(!this.map.canWalk(a.point)){
     const safe=this.map.path(a.point,a.point)?.[0];
     if(safe)a.point=safe;
    }
   }
   if(stormChanged){this.pause();this.rainSmokeAt=0;}
   else this.resetTrail();
   for(const a of this.actors){a.goal='';a.route=[];a.seat=undefined;a.standUntil=undefined;if(this.storm){a.queue=[];a.job=null;a.holdUntil=0;}}
  }
  if(this.seeds!==state.seeds){
   const old=this.previousSeeds;this.seeds=state.seeds;this.previousSeeds=new Map(state.seeds.map(s=>[s.id,s]));
   if(old&&!this.shared&&!this.storm&&!reduced)for(const seed of state.seeds){
    if(!isActiveFlower(seed,now))continue;const before=old.get(seed.id);
    const add=(person:Person,kind:Job['kind'],stamp:string)=>{const time=Date.parse(stamp);if(now-time>30_000||now<time-2000)return;const a=this.actors.find(a=>a.person===person)!;a.queue.push({seedId:seed.id,key:`${seed.id}-${kind}-${stamp}`,kind,spot:seed.spot,time});a.queue=a.queue.slice(-4);};
    if(!before)add('labib','plant',seed.planted_at);
    if(seed.watered_at&&before&&!before.watered_at)add('mehezad','water',seed.watered_at);
   }
  }
  if(this.shared&&previousTime!==null&&!this.storm&&!reduced&&!state.boombox){
   for(const seed of state.seeds){
    if(!isActiveFlower(seed,now))continue;
    const tasks=[[this.labib,'plant',seed.planted_at],[this.mehezad,'water',seed.watered_at]] as const;
    for(const [actor,kind,stamp] of tasks){
     if(!stamp)continue;
     const time=Date.parse(stamp);
     if(time>previousTime&&time<=now)actor.queue.push({seedId:seed.id,key:seed.id+'-'+kind,kind,spot:seed.spot,time});
    }
   }
  }
  const cycle=Math.floor((now-state.epoch)/cycleMs),phase=((now-state.epoch)%cycleMs+cycleMs)%cycleMs/1000;
  // One of them asked to swing together: both go and ride that swing for a while.
  const together=this.storm?undefined:swingTogether(state,now);
  // Alternate special visits with the original routine, and rotate through the available venues.
  const visiting=!!together||phase>=76&&cycle>0&&cycle%2!==0&&!this.storm;
  const venues=visiting?state.decorations.filter(d=>socialKinds.has(d.catalog_id)&&decorationPoint(d)).sort((a,b)=>a.slot-b.slot):[];
  const venue=together?.swing??(visiting?venues[Math.floor(cycle/2)%(venues.length+1)]:undefined);
  // When the visit ends: they slow the swing down before then.
  const visitEnds=together?together.at+swingTogetherMs:state.epoch+(cycle+1)*cycleMs;
  const social=visiting||phase>=80;
  const a=this.labib,b=this.mehezad;
  const visible=this.actors;
  // While both cats walk over to where a fresh run of the garden has them, no house nap pulls them away.
  if(!reduced&&this.handover&&!state.boombox&&!this.trip)this.catHouse.reset();
  else if(!reduced){
   const wasNapping=this.catHouse.has('adult');
   this.catHouse.step(now,seconds,this.map,this.cat,this.kitten);
   if(wasNapping&&!this.catHouse.has('adult')&&!this.storm)
    this.cat.begin('wander',now,this.map,this.actors,'labib');
  }
  if(this.handover&&!state.boombox&&!this.trip){
   const step=Math.floor(now/1000);
   for(const actor of visible){
    const target=this.handover[actor.person];
    if(!target)continue;
    const from=iso(actor.point.u,actor.point.v),there=iso(target.u,target.v),moved=this.walk(actor,{target,goal:'handover-'+step,speed:46},seconds,now);
    const left=Math.hypot(there.x-from.x,there.y-from.y);
    if(moved<.01&&left>.5&&left<40){
     // The last few steps can be blocked (she is in the way, or the spot is a bench seat): glide them.
     const p=iso(actor.point.u,actor.point.v),step=Math.min(1,46*seconds/left);
     actor.point=inverse(p.x+(there.x-p.x)*step,p.y+(there.y-p.y)*step);actor.pose='walk';actor.direction=directionTo(actor.point,target);
    }
   }
   const cat=this.handover.shontu,kitten=this.handover.kitten;
   // Both walk over at once: the kitten doesn't wait for Shontu to get there first.
   const catThere=!cat||this.cat.follow(this.map,cat,seconds),kittenThere=!kitten||this.kitten.follow(this.map,kitten,seconds);
   this.catsThere=catThere&&kittenThere;
   return visible.map(actor=>{
    const p=iso(actor.point.u,actor.point.v);
    return {person:actor.person,...p,depth:p.y,pose:actor.pose==='sit'?'idle':actor.pose,direction:actor.direction,frame:actor.pose==='walk'?Math.floor(now/150)%4:0,hearts:false};
   });
  }
  if(state.sharedBoombox||reduced&&(state.boombox||this.storm))return visible.map((actor,index)=>{
   const byPond=this.storm&&!state.boombox&&actor===a;
   const p=byPond?iso(-2,15.8):state.boombox?{x:this.bench.x+(actor===a?-9:9),y:this.bench.y+3}:
    {x:this.bench.x+(actor===a?-14:7),y:this.bench.y+(actor===a?-5:5)};
   if(state.boombox){
    this.boxStage='bench';actor.point=inverse(p.x,p.y);actor.direction='sw';actor.goal='bench-boombox';actor.route=[];actor.blocked=false;
   }
   const bench=byPond?undefined:this.benchSite;
   const seated=bench?iso(benchLane(bench,actor.person).u,benchLane(bench,actor.person).v):p;
   return {person:actor.person,...seated,bench,depth:byPond?p.y:this.bench.y+1+index*.1,pose:'sit',
    direction:byPond?directionTo(inverse(p.x,p.y),{u:-1.7,v:11.15}):bench?benchDirection(bench):'sw',frame:0,hearts:false,boombox:!!state.boombox&&actor===a};
  });
  if(state.boombox&&this.trip?.kind==='return'){
   // The song came back on: keep the boombox if it is still in his hands, else fetch it again from inside.
   if(this.trip.box){this.trip=undefined;this.boxStage='bench';this.setDoor(false,now);}
   else this.trip.kind='fetch';
  }
  if(!state.boombox&&this.trip?.kind==='fetch'){
   if(this.trip.stage==='to-door'||this.trip.stage==='opening'){this.trip=undefined;this.setDoor(false,now);}
   else this.trip.kind='return';
  }
  if(!state.boombox&&!this.trip&&this.boxStage==='bench'){
   this.boxStage='house';
   if(!reduced)this.trip={kind:'return',stage:'to-door',at:now,from:a.point,box:true};
  }
  if(state.boombox&&this.boxStage==='house'&&!this.trip)this.trip={kind:'fetch',stage:'to-door',at:now,from:a.point,box:false};
  if(state.boombox||this.trip){
   const bench=inverse(this.bench.x,this.bench.y);
   const seat=(actor:Actor,offset:number)=>this.walk(actor,this.benchSite?
    {target:benchLane(this.benchSite,actor.person,10),seat:benchLane(this.benchSite,actor.person),bench:this.benchSite,goal:'bench-boombox',rest:'sit'}:{target:{u:bench.u+offset,v:bench.v+1.5},seat:inverse(this.bench.x+offset*18,this.bench.y+3),goal:'bench-boombox',rest:'sit'},seconds,now);
   seat(b,.5);
   const trip=this.trip;
   if(trip&&this.stepTrip(a,trip,seconds,now)){
    this.trip=undefined;
    if(trip.kind==='fetch')this.boxStage='bench';
    else a.goal='';
   }
   if(!this.trip&&state.boombox)seat(a,-.5);
   const door=this.doorOpenness(now);
   if(this.trip||state.boombox)return visible.map((actor,index)=>{
    const away=actor===a&&trip?.stage==='inside';
    // While he gets up from the bench to fetch or return the boombox, he is still drawn on it.
    const fetching=actor===a&&!!this.trip&&actor.pose!=='sit';
    const p=fetching?iso(a.point.u,a.point.v):this.benchPosition(actor,actor===a?b:a,true);
    return {person:actor.person,...p,bench:fetching?undefined:actor.seat,standing:actor.standUntil===undefined?undefined:Math.max(0,(actor.standUntil-now)/570),depth:actor.pose==='sit'&&!fetching?this.bench.y+1+index*.1:p.y,pose:actor.pose,direction:actor.direction,frame:actor.pose==='walk'?Math.floor(now/150)%4:0,hearts:false,
     boombox:actor===a&&(this.trip?this.trip.box:!!state.boombox),away,door:actor===a&&door>0?door:undefined};
   });
  }
  if(reduced&&!this.storm)return visible.map(character=>{
   character.queue=[];character.job=null;character.route=[];character.goal='';
   const p=this.storm?iso(10,10):iso(character.person==='labib'?8.5:9.5,12.5);
   return {person:character.person,pose:this.storm?'sad':'idle',direction:'se',frame:0,...p,depth:p.y,hearts:state.rainbowMode&&!this.storm};
  });
  for(const character of visible){
   const job=character.job;
   if(job&&(now-job.time>45_000||!state.seeds.some(seed=>seed.id===job.seedId&&isActiveFlower(seed,now)))){
    character.job=null;character.goal='';character.holdUntil=0;
   }
   while(!character.job&&character.queue.length){
    const queued=character.queue.shift()!;
    if(now-queued.time<=30_000&&state.seeds.some(seed=>seed.id===queued.seedId&&isActiveFlower(seed,now))){
     character.job=queued;character.goal='';character.holdUntil=0;
    }
   }
  }
  this.updateSmoking(now,cycle,phase,this.storm||social||!!a.job||!!b.job);
  if(together&&this.scene?.kind==='embarrassed')this.scene=null;
  const scene=this.scene;
  const busy=this.storm||!!together||!!scene||!!a.job||!!b.job;
  const wasActive=this.moments.active;
  if(busy&&wasActive)this.moments.cancel(now);
  const shared=busy?null:this.moments.step(now,seconds,!clockState(now,state.epoch).day&&!state.rainbowMode,
   phase>=16&&!social&&!this.cat.reserved,[a,b],this.map,this.bench,this.benchSite);
  if(wasActive!==this.moments.active){
   for(const actor of this.actors){actor.route=[];actor.goal='';}
   this.resetTrail();
  }
  const wasReserved=this.cat.reserved;
  if(!this.storm&&!this.catHouse.has('adult'))this.cat.step(now,seconds,this.map,this.actors,!busy&&!shared&&(wasReserved||phase>=16&&!social),!clockState(now,state.epoch).day,shared?.moment?.kind,this.restSites);
  if(wasReserved!==this.cat.reserved){
   for(const actor of this.actors){actor.goal='';actor.route=[];}
   this.resetTrail();
  }
  if(this.cat.reserved){
   for(const actor of this.actors)if(!this.cat.participates(actor.person)){
    const target=stroll[Math.abs(cycle+Math.floor(phase/13))%stroll.length];
    this.walk(actor,{target,goal:'cat-stroll-'+Math.floor(phase/13)},seconds,now,actor===a?b.point:a.point);
   }
   return this.actors.map(actor=>{
    const p=iso(actor.point.u,actor.point.v);
    return {...p,depth:p.y,person:actor.person,pose:actor.pose,direction:actor.direction,
     catPose:this.cat.humans.get(actor.person),frame:Math.floor(now/240)%4,hearts:state.rainbowMode};
   });
  }
  if(shared)return this.actors.map((actor,i)=>{
   const p=iso(actor.point.u,actor.point.v);
   return {person:actor.person,pose:actor.pose,direction:actor.direction,frame:Math.floor(now/150)%4,
    ...p,bench:shared.bench?this.benchSite:undefined,depth:shared.bench?this.bench.y+1+i*.1:p.y,hearts:state.rainbowMode,moment:shared.moment};
  });
  const paired=(character:Actor):Activity=>{
   const labib=character===a,offset=labib?-.5:.5;
   if(visiting){
    const kind=venue?.catalog_id,bay=venue?decorationPoint(venue):null;
    const goal=together?`swing-${together.at}`:`visit-${cycle}-${venue?.slot??'main-pond'}`;
    if(bay&&kind==='garden-swing'){
     // Up to the open front of the swing, then onto their half of the seat.
     const site={x:bay.x,y:bay.y,key:'decor-'+venue!.inventory_id,facing:0,swing:true};
     const seat=swingSeat[character.person],approach=swingApproach[character.person];
     return {target:{u:bay.u+approach.u,v:bay.v+approach.v},seat:{u:bay.u+seat.u,v:bay.v+seat.v},bench:site,goal,rest:'sit'};
    }
    const seat=bay&&kind==='picnic-spot'?inverse(bay.x+offset*18,bay.y+5):undefined;
    const target=bay?(seat?inverse(bay.x+offset*24,bay.y+24):
     {u:bay.u+offset,v:bay.v+decorationRadius(kind!)+.5}):{u:-2+offset,v:15.8};
    return {target,seat,goal,rest:seat?'sit':'idle'};
   }
   if(this.benchSite)return {target:benchLane(this.benchSite,character.person,12),seat:benchLane(this.benchSite,character.person),
    bench:this.benchSite,goal:`bench-${cycle}`,rest:'sit'};
   const bench=inverse(this.bench.x,this.bench.y);
   if(this.precise)return {target:{u:bench.u+1,v:bench.v+offset},goal:`near-bench-${cycle}`};
   return {target:{u:bench.u+offset,v:bench.v+1.5},
    seat:inverse(this.bench.x+(labib?-14:7),this.bench.y+(labib?-5:5)),goal:`bench-${cycle}`,rest:'sit'};
  };
  const jobActivity=(job:Job):Activity|null=>{
   const spot=spotById.get(job.spot);
   if(!spot)return null;
   const pond='pondSlot' in spot&&spot.pondSlot!==null?state.decorations.find(d=>d.slot===spot.pondSlot):null;
   const bay=pond?decorationPoint(pond):null;
   const target=bay?{u:bay.u,v:bay.v+1.5}:{u:spot.u,v:spot.v+('pondSlot' in spot?(spot.v<11.2?-1.8:1.8):1)};
   return {target,goal:job.key,rest:job.kind};
  };
  if(this.storm){
   this.walk(b,paired(b),seconds,now);
   this.walk(a,{target:{u:-2,v:15.8},goal:'rain-pond',rest:'sit'},seconds,now);
   if(b.pose==='sit'&&Math.floor(now/3500)%5===0)b.direction='se';
   if(a.pose==='sit'){
    a.direction=directionTo(a.point,{u:-1.7,v:11.15});
    if(!this.rainSmokeAt||now>=this.rainSmokeAt+12000)this.rainSmokeAt=now+20000+hash(Math.floor(now/80))%20000;
    if(now>=this.rainSmokeAt)a.pose='smoke';
   }
  }
  else{
   const leadSegment=phase>=40?3+Math.floor((phase-40)/13):Math.floor(phase/13);
   const leadTarget=phase>=40?stroll[(leadSegment-3+Math.abs(cycle))%stroll.length]:
    wanderTargets[Math.abs(cycle)%2][leadSegment];
   const record=(p:Point)=>this.trail.add(p);
   const leadJob=b.job&&jobActivity(b.job);
   let leadMoved=0;
   if(leadJob)leadMoved=this.walk(b,leadJob,seconds,now,a.point,record);
   else if(scene?.kind==='caught'){
    if(scene.arrived===null)leadMoved=this.walk(b,{target:scene.approach,goal:'catch-labib',speed:52},seconds,now,a.point,record);
    else{b.pose='idle';b.direction=directionTo(b.point,a.point);}
   }else leadMoved=this.walk(b,social?paired(b):{target:leadTarget,goal:`explore-${cycle}-${leadSegment}-${phase>=40}`},seconds,now,a.point,record);
   if(leadMoved>.05)this.stoppedAt=0;
   else if(!this.stoppedAt)this.stoppedAt=now;

   const labibJob=a.job&&jobActivity(a.job);
   if(labibJob)this.walk(a,labibJob,seconds,now,b.point);
   else if(scene?.kind==='sneak-away')this.walk(a,{target:scene.spot,goal:'sneak-away',speed:38},seconds,now,b.point);
   else if(scene?.kind==='smoking'||scene?.kind==='caught'){
    a.pose='idle';a.route=[];a.goal=scene.kind;
    if(scene.kind==='caught')a.direction=directionTo(a.point,b.point);
   }else if(social)this.walk(a,paired(a),seconds,now,b.point);
   else if(phase<16&&scene?.kind!=='embarrassed'){
    this.walk(a,{target:quietSpots[hash(cycle)%quietSpots.length],goal:`solo-${cycle}`},seconds,now,b.point);
   }else{
    const stopTime=this.stoppedAt?now-this.stoppedAt:0;
    const nearMiss=leadSegment%3===1&&stopTime>200&&stopTime<1200;
    this.follow(seconds,now,scene?.kind==='embarrassed'||nearMiss?closeGap:normalGap);
    const together=a.pose==='idle'&&b.pose==='idle'&&distance(a.point,b.point)<33;
    if(together&&!b.job&&stopTime>350&&stopTime<2500)b.direction=directionTo(b.point,a.point);
   }
  }
  const idleHeart=!this.storm&&!scene&&!a.job&&!b.job&&a.pose==='idle'&&b.pose==='idle'&&
   distance(a.point,b.point)<34&&now-this.stoppedAt>600&&now-this.stoppedAt<1850&&Math.floor(phase/13)%3===2;
  return visible.map((character,index)=>{
   const swing=character.pose==='sit'&&character.seat?.swing?character.seat:undefined;
   const bench=!swing&&character.pose==='sit'&&character.goal.startsWith('bench-');
   const p=bench&&!this.storm?this.benchPosition(character,character===a?b:a):iso(character.point.u,character.point.v);
   const frame=character.pose==='smoke'?Math.floor(now/700)%4:character.pose==='walk'?Math.floor(now/150)%4:
    character.pose==='plant'||character.pose==='water'?Math.floor(now/280)%4:0;
   return {person:character.person,pose:character.pose,direction:character.direction,frame,...p,
    bench:bench?character.seat:undefined,swing,swingUntil:swing?visitEnds:undefined,standing:character.standUntil===undefined?undefined:Math.max(0,(character.standUntil-now)/570),depth:bench?this.bench.y+1+index*.1:p.y,hearts:state.rainbowMode&&!this.storm,
    smokeContact:scene?.kind==='caught'&&scene.arrived!==null&&this.precise?{elapsed:now-scene.arrived,flip:!!scene.flip}:undefined,
    ...this.gesture(character.person,now),idleHeart:idleHeart&&index===0};
  });
 }
}
