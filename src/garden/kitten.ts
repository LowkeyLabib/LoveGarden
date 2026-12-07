import type {CharacterPose,Direction,Person,Point,WalkingMap} from './characters.ts';
import {advance,route,type Shontu} from './shontu.ts';
import {groundPoint,iso} from './world.ts';

export const kittenArt=['idle','walk','run','sit','loaf','side','curl','groom','stretch','crouch','pounce','flick','paw','petted','held'] as const;
type Art=typeof kittenArt[number];
type Activity='play'|'friend'|'rest'|'group'|'shontu'|'explore';
type XY={x:number;y:number};
const screen=(p:Point)=>iso(p.u,p.v);
const gap=(a:XY,b:XY)=>Math.hypot(a.x-b.x,a.y-b.y);
const face=(a:XY,b:XY):Direction=>b.x<a.x?(b.y<a.y?'nw':'sw'):(b.y<a.y?'ne':'se');
const weights: [Activity,number][]=[['play',35],['friend',25],['rest',15],['group',10],['shontu',10],['explore',5]];
export class Kitten{
 point:Point={u:5.5,v:6};direction:Direction='se';art:Art='idle';
 activity:Activity='friend';host:Person='labib';lift=0;
 private seed=0;
 private until=0;private started=0;private nextRoute=0;
 private path:Point[]=[];private destination?:XY;private variant=0;
 private touching=false;private touchedAt=0;
 reaction?:'alert'|'wiggle';
 private roll(){this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0;return this.seed/4294967296;}
 cancel(){this.until=0;this.path=[];this.destination=undefined;this.touching=false;this.reaction=undefined;this.lift=0;this.art='loaf';}
 begin(kind:Activity,now:number,host:Person='labib',variant=this.roll()){
  this.cancel();this.activity=kind;this.host=host;this.variant=variant;this.started=now;
  this.until=now+12000+this.roll()*6500;this.nextRoute=now;
 }
 private seek(target:XY,map:WalkingMap,now:number){
  if(now<this.nextRoute)return;
  this.nextRoute=now+1000;
  if(this.destination&&gap(this.destination,target)<4&&(this.path.length||gap(screen(this.point),target)<4))return;
  this.path=[];
  for(const [dx,dy] of [[0,0],[-13,6],[12,8],[0,-14]]){
   const path=route(map,this.point,groundPoint(target.x+dx,target.y+dy));
   if(path){this.path=path;break;}
  }
  this.destination=target;
 }
 step(now:number,dt:number,map:WalkingMap,pair:CharacterPose[],cat:Shontu,free:boolean){
  if(!pair.length)return;
  if(!this.until){this.seed=(Math.floor(now/80)^0x51a2)>>>0;this.begin('friend',now);}
  if(now>=this.until && this.lift===0){
   let draw=this.roll()*100;
   const kind=weights.find(([,w])=>(draw-=w)<0)?.[0]??'play';
   this.begin(kind,now,this.roll()<.85?'labib':'mehezad');
  }
  const t=(now-this.started)/1000,here=screen(this.point),remaining=this.until-now;
  const host=pair.find(a=>a.person===this.host)??pair[0];
  const adult=screen(cat.point);
  this.reaction=undefined;
  const canTouch=free&&!host.catPose&&!host.gesture&&!host.moment&&!host.boombox&&
   (host.pose==='idle'||(host.pose==='walk'&&this.touching&&this.variant>.65));
  if(this.touching){
   // Contacts decorate the human's current pose. A job or another activity always wins.
   const grip={x:host.x+10,y:host.y+3},to=groundPoint(grip.x,grip.y);
   const holding=this.variant>.65;
   if(!canTouch||gap(here,grip)>12||!map.canTravel(this.point,to)||remaining<=0){
    this.touching=false;this.until=now;
   }else{
    this.point=to;this.direction='sw';
    this.lift=holding?15*Math.min(1,(now-this.touchedAt)/800,remaining/800):0;
    this.art=holding?'held':'petted';
    host.direction=host.pose==='walk'&&host.direction.startsWith('n')?'ne':'se';
    host.catPose=holding?(host.pose==='walk'?'cat-walk':'cat-lift'):'cat-pet';
    host.frame=Math.floor(now/240)%4;return;
   }
  }
  if(this.lift>0){this.lift=Math.max(0,this.lift-dt*25);this.art='held';return;}
  if(this.activity==='rest'){
   this.art=remaining<1100?'stretch':t<3?'groom':this.variant<.33?'loaf':this.variant<.67?'side':'curl';return;
  }
  let target:XY|undefined,speed=36,settled:Art='flick';
  if(this.activity==='friend'){
   target={x:host.x+10,y:host.y+3};
   settled=this.variant<.25?'curl':'sit';
   if(canTouch&&this.variant>.35&&remaining>2200&&gap(here,target)<2){
    this.touching=true;this.touchedAt=now;this.until=Math.min(this.until,now+5800);return;
   }
  }else if(this.activity==='group'){
   const other=pair.find(a=>a!==host)??host;
   const center=gap(host,other)<78?{x:(host.x+other.x)/2,y:Math.max(host.y,other.y)}:host;
   target={x:center.x-12,y:center.y+11};settled=t>7?'loaf':'sit';
  }else if(this.activity==='shontu'){
   target={x:adult.x-17,y:adult.y+4};
   if(gap(target,here)<4){
    this.direction=face(here,adult);
    settled=t>9?'curl':t%4<1?'crouch':'paw';
    if(!cat.reserved&&cat.activity!=='nap'&&this.variant>.35)this.reaction=this.variant>.72?'wiggle':'alert';
   }
  }else{
   const play=this.activity==='play',phase=t%(play?3.3:5.4);
   if(play&&phase<.55){this.art='crouch';return;}
   if(!this.path.length&&now>=this.nextRoute){
    const theta=this.roll()*Math.PI*2,r=play?20+this.roll()*26:18;
    target={x:here.x+Math.cos(theta)*r,y:here.y+Math.sin(theta)*r*.56};
   }
   speed=play?65:20;settled=play?'paw':'flick';
  }
  if(target)this.seek(target,map,now);
  if(!this.path.length){this.art=settled;return;}
  this.art=this.activity==='play'?(t%3.3<1.05?'pounce':'run'):'walk';
  advance(this,this.path,dt*speed,map);
 }
 frame(now:number,still=false){
  const art=still?'loaf':this.art,dir=this.direction,p=screen(this.point);
  const interval=art==='run'||art==='pounce'?95:art==='walk'?145:art==='held'||art==='loaf'?680:245;
  const phase=still?0:Math.floor(now/interval)%4;
  return {...p,y:p.y-(still?0:this.lift),depth:p.y+.25,flip:dir.endsWith('w'),
   cell:kittenArt.indexOf(art)*8+(dir.startsWith('n')?4:0)+phase};
 }
}
