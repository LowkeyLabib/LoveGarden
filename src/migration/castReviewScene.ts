import Phaser from 'phaser';
import labib from '../garden-preview/art/labib.png?url';
import mehezad from '../garden-preview/art/mehezad.png?url';
import layout from '../garden-preview/art/layout.json';
import {reviewClips,type CastReview,type ReviewClip,type ReviewFacing} from '../garden/castReview';
import {scenery} from '../garden/world';
import {CastReviewSpace} from '../garden/castReviewSpace';
import type {GardenState} from '../lib/types';
import {sceneryImage} from './scenery';

type Person='labib'|'mehezad';
type Cat='shontu'|'kitten';
type Actor=Person|Cat|'pair';
type Cell={w:number;h:number;ax:number;ay:number};
type SmokePoint=[number,number];
type SmokeFrame=[SmokePoint|null,SmokePoint|null,number];
type Sheet={frame:Cell;anims:Record<string,number[]>;smoke?:Record<string,SmokeFrame[]>};
type ReviewMetadata=Record<'labib-activities'|'mehezad-activities'|Cat,Sheet>;
type Image=Phaser.GameObjects.Image;
type Point={x:number;y:number};
type Pose={actor:Actor;sheet:string;frame:number;point:Point;scale:number;alpha?:number;shadow?:boolean};
type Sample={pose:Pose;bench?:boolean;smoke?:{frames:SmokeFrame[];elapsed:number;duration:number}};
const people=layout.people;
const authored:Record<Person,Sheet>={
 labib:{frame:people.frame,anims:people.labib.anims},
 mehezad:{frame:people.frame,anims:people.mehezad.anims},
};
const side=(person:Person)=>person==='labib'?1:-1;
const humanScale=.82;
const bench=scenery.find(p=>p.name==='bench')!;

const samplePoint=(point:Point,x:number,y:number)=>({x:point.x+x,y:point.y+y});
const wrap=(n:number,m:number)=>((n%m)+m)%m;
const modFrame=(t:number,ms:number,frames:number)=>Math.floor(t/ms)%frames;
const idlePattern=[1400,900,1200,120,600];
const idleFrames=[0,1,0,2,0];
const holdPattern=[700,800,500,120,400];
const lookPattern=[700,700,400,120,500];
const hugPattern=[1100,1000,900,140,1000,1000,140,1200,1000];
const benchClips=new Set(['rain','boombox','shoe-tap','speaker-tilt']);
const catTravelClips=new Set(['walk','run','stalk','pounce','crouch']);
const lawnPadding:Record<string,number>={
 chase:2.8,'cats-play':1.94,'cats-nap':1.27,
 'carry-kitten':1.92,'carry-shontu':1.92,'smoke-scene':1.88,
};
function timedFrame(t:number,hold:number[],frames=idleFrames){
 let at=wrap(t||0,hold.reduce((sum,n)=>sum+n,0));
 for(const [i,ms] of hold.entries()){
  if(at<ms)return frames[i];
  at-=ms;
 }
 return frames[0];
}

export function preloadCastReview(scene:Phaser.Scene,review:CastReview){
 const entries:[Person,string][]=[['labib',labib],['mehezad',mehezad]];
 for(const [name,url] of entries){
  if(review!=='shared'&&name!==review)continue;
  const {w,h}=authored[name].frame;
  scene.load.spritesheet(`review-${name}`,url,{frameWidth:w,frameHeight:h});
 }
 scene.load.json('cast-index','/art/garden/cast/cast.json');
 scene.load.json('contact-index','/art/garden/cast/contact.json');
}

export class CastReviewScene {
 private readonly sprites=new Map<Actor,{image:Image;shadow:Image}>();
 private readonly sheets:Record<string,Sheet>;
 private readonly smoke:Phaser.GameObjects.Graphics;
 private readonly space=new CastReviewSpace();
 private stage:Point|null=null;
 private approach=0;
 private lane=0;
 private strideFactor=1;
 private cycle=0;
 private previousTime?:number;
 private running=true;
 private clip:ReviewClip;
 private facing:ReviewFacing='se';

