import Phaser from 'phaser';
import {CharacterTimeline} from '../garden/characterTimeline';
import type {CharacterPose,Person} from '../garden/characters';
import {facingAngle,facings,humanScale,bodyOffset,atOffset,type BenchSite} from '../garden/positions';
import type {GardenState} from '../lib/types';
import {groundPoint,iso} from '../garden/world';
import {cottageDoor} from '../garden/characters';
import type {TouchTargets} from './PhaserGarden';
import {Wardrobe,catClip,clipFor,drawCast,drawCastSmoke,drawCycle,walkStride} from './liveArt';
import {swingAngle,swingAngles,swingFrame,swingSettleMs,swingSlowMs,type SwingRide} from '../garden/swing';
const cottageAnchor=iso(15,2),doorScreen=iso(cottageDoor.u,cottageDoor.v);

type Image=Phaser.GameObjects.Image;
type Point={x:number;y:number};
type CastActor=Person|'shontu'|'kitten'|'pair';
const people=['labib','mehezad'] as const;
const midpoint=(a:Point,b:Point)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
const wrap=(time:number,period:number)=>((time%period)+period)%period;
const unit=(time:number,duration:number)=>Math.max(0,Math.min(1,time/duration));
const mix=(from:Point,to:Point,t:number)=>({x:from.x+(to.x-from.x)*t,y:from.y+(to.y-from.y)*t});

export class PhaserCouple {
 private timeline=new CharacterTimeline(true);
 private bodies:Record<CastActor,Image>;
 private benchArt:Image;
 private swingArt:Image;
 /** The swing the two of them are on: since when, and the ride left on its art for the empty seat. */
 private riding?:{key:string;since:number;ride:SwingRide};
 private hiddenSwing?:Image;
 private petal:Image;
 private effects:Phaser.GameObjects.Graphics;
 private doorway:Phaser.GameObjects.Graphics;
 private carry:Phaser.GameObjects.Graphics;
 /** True while someone is at the cottage door, so the night glow of its windows does not paint over them. */
 nearDoor=false;
 private smoke:Phaser.GameObjects.Graphics;
 private wardrobe:Wardrobe;
 private state?:GardenState;
 private serverNow=0;
 private localNow=0;
 private reduced=false;
 private redraw=true;
 private boxReady=false;
 private seatedAt:Partial<Record<Person,{key:string;at:number}>>={};
 private seatedTogetherAt?:number;
 private hiddenBench?:Image;
 private stride:Record<Person,{point?:Point;distance:number}>={labib:{distance:0},mehezad:{distance:0}};
 private catPoints:Partial<Record<'kitten'|'shontu',Point>>={};