 constructor(private scene:Phaser.Scene,private actor:CastReview,private benchSprite?:Image){
  this.clip=reviewClips[actor][0];
  this.smoke=scene.add.graphics();
  this.updateStage();
  const generated=scene.cache.json.get('cast-index') as ReviewMetadata;
  const extra=Object.entries(generated).filter(([name])=>actor==='shared'||name===actor||name===`${actor}-activities`);
  const core=Object.entries(authored).filter(([name])=>actor==='shared'||name===actor);
  const contact=scene.cache.json.get('contact-index') as Record<string,Sheet>;
  const contactSheets=Object.entries(contact).filter(([name])=>actor===name||actor==='shared'&&['together','with-cats'].includes(name))
   .map(([name,sheet])=>['contact-'+name,sheet] as const);
  this.sheets=Object.fromEntries([...core,...extra,...contactSheets]);
  for(const [name,meta] of [...extra,...contactSheets]){
   scene.load.spritesheet(`review-${name}`,`/art/garden/cast/${name}.png`,{frameWidth:meta.frame.w,frameHeight:meta.frame.h});
  }
  scene.load.once(Phaser.Loader.Events.COMPLETE,()=>this.render(false));
  scene.load.start();
 }

 select(id:string,facing:ReviewFacing){
  this.clip=reviewClips[this.actor].find(clip=>clip.id===id)??reviewClips[this.actor][0];
  this.facing=facing;
  this.updateStage();
  this.replay();
 }
 sync(state:GardenState,now:number){
  if(this.space.sync(state,now))this.updateStage();
 }
 private updateStage(){
  const {id,duration}=this.clip;
  const cat=this.actor==='shontu'||this.actor==='kitten';
  const catTravel=cat&&catTravelClips.has(id);
  if(catTravel||id==='walk'||id==='hurry'||id==='hands'){
   const requested=catTravel?(id==='pounce'?31:46):id==='hands'?63:duration/1000*(id==='hurry'?47:30)*.8165*humanScale;
   const axis=id==='hands'||this.facing==='se'||this.facing==='nw'?'u':'v';
   const pass=this.space.pass(requested,axis,catTravel?.74:id==='hands'?.82:.56);
   this.stage=pass?.point??null;
   this.lane=pass?.length??0;
   this.strideFactor=this.lane/requested;
  }else{
   this.stage=this.space.stage(lawnPadding[id]??1.46);
   this.lane=0;
   this.strideFactor=1;
  }
  this.approach=this.space.benchApproach();
 }
 play(running:boolean){this.running=running;}
 replay(){this.cycle=0;this.previousTime=undefined;this.render(false);}
 update(time:number,reduced:boolean){
  const delta=this.previousTime===undefined?0:Math.min(66,time-this.previousTime);
  this.previousTime=time;
  if(this.running&&!reduced)this.cycle=wrap(this.cycle+delta,this.clip.duration);
  this.render(reduced);
 }

 pose(actor:Actor,anim:string,frame:number,point:Point,extra=false,alpha=1):Sample{
  const human=actor==='labib'||actor==='mehezad';
  const sheet=human&&extra?`${actor}-activities`:actor;
  const frames=this.sheets[sheet].anims[anim];
  return {pose:{actor,sheet,frame:frames[frame%frames.length],point,scale:human||actor==='pair'?humanScale:1,alpha}};
 }

 idle(person:Person,t:number,at:Point,dir=this.facing){
  return this.pose(person,`idle-${dir}`,timedFrame(t,idlePattern),at);
 }

 private render(reduced:boolean){
  if(!Object.keys(this.sheets).every(name=>this.scene.textures.exists(`review-${name}`)))return;
  const still=this.clip.id==='smoke-scene'?.347:this.clip.id==='smoke'?.67:.48;
  const t=reduced?this.clip.duration*still:this.cycle;
  const stage=this.stage;
  const samples=this.actor==='shared'?this.shared(t,stage):this.actor==='shontu'||this.actor==='kitten'
   ?stage?[this.cat(this.actor,this.clip.id,t,stage,this.facing,true)]:[]:this.human(this.actor,t,stage);
  this.smoke.clear();
  this.benchSprite?.setVisible(!samples.some(s=>s.bench));
  const active=new Set<Actor>();
  for(const {pose,smoke} of samples){
   const {actor,sheet,frame,point,scale,alpha=1,shadow=true}=pose;
   active.add(actor);
   let sprites=this.sprites.get(actor);
   if(!sprites){
    sprites={image:this.scene.add.image(0,0,`review-${sheet}`,frame),shadow:sceneryImage(this.scene,'shadow',0,0,-850)};
    this.sprites.set(actor,sprites);
   }
   const pivot=this.sheets[sheet].frame;
   const key=`review-${sheet}`;
   if(sprites.image.texture.key!==key)sprites.image.setTexture(key,frame);
   else if(sprites.image.frame.name!==String(frame))sprites.image.setFrame(frame);
   sprites.image.setOrigin(pivot.ax/pivot.w,pivot.ay/pivot.h).setScale(scale)
    .setPosition(Math.round(point.x),Math.round(point.y)).setDepth(point.y+.2).setAlpha(alpha).setVisible(true);
   if(smoke)this.drawSmoke(smoke,point,scale,reduced);
   sprites.shadow.setScale(actor==='pair'?.95:actor==='shontu'||actor==='kitten'?.63:.87)
    .setPosition(Math.round(point.x),Math.round(point.y)).setAlpha(alpha*.56).setVisible(shadow);
  }
  for(const [actor,sprites] of this.sprites){
   if(active.has(actor))continue;
   sprites.image.setVisible(false);
   sprites.shadow.setVisible(false);
  }
 }

 private composite(group:string,name:string,t:number,duration:number,point:Point,onBench=false):Sample{
  const sheet='contact-'+group, meta=this.sheets[sheet], frames=meta.anims[name];
  const progress=Phaser.Math.Clamp(t/duration,0,1);
  const frame=frames[Math.round(progress*(frames.length-1))];
  const smoke=meta.smoke?.[name];
  return {pose:{actor:'pair',sheet,frame,point,scale:humanScale,shadow:!onBench},bench:onBench,
   smoke:smoke?{frames:smoke,elapsed:t,duration}:undefined};
 }

 private drawSmoke({frames,elapsed,duration}:NonNullable<Sample['smoke']>,at:Point,scale:number,reduced:boolean){
  const clock=reduced?elapsed+95:elapsed;
  const g=this.smoke.setPosition(at.x,at.y).setScale(scale).setDepth(at.y+.25);
  const sample=(time:number)=>frames[Math.min(frames.length-1,Math.round(Math.max(0,time)/duration*(frames.length-1)))];
  for(const [source,interval,life] of [[0,115,1370],[1,65,800]] as const){
   const head=Math.floor(clock/interval);
   for(let i=Math.ceil(life/interval);i>=0;i--){
    if(head-i<0)continue;
    const born=(head-i)*interval, age=(clock-born)/life;
    if(age>1)continue;
    const frame=sample(born);
    const point=frame[source];
    if(!point)continue;
    const strength=source===0?1:frame[2];
    const wobble=Math.sin(age*6+(head-i)*1.91);
    const x=Math.round(point[0]+(source===0?-5*age:20*age)+wobble*(.4+age*2));
    const y=Math.round(point[1]-(source===0?14*age:4*age+8*age**2)+wobble*age);
    const radius=source===0?.64+age*1.47:1+age*3.3;
    const alpha=(1-age)*strength*(source===0?.74:.67);
    g.fillStyle(0x8d9e9e,alpha*.45).fillCircle(x,y+.65,radius+.55);
    g.fillStyle(0xe7efe5,alpha).fillCircle(x,y,radius);
   }
  }
 }