 constructor(private scene:Phaser.Scene,private paintTouches:(targets:TouchTargets)=>void,
  private getBench:(key:string)=>Image|undefined){
  const image=()=>scene.add.image(0,0,'__DEFAULT').setVisible(false);
  this.bodies={labib:image(),mehezad:image(),shontu:image(),kitten:image(),pair:image()};
  this.benchArt=image();
  this.swingArt=image();
  this.petal=scene.add.image(0,0,'petal').setVisible(false);
  this.effects=scene.add.graphics();
  this.doorway=scene.add.graphics().setDepth(cottageAnchor.y+.4);
  this.carry=scene.add.graphics();
  this.smoke=scene.add.graphics();
  this.wardrobe=new Wardrobe(scene);
  scene.game.events.on(Phaser.Core.Events.PAUSE,this.pause,this);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>scene.game.events.off(Phaser.Core.Events.PAUSE,this.pause,this));
 }
 get wildlife(){return this.timeline.cat(this.serverNow+performance.now()-this.localNow,this.reduced);}
 peekAtShontu(){
  this.timeline.peekAtShontu(this.serverNow+performance.now()-this.localNow,this.reduced);
  this.redraw=true;
 }
 private pause(){this.timeline.pause();this.redraw=true;}
 sync(state:GardenState,now:number){
  this.state=state;
  this.serverNow=now;
  this.localNow=performance.now();
  this.redraw=true;
  this.wardrobe.sync(state.fashion);
 }
 private cast(actor:CastActor,sheet:string,clip:string,progress:number,point:Point,depth=point.y,flip=false){
  return drawCast(this.bodies[actor],this.wardrobe,sheet,clip,progress,point,depth,flip);
 }
 private drawBench(sheet:string,clip:string,phase:number,bench:BenchSite){
  if(!drawCast(this.benchArt,this.wardrobe,'contact-'+sheet,clip,phase,bench,bench.y+.13))return false;
  const image=this.getBench(bench.key);
  image?.setVisible(false);
  this.hiddenBench=image;
  return true;
 }
 /** The cottage door swings inward on its right-hand hinge, so the leaf narrows toward the hinge and the dark room shows. */
 private drawDoor(openness:number){
  const g=this.doorway.clear();
  if(openness<=0)return;
  const ease=openness<.5?2*openness*openness:1-2*(1-openness)**2;
  const at=(x:number,y:number)=>({x:cottageAnchor.x+(x-81)*.62,y:cottageAnchor.y+(y-143)*.62});
  const frame=[at(57,103),at(75,111.5),at(75,164.5),at(57,156)];
  g.fillStyle(0x24170f,1).fillPoints(frame,true);
  g.fillStyle(0x3d2a1d,1).fillPoints([at(57,146),at(75,154.5),at(75,164.5),at(57,156)],true);
  const angle=ease*Math.PI/2,c=Math.cos(angle),s=Math.sin(angle);
  const dx=-18*c+18*s,dy=-8.5*c-9*s;
  if(dx>=-.5)return;
  const leaf=[at(75+dx,111.5+dy),at(75,111.5),at(75,164.5),at(75+dx,164.5+dy)];
  g.fillStyle(0x8d6141,1).fillPoints(leaf,true);
  g.lineStyle(1,0x6a4630,1);
  for(const f of [1/3,2/3]){const a=at(75+dx*f,111.5+dy*f+1),b=at(75+dx*f,164.5+dy*f-1);g.lineBetween(a.x,a.y,b.x,b.y);}
  const knob=at(75+dx*.82,138+dy*.82);
  g.fillStyle(0xd9b45a,1).fillRect(Math.round(knob.x)-1,Math.round(knob.y),2,2);
 }
 /** Labib holds the boombox in front of him while he walks; walking away from the camera it is mostly hidden by his body. */
 private drawCarry(p:CharacterPose,now:number){
  const away=p.direction.startsWith('n'),right=p.direction.endsWith('e');
  const bob=p.pose==='walk'?Math.floor(now/150)%2:0;
  const x=Math.round(p.x+(right?3:-3)-6),y=Math.round(p.y-24+bob);
  const g=this.carry.setDepth(p.depth+(away?-.05:.05));
  g.fillStyle(0x1f2226,1).fillRect(x-1,y-1,14,9);
  g.fillStyle(0x52575f,1).fillRect(x,y,12,7);
  g.fillStyle(0x2b2e33,1).fillRect(x+3,y-3,6,1).fillRect(x+3,y-3,1,3).fillRect(x+8,y-3,1,3);
  g.fillStyle(0x9aa1aa,1).fillRect(x+1,y+2,3,3).fillRect(x+8,y+2,3,3);
  g.fillStyle(0x2b2e33,1).fillRect(x+2,y+3,1,1).fillRect(x+9,y+3,1,1);
  g.fillStyle(0xe7c16a,1).fillRect(x+5,y+1,2,1);
  g.fillStyle(0xc9ced4,1).fillRect(x+5,y+3,2,2);
 }
 private human(p:CharacterPose,t:number,reduced:boolean){
  const {person,direction:dir}=p;
  const image=this.bodies[person];
  const extras=person+'-activities';
  if(p.gesture==='smoking'||p.gesture==='light'||p.pose==='smoke'||p.smokeHeld){
   const name=p.gesture==='light'?'light':'smoke';
   const sheet=dir==='se'?'contact-labib':'contact-live-smoke';
   const clip=name+(dir==='se'?'':'-'+dir);
   const duration=name==='light'?1100:3200;
   const elapsed=p.pose==='smoke'||p.smokeHeld?t:(p.gestureTime??0)-(name==='light'?1100:2200);
   const phase=p.smokeHeld?.85:name==='smoke'?wrap(elapsed,duration)/duration:unit(elapsed,duration);
   if(this.cast(person,sheet,clip,phase,p,p.depth)){
    drawCastSmoke(this.smoke,sheet,clip,elapsed,duration,p,{dir,loop:name==='smoke',held:p.smokeHeld?phase:undefined});
    return;
   }
  }
  const action=p.touch?.pose==='passing-wave'?'wave':p.touch?.pose??(p.gesture==='hurry'&&p.pose==='walk'?'walk':p.gesture)??p.pose;
  const extra=clipFor(extras,[action]);
  if(extra){
   const duration=action==='plant'||action==='water'?3100:1700;
   const phase=reduced?.5:p.gestureTime!==undefined?unit(p.gestureTime,duration):wrap(t,duration)/duration;
   this.cast(person,extras,action,phase,p,p.depth,dir==='sw'||dir==='nw');
   return;
  }
  if(action==='walk'||p.pose==='walk'){
   const record=this.stride[person];
   // Stride follows ground distance, so the feet keep pace in every direction across the screen.
   const last=record.point??p,from=groundPoint(last.x,last.y),to=groundPoint(p.x,p.y);
   const step=Math.hypot(to.u-from.u,to.v-from.v)*Math.hypot(16,8);
   record.point=p;
   if(step<16)record.distance+=step;
   const phase=Math.floor(record.distance/(walkStride[person]*.76)*16);
   drawCycle(image,this.wardrobe,person,'walk-'+dir,phase,p,p.depth);
   return;
  }
  this.stride[person].point=p;
  const idle=wrap(t+(person==='labib'?0:1380),4600);
  // On the swing they sit together: whoever gets there first waits in front of their half.
  if(p.pose==='sit'&&!p.swing){
   this.cast(person,'contact-live-ground',person+'-'+dir,idle>4360?1:idle>2150?.5:0,p,p.depth);
   return;
  }
  this.cast(person,person,'idle-'+dir,reduced?0:idle>4350?1:idle>2200?.5:0,p,p.depth);
 }

 /** Both of them on the garden swing, baked onto its seat, so they ride it without a gap. They sit
  * down onto it at rest, swing up, slow down before the end of their visit, and get up at rest. */
 private drawSwing(riders:CharacterPose[],now:number,reduced:boolean,adults:Set<Person>){
  const site=riders[0]?.swing;
  const together=riders.length===2&&!!site&&riders[1].swing?.key===site.key;
  const riding=this.riding;
  if(riding&&(!together||riding.key!==site!.key)){
   // Off the swing, planned or not: the empty seat carries on from here and slows down.
   this.getBench(riding.key)?.setData('ride',{...riding.ride,until:Math.min(riding.ride.until,now)});
   this.riding=undefined;
  }
  if(!together||!site)return;
  const image=this.getBench(site.key);
  const since=this.riding?.since??now;
  const standing=riders.some(p=>p.standing!==undefined)?Math.min(...riders.map(p=>p.standing??1)):undefined;
  const planned=Math.min(...riders.map(p=>p.swingUntil??Infinity))-swingSlowMs;
  // Getting up sooner than planned (a flower to see to): the seat slows down from there.
  const ride={from:since+swingSettleMs,until:standing===undefined?planned:Math.min(planned,this.riding?.ride.until??now,now)};
  this.riding={key:site.key,since,ride};
  image?.setData('ride',ride);
  const settle=standing??(reduced?1:unit(now-since,swingSettleMs));
  const clip=settle<1||standing!==undefined?'settle':'ride';
  const progress=clip==='settle'?settle:swingFrame(swingAngle(now,ride,reduced))/(swingAngles.count-1);
  if(!drawCast(this.swingArt,this.wardrobe,'contact-live-swing',clip,progress,site,(image?.depth??site.y)+.01))return;
  image?.setVisible(false);
  this.hiddenSwing=image;
  for(const p of riders)adults.delete(p.person);
 }

 private catPoint(cat:'shontu'|'kitten',at:Point,reduced:boolean){
  const previous=this.catPoints[cat]??at;
  const point=reduced||Math.hypot(previous.x-at.x,previous.y-at.y)>10?at:mix(previous,at,.62);
  this.catPoints[cat]=point;
  return point;
 }

 update(reduced:boolean){
  if(!this.state||reduced&&this.reduced&&!this.redraw&&!this.timeline.isPeeking)return;
  this.reduced=reduced;
  this.redraw=false;
  const state=this.state,now=this.serverNow+performance.now()-this.localNow;
  const poses=this.timeline.sample(state,now,reduced).map(p=>{
   const previous=this.timeline.previous.find(a=>a.person===p.person);
   if(!previous||p.bench||Math.hypot(p.x-previous.x,p.y-previous.y)>13)return p;
   return {...p,...mix(previous,p,this.timeline.progress),depth:previous.depth+(p.depth-previous.depth)*this.timeline.progress};
  });
  const labib=poses.find(p=>p.person==='labib'),mehezad=poses.find(p=>p.person==='mehezad');
  const both=labib&&mehezad?[labib,mehezad] as const:undefined;
  const adults=new Set(people);
  for(const p of poses)if(p.away)adults.delete(p.person);
  const door=poses.find(p=>p.door)?.door??0;
  this.drawDoor(door);
  this.nearDoor=door>0||poses.some(p=>!p.away&&Math.abs(p.x-doorScreen.x)<26&&p.y>doorScreen.y-6&&p.y<doorScreen.y+24);
  this.carry.clear();
  Object.values(this.bodies).forEach(image=>image.setVisible(false));
  this.benchArt.setVisible(false);
  this.swingArt.setVisible(false);
  this.hiddenBench?.setVisible(true);
  this.hiddenBench=undefined;
  this.hiddenSwing?.setVisible(true);
  this.hiddenSwing=undefined;
  this.smoke.clear();
  this.effects.clear();
  const cat=this.timeline.cat(now,reduced),kitten=this.timeline.kitten(now,reduced);
  const targets:TouchTargets={};
  let hideShontu=false,hideKitten=false;

  if(both){
   const [a,b]=both,center=midpoint(a,b),m=a.moment;
   if(a.smokeContact&&b.smokeContact){
    const flip=a.smokeContact.flip;
    const phase=.495+unit(a.smokeContact.elapsed,2800)*.443;
    if(this.cast('pair','contact-together','smoke-scene',phase,center,center.y+.12,flip)){
     drawCastSmoke(this.smoke,'contact-together','smoke-scene',phase*9700,9700,center,{flip});
     adults.clear();
    }
   }else if(m&&m.kind!=='chase'&&m.kind!=='cuddle'){
    const dir=m.facing??'se';
    const sheet=m.kind==='hands'&&['sw','ne'].includes(dir)?'live-walk':'together';
    const clip=m.kind==='hands'&&dir!=='se'?'hands-'+dir:m.kind;
    const phase=m.kind==='hands'?wrap(m.elapsed,910)/910:m.kind==='dance'?wrap(m.elapsed,1820)/1820:unit(m.elapsed,m.duration);
    if(this.cast('pair','contact-'+sheet,clip,phase,center,center.y+.12))adults.clear();
   }
  }

  const adultContact=!reduced&&this.timeline.shontuContact(now);
  const kittenContact=!reduced&&this.timeline.kittenContact(now);
  if(adultContact&&adults.has(adultContact.host)){
   const {kind,host,elapsed,remaining}=adultContact;
   const p=poses.find(a=>a.person===host);
   if(p?.catPose){
    const carrying=kind==='carry'||kind==='lift';
    const walk=carrying&&p.pose==='walk';
    const dir=walk?p.direction:'se';
    const clip=kind==='couple'?'couple-shontu':(walk?'carry':kind==='carry'?'lift':kind)+'-shontu-'+dir;
    const sheet=kind==='couple'?'live-couple-cat':'live-cats-'+host;
    const at=kind==='couple'&&both?midpoint(...both):p;
    const phase=walk?wrap(elapsed,960)/960:carrying
     ?remaining<1100?.28+.42*unit(remaining,1100):.7*unit(elapsed,1050)
     :kind==='lap'||kind==='cuddle'?wrap(elapsed,2400)/2400:wrap(elapsed,3300)/3300;
    if(this.cast('pair','contact-'+sheet,clip,phase,at,at.y+.18)){
     adults.delete(host);
     if(kind==='couple')adults.clear();
     hideShontu=true;
    }
   }
  }else if(kittenContact&&adults.has(kittenContact.host)){
   const {host,held,elapsed,remaining}=kittenContact;
   const p=poses.find(a=>a.person===host);
   if(p?.catPose){
    const walking=held&&p.pose==='walk';
    const dir=walking?p.direction:'se';
    const lifting=held&&!walking;
    const sheet=lifting?'contact-live-kitten-lift':'contact-live-cats-'+host;
    const clip=lifting?host:(held?'carry':'pet')+'-kitten-'+dir;
    const phase=walking?wrap(elapsed,960)/960:lifting?Math.min(.3+.4*unit(elapsed,900),.28+.42*unit(remaining,900)):
     wrap(elapsed,3000)/3000;
    if(this.cast('pair',sheet,clip,phase,p,p.y+.18)){
     adults.delete(host);
     hideKitten=true;
    }
   }
  }

  this.drawSwing(poses.filter(p=>p.swing&&adults.has(p.person)),now,reduced,adults);
  const seated=poses.filter(p=>p.bench&&adults.has(p.person));
  for(const person of people){
   const site=seated.find(p=>p.person===person)?.bench;
   if(!site)delete this.seatedAt[person];
   else if(this.seatedAt[person]?.key!==site.key+site.facing)this.seatedAt[person]={key:site.key+site.facing,at:now};
  }
  const seat=seated[0]?.bench;
  if(seat&&seated.length===2&&seated[1].bench?.key===seat.key){
   this.seatedTogetherAt??=now;
   const dir=facings[seat.facing]??'se';
   const elapsed=now-this.seatedTogetherAt;
   const dwell=wrap(elapsed,15500);
   const embrace=!!labib?.moment||dwell>2200&&dwell<10300;
   const phase=labib?.moment?Math.min(1,unit(labib.moment.elapsed,1050),unit(labib.moment.duration-labib.moment.elapsed,880)):
    Math.min(1,unit(dwell-2200,950),unit(10300-dwell,930));
   const boombox=seated.some(p=>p.boombox);
   const settle=seated.map(p=>({person:p.person,phase:p.standing??unit(now-(this.seatedAt[p.person]?.at??now),660)}));
   const moving=settle.filter(s=>s.phase<1);
   const one=moving.length===1&&!reduced?moving[0]:undefined;
   const name=moving.length&&!reduced?one?'settle-'+one.person:'settle':boombox?'music':embrace&&!reduced?'embrace':'settle';
   const progress=name==='music'?reduced?.5:wrap(now,2500)/2500:name==='embrace'?phase:
    reduced?1:one?.phase??Math.min(...settle.map(s=>s.phase));
   if(this.drawBench(one?'live-bench-edges':'live-bench',name+'-'+dir,progress,seat))for(const p of seated)adults.delete(p.person);
  }else{
   this.seatedTogetherAt=undefined;
   const p=seated[0];
   if(seat&&p){
    const dir=facings[seat.facing]??'se',elapsed=now-(this.seatedAt[p.person]?.at??now);
    const name=p.boombox?'music-live':state.angryMode&&p.person==='mehezad'?'rain-live':'seat-live';
    const phase=name==='seat-live'?p.standing??(reduced?1:unit(elapsed,660)):reduced?.5:wrap(now,3500)/3500;
    if(this.drawBench('live-'+p.person,name+'-'+dir,phase,seat))adults.delete(p.person);
   }
  }

  for(const p of poses)if(adults.has(p.person)){
   this.human(p,now,reduced);
   if(p.boombox&&!p.bench&&p.pose!=='sit')this.drawCarry(p,now);
  }
  for(const [name,frame,hidden] of [['shontu',cat,hideShontu],['kitten',kitten,hideKitten]] as const){
   const ground={x:frame.x,y:name==='kitten'?frame.y+frame.lift:frame.y};
   const at=this.catPoint(name,ground,reduced);
   if(!hidden)drawCycle(this.bodies[name],this.wardrobe,name,catClip(name,frame.art,frame.direction),frame.frame,
    {x:at.x,y:at.y-frame.lift},frame.depth+.1);
  }
  this.petal.setVisible(!!kitten.petal);
  if(kitten.petal)this.petal.setPosition(Math.round(kitten.petal.x),Math.round(kitten.petal.y)).setAlpha(kitten.petal.opacity).setDepth(kitten.depth+.05);
  if(this.timeline.shontuIsSleeping(now,reduced))targets.shontu={x:cat.x,y:cat.y-8};
  const box=poses.find(p=>p.boombox);
  if(box&&state.musicPlaying){
   const point=box.bench?atOffset(box,bodyOffset(0,9,facingAngle(box.direction))):box;
   const place={x:point.x,y:point.y-12};
   targets.boombox=place;
   const minute=reduced?4:Math.floor(now/150)%12;
   this.effects.setDepth((seat?.y??box.y)+.6).fillStyle(0xffe5a7,1-minute/20)
    .fillRect(place.x+8,place.y-3-minute,3,2).fillRect(place.x+10,place.y-7-minute,1,5);
  }
  if(box&&poses.every(actor=>actor.pose==='sit')&&!this.boxReady){
   this.boxReady=true;
   window.dispatchEvent(new Event('boombox-seated'));
  }
  if(!state.boombox)this.boxReady=false;
  for(const p of poses)if(p.hearts||p.idleHeart){
   const rise=reduced?0:Math.floor(wrap(now+(p.person==='labib'?0:800),1600)/220);
   this.effects.setDepth(Math.max(this.effects.depth,p.depth+.5)).fillStyle(0xeb91ab,.85-rise*.07)
    .fillRect(p.x-3,p.y-47-rise,2,2).fillRect(p.x+1,p.y-47-rise,2,2)
    .fillRect(p.x-3,p.y-46-rise,6,2).fillRect(p.x-2,p.y-44-rise,4,1).fillRect(p.x-1,p.y-43-rise,2,1);
  }
  this.paintTouches(targets);
 }
}