 private walk(person:Person,t:number,at:Point,dir:ReviewFacing,hold=false,fast=false){
  const stride=people[person].stride;
  const phase=Math.floor(t/1000*(fast?47:30)/stride*16)%16;
  return this.pose(person,`${hold?'walkhold':'walk'}-${dir}`,phase,at);
 }

 private pass(t:number,center:Point,dir:ReviewFacing,duration:number,distance=49){
  const offset=(t/duration-.5)*distance;
  const sign=dir==='se'||dir==='ne'?1:-1;
  const lower=dir==='se'||dir==='sw'?1:-1;
  return samplePoint(center,offset*sign,offset*.5*lower);
 }

 private human(person:Person,t:number,lawn:Point|null):Sample[]{
  const {id,duration}=this.clip;
  if(id==='seat'||benchClips.has(id))return [this.composite(person,id==='seat'?`seat-${this.facing}`:id,t,duration,bench,true)];
  if(!lawn)return [];
  if(id==='walk'||id==='hurry'){
   const fast=id==='hurry';
   const at=this.pass(t,lawn,this.facing,duration,this.lane);
   return [this.lane?this.walk(person,t*this.strideFactor,at,this.facing,false,fast):this.idle(person,t,at)];
  }
  if(id==='idle')return [this.idle(person,t,lawn)];
  if(id==='turn'){
   if(t<350)return [this.idle(person,t,lawn,'nw')];
   if(t<680)return [this.pose(person,'turn-a',Math.floor((t-350)/110),lawn)];
   if(t<2380)return [this.pose(person,'face',timedFrame(t-680,lookPattern),lawn)];
   if(t<2710)return [this.pose(person,'turn-b',Math.floor((t-2380)/110),lawn)];
   return [this.idle(person,t,lawn,'se')];
  }
  if(id==='smoke'||id==='light')return [this.composite(person,id,t,duration,lawn)];
  return [this.pose(person,id,Math.min(6,Math.floor(t/duration*7)),lawn,true)];
 }

 private cat(actor:Cat,id:string,t:number,at:Point,dir:ReviewFacing='se',solo=false){
  const sheet=this.sheets[actor];
  const moving=solo&&catTravelClips.has(id);
  const requested=`${id}-${dir}`;
  const anim=sheet.anims[requested]&&(!moving||this.lane>0)?requested:`${actor==='kitten'?'idle':'sit'}-${dir}`;
  const phase=modFrame(moving&&this.lane?t*this.strideFactor:t,id==='run'?91:id==='walk'?139:id==='pounce'?145:275,4);
  return this.pose(actor,anim,phase,moving?this.pass(t,at,dir,this.clip.duration,this.lane):at);
 }

 private across(person:Person,u=0,point:Point=bench){
  const v=side(person)*people.gap/2;
  return samplePoint(point,.8165*(u-v)*humanScale,.4082*(u+v)*humanScale);
 }

 private visit(t:number):Sample[]{
  const both=(f:(p:Person)=>Sample)=>[f('labib'),f('mehezad')];
  let ms=t;
  const arrive=this.approach/30*1000;
  if(ms<arrive)return both(p=>this.walk(p,ms,this.across(p,this.approach-ms*.03),'nw',true));
  ms-=arrive;
  if(ms<350)return both(p=>this.idle(p,ms,this.across(p),'nw'));
  ms-=350;
  if(ms<330)return both(p=>this.pose(p,'turn-a',Math.floor(ms/110),this.across(p)));
  ms-=330;
  if(ms<1700)return both(p=>this.pose(p,'face',timedFrame(ms,lookPattern),this.across(p)));
  ms-=1700;
  if(ms<330)return both(p=>this.pose(p,'turn-b',Math.floor(ms/110),this.across(p)));
  ms-=330;
  if(ms<300)return both(p=>this.idle(p,ms,this.across(p),'se'));
  ms-=300;
  if(ms<600)return [this.composite('together','settle',ms,600,bench,true)];
  ms-=600;
  if(ms<1600)return [this.composite('together','settle',1,1,bench,true)];
  ms-=1600;
  if(ms<900)return [this.composite('together','embrace',ms,900,bench,true)];
  ms-=900;
  const linger=hugPattern.reduce((a,b)=>a+b,0);
  if(ms<linger)return [this.composite('together','embrace',1,1,bench,true)];
  ms-=linger;
  if(ms<780)return [this.composite('together','embrace',780-ms,780,bench,true)];
  ms-=780;
  if(ms<900)return [this.composite('together','settle',1,1,bench,true)];
  ms-=900;
  if(ms<550)return [this.composite('together','settle',550-ms,550,bench,true)];
  ms-=550;
  if(ms<1500)return both(p=>this.pose(p,'stand-hold',timedFrame(ms,holdPattern),this.across(p)));
  ms-=1500;
  if(ms<arrive)return both(p=>this.walk(p,ms,this.across(p,ms*.03),'se',true));
  return both(p=>this.idle(p,ms,this.across(p,this.approach),'se'));
 }

 private shared(t:number,lawn:Point|null):Sample[]{
  const {id,duration}=this.clip;
  const both=(f:(p:Person)=>Sample)=>[f('labib'),f('mehezad')];
  if(id==='visit')return this.visit(t);
  if(id==='music'||id==='cuddle')return [this.composite('together',id,t,duration,bench,true)];
  if(id==='lap-shontu'||id==='cuddle-shontu'||id==='couple-shontu')return [this.composite('with-cats',id,t,duration,bench,true)];
  if(!lawn)return [];
  if(id==='hands'){
   const pass=2200;
   const outbound=Math.floor(t/pass)%2===0;
   const phase=t%pass;
   const offset=(phase/pass-.5)*(outbound?1:-1)*this.lane;
   const at=samplePoint(lawn,offset,offset*.5);
   return [this.composite('together',outbound?'hands':'hands-nw',(phase*this.strideFactor)%1050,1050,at)];
  }
  if(id==='chase')return both(p=>{
   const a=t*.00165-(p==='labib'?1.16:0);
   const at=samplePoint(lawn,28*Math.sin(a),12*Math.cos(a));
   const dir:ReviewFacing=Math.cos(a)>0?(Math.sin(a)>0?'ne':'se'):(Math.sin(a)>0?'nw':'sw');
   return this.walk(p,t,at,dir,false,true);
  });
  if(id==='cats-play'||id==='cats-nap'){
   const playing=id==='cats-play';
   const contact=playing?(1-Math.cos(t*Math.PI*2/2700))/2:1;
   return (['shontu','kitten'] as const).map((cat,i)=>{
    const far=(i?1:-1)*(playing?18-11*contact:5.5);
    const at=samplePoint(lawn,far,(i?1:-1)*(playing?6-2*contact:3));
    const action=playing?i===0?(contact<.5?'wiggle':'pounce'):(contact<.5?'crouch':'paw'):'curl';
    return this.cat(cat,action,t,at,i===0?'se':'nw');
   });
  }
  if(id.endsWith('-shontu')||id.endsWith('-kitten')){
   const carry=id.startsWith('carry-');
   const at=carry?this.pass(t,lawn,'se',duration,43):lawn;
   return [this.composite('with-cats',id,carry?t%1160:t,carry?1160:duration,at)];
  }
  return [this.composite('together',id,id==='dance'?t%1950:t,id==='dance'?1950:duration,lawn)];
 }
}
