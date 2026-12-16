import Phaser from 'phaser';
import atlas from '../garden/objects.json';
import {catHouseArt,catHouseUrl,ferrisWheelArt,objectsUrl,rainbowUrl} from '../garden/gardenArt';
import {swingFrame,swingSheet} from '../garden/swing';
import {songbirdArt} from './gardenMotion';
import type {TouchTargets,WorldView} from './PhaserGarden';
import {fencePosts,gardenBounds,iso,scenery,spots} from '../garden/world';
import {castReview,castReviewStart,environmentReview,previewBoombox,previewDecorations,previewFashion,previewMood} from './preview';
import type {ReviewFacing} from '../garden/castReview';
import type {GardenState} from '../lib/types';
import {worldObjects} from './worldObjects';
import {cottageDoor} from '../garden/characters';
import {PhaserCouple} from './PhaserCouple';
import {preloadLiveCast} from './liveArt';
import {sceneryFoliage,sceneryImage,sceneryProp,preloadScenery,type Sway} from './scenery';
import {Atmosphere} from './atmosphere';
import {CastReviewScene,preloadCastReview} from './castReviewScene';

type Snapshot=()=>{state:GardenState;now:number};
type Image=Phaser.GameObjects.Image;
type FrameName=keyof typeof atlas.frames;
type Drift={image:Image;x:number;y:number;kind:'petal'|'ripple'|'koi'|'firefly'};

export class GardenScene extends Phaser.Scene {
 private placed=new Map<string,Image>();
 private fixedBenches=new Map<string,Image>();
 private atmosphere?:Atmosphere;
 private sway:Sway[]=[];
 private ambient:Drift[]=[];
 private butterflies:{image:Image;x:number;y:number}[]=[];
 private couple?:PhaserCouple;
 private cast?:CastReviewScene;
 private castSelection:{id:string;facing:ReviewFacing}|undefined=castReviewStart||undefined;
 private castRunning=true;
 private rainbow?:Image;
 private weather?:Phaser.GameObjects.Graphics;
 private rainOpacity=0;
 private nextFlash=0;
 private storm=false;
 private motion=window.matchMedia('(prefers-reduced-motion: reduce)');
 /** Canvas pixels per CSS pixel: the garden renders at the screen's own resolution. */
 pixelRatio=1;
 constructor(private snapshot:Snapshot,private view:()=>WorldView|undefined,private fallback:()=>void,private paintTouches:(targets:TouchTargets)=>void){super('garden');}
 preload(){
  this.load.once(Phaser.Loader.Events.FILE_LOAD_ERROR,this.fallback);
  preloadScenery(this);
  if(castReview)preloadCastReview(this,castReview);
  this.load.image('objects',objectsUrl);
  if(!environmentReview&&!castReview)preloadLiveCast(this);
  this.load.image('cat-house',catHouseUrl);
  const wheel={frameWidth:ferrisWheelArt.w,frameHeight:ferrisWheelArt.h};
  this.load.spritesheet('ferris-wheel',ferrisWheelArt.url,wheel);
  this.load.spritesheet('ferris-wheel-lights',ferrisWheelArt.lightsUrl,wheel);
  this.load.spritesheet('garden-swing',swingSheet.url,{frameWidth:swingSheet.w,frameHeight:swingSheet.h});
  this.load.image('rainbow',rainbowUrl);
  this.load.spritesheet('songbird',songbirdArt.url,{frameWidth:songbirdArt.w,frameHeight:songbirdArt.h});
 }
 private sprite(name:FrameName,x:number,y:number,depth:number){
  const f=atlas.frames[name];
  const image=this.add.image(x,y,'objects',name).setOrigin(f.anchorX/f.w,f.anchorY/f.h).setDepth(depth+x*.000001);
  return image;
 }
 create(){
  const texture=this.textures.get('objects');
  for(const [name,f] of Object.entries(atlas.frames))texture.add(name,0,f.x,f.y,f.w,f.h);
  this.textures.generate('petal',{data:['.1.','122','.2.'],palette:{...Phaser.Create.Palettes.ARNE16,1:'#f5c8cb',2:'#da96b1'},pixelWidth:1});
  this.atmosphere=new Atmosphere(this);
  // Rainbow Mode: the arc stands over whatever part of the garden is in view, as if in the sky beyond it.
  this.rainbow=this.add.image(0,0,'rainbow').setOrigin(.5,0).setDepth(1960).setAlpha(.62).setVisible(false);
  this.add.image(gardenBounds.x,gardenBounds.y,'ground').setOrigin(0).setDepth(-2000);
  for(const p of spots)this.add.image(p.x,p.y,'scene-plot').setOrigin(.5,16/30).setDepth(-1000);
  let reviewBench:Image|undefined;
  for(const [i,p] of scenery.entries()){
   const image=sceneryFoliage(this,p.name,p.x,p.y,i,this.sway)??sceneryProp(this,p.name,p.x,p.y,p.y)??
    this.sprite(p.name as FrameName,p.x,p.y,p.y);
   this.atmosphere.attach(image,p.name);
   if(p.name==='bench'){
    this.fixedBenches.set('scenery-'+i,image);
    reviewBench??=image;
   }
   if(p.name==='butterfly-small')this.butterflies.push({image,x:p.x,y:p.y});
   if(p.name==='koi'){
    image.setAlpha(.82);
    this.ambient.push({image,x:p.x,y:p.y,kind:'koi'});
   }
   if(p.name==='cherry')this.drift('petal',p.x+7,p.y-38,p.y+.01);
   if(p.name==='lantern')this.drift('firefly',p.x+16,p.y-18,3100);
  }
  for(const post of fencePosts)sceneryProp(this,post.name,post.x,post.y,post.y+.025);
  for(const [u,v] of [[-4,11],[-2.8,10.5],[-1,11.8],[2.3,10],[3.2,11.5],[4.4,11.5]]){
   const p=iso(u,v);this.drift('ripple',p.x,p.y,-1200);
  }
  if(castReview){
   this.cast=new CastReviewScene(this,castReview,reviewBench);
   if(this.castSelection)this.cast.select(this.castSelection.id,this.castSelection.facing);
   this.cast.play(this.castRunning);
  }else if(!environmentReview)this.couple=new PhaserCouple(this,this.paintTouches,key=>this.placed.get(key)??this.fixedBenches.get(key));
  this.weather=this.add.graphics().setDepth(3000);
  const initial=this.view();
  if(initial)this.setView(initial);
  const {state,now}=this.snapshot();
  this.sync(state,now);
 }
 private drift(kind:'petal'|'firefly'|'ripple',x:number,y:number,depth:number){
  const image=kind==='petal'?this.add.image(x,y,kind).setDepth(depth):sceneryImage(this,kind==='ripple'?'ripple-0':kind,x,y,depth);
  this.ambient.push({kind,x,y,image});
 }
 sync(state:GardenState,now:number){
  if(!this.atmosphere)return;
  if(previewMood)state={...state,angryMode:previewMood==='rain',rainbowMode:previewMood==='rainbow'};
  if(previewDecorations.length&&!state.decorations.some(d=>d.inventory_id===previewDecorations[0].inventory_id))
   state={...state,decorations:[...state.decorations,...previewDecorations]};
  if(previewFashion)state={...state,fashion:previewFashion};
  if(previewBoombox){
   this.boomboxFrom??=now;
   const on=now-this.boomboxFrom<previewBoombox*1000;
   state={...state,boombox:on,musicPlaying:on};
  }
  this.couple?.sync(state,now);
  this.cast?.sync(state,now);
  this.storm=state.angryMode;
  this.atmosphere.sync(state,now,this.castSelection?.id==='stars');
  this.rainbow?.setVisible(state.rainbowMode);
  const keep=new Set<string>();
  for(const p of worldObjects(state,now)){
   // Decorations with art of their own, outside the shared atlas.
   const own=p.name==='cat-house'?catHouseArt:p.name==='ferris-wheel'?ferrisWheelArt:p.name==='garden-swing'?swingSheet:undefined;
   if(!own&&!Object.hasOwn(atlas.frames,p.name))continue;
   keep.add(p.key);
   let image=this.placed.get(p.key);
   if(image&&(image.name!==p.name||image.getData('worldX')!==p.x||image.getData('worldY')!==p.y||image.getData('facing')!==(p.facing??0))){
    this.removePlaced(p.key,image);image=undefined;
   }
   if(!image){
    image=own?this.add.image(p.x,p.y,p.name,own===ferrisWheelArt?0:own===swingSheet?swingFrame(0):undefined)
     .setOrigin(own.anchorX/own.w,own.anchorY/own.h).setScale(own.scale).setDepth(p.depth):
     sceneryProp(this,p.name,p.x,p.y,p.depth,p.facing)??this.sprite(p.name as FrameName,p.x,p.y,p.depth);
    image.setName(p.name).setData({worldX:p.x,worldY:p.y,facing:p.facing??0});
    this.placed.set(p.key,image);
    this.atmosphere.attach(image,p.name);
   }
  }
  for(const [key,image] of this.placed)if(!keep.has(key))this.removePlaced(key,image);
 }
 private removePlaced(key:string,image:Image){
  this.atmosphere?.detach(image);
  image.destroy();this.placed.delete(key);
 }
 setView(view:WorldView){
  if(!this.cameras?.main)return;
  const r=this.pixelRatio,w=Math.round(view.width*r),h=Math.round(view.height*r);
  if(this.scale.width!==w||this.scale.height!==h)this.scale.resize(w,h);
  this.cameras.main.setZoom(view.zoom*r).centerOn(view.x,view.y);
 }
 selectCastClip(id:string,facing:ReviewFacing){
  this.castSelection={id,facing};
  this.cast?.select(id,facing);
  const {state,now}=this.snapshot();
  this.atmosphere?.sync(state,now,id==='stars');
 }
 playCastClip(running:boolean){
  this.castRunning=running;
  this.cast?.play(running);
 }
 private boomboxFrom?:number;
 replayCastClip(){this.cast?.replay();}
 peekAtShontu(){this.couple?.peekAtShontu();}
 update(time:number){
  this.couple?.update(this.motion.matches);
  this.atmosphere?.cutCottageDoor(!!this.couple?.nearDoor,iso(cottageDoor.u,cottageDoor.v));
  this.cast?.update(time,this.motion.matches);
  const g=this.weather;
  if(g&&(this.storm||this.rainOpacity>0)){
   const dt=Math.min(100,this.game.loop.delta);
   this.rainOpacity=Phaser.Math.Clamp(this.rainOpacity+(this.storm?1:-1)*dt/900,0,1);
   // Rain is drawn in CSS pixels, so it looks the same at any screen resolution.
   const cam=this.cameras.main, origin=cam.getWorldPoint(0,0), r=this.pixelRatio, w=cam.width/r,h=cam.height/r;
   g.clear().setPosition(origin.x,origin.y).setScale(r/cam.zoom).setAlpha(this.rainOpacity);
   g.fillStyle(0x3f5270,.24).fillRect(0,0,w,h);
   const t=this.motion.matches?0:time;
   // Two layers of rain, scaled to the screen's area so a phone gets as much as a desktop.
   const far=Math.round(w*h/2300),near=Math.round(w*h/5200);
   g.lineStyle(1,0xb9cfe0,.42);
   g.beginPath();
   for(let i=0;i<far;i++){
    const x=((i*179.71-t*.11)%w+w)%w,y=((i*73.17+t*.42)%(h+20))-10;
    g.moveTo(x,y);g.lineTo(x-4,y+12);
   }
   g.strokePath();
   g.lineStyle(1.5,0xe3eef7,.72);
   g.beginPath();
   for(let i=0;i<near;i++){
    const x=((i*211.37-t*.2)%w+w)%w,y=((i*97.31+t*.78)%(h+30))-15;
    g.moveTo(x,y);g.lineTo(x-7,y+22);
   }
   g.strokePath();
   // Splashes where drops land.
   g.fillStyle(0xe3eef7,.6);
   for(let i=0;i<near/2;i++){
    const cycle=Math.floor(t/260+i*.37),k=(t/260+i*.37)%1;
    const x=((cycle*157.3+i*311.7)%w+w)%w,y=((cycle*91.9+i*203.1)%h+h)%h;
    if(k<.55)g.fillRect(Math.round(x-1-k*4),Math.round(y),1,1).fillRect(Math.round(x+1+k*4),Math.round(y),1,1)
     .fillRect(Math.round(x),Math.round(y-1-k*3),1,1);
   }
   if(!this.storm)this.nextFlash=0;
   else if(!this.nextFlash||time>this.nextFlash+350)this.nextFlash=time+20000+Math.random()*25000;
   else if(time>=this.nextFlash&&!this.motion.matches)g.fillStyle(0xe7eefb,.13*(1-(time-this.nextFlash)/350)).fillRect(0,0,w,h);
  }
  if(this.rainbow?.visible){
   const view=this.cameras.main.worldView;
   this.rainbow.setScale(view.width*.86/550).setPosition(view.centerX,view.y+view.height*.04);
  }
  const cat=this.couple?.wildlife;
  this.butterflies.forEach((b,i)=>{
   const escape=cat?.prey===i?cat.escape:0;
   b.image.setPosition(b.x+Math.round(escape*27),b.y-Math.round(escape*16));
  });
  const reduced=this.motion.matches;
  const t=reduced?0:time*.001;
  const wind=this.atmosphere?.update(time,reduced)??0;
  for(const {image,x,y,amplitude,phase} of this.sway){
   // Each tree bends as the gust front passes it, so a breeze is seen travelling across.
   const blow=this.atmosphere?.gust(x)??wind;
   const gust=reduced?0:Math.sin(t*(.75+blow*.9)+phase)*.6+Math.sin(t*1.37-phase)*.4;
   image.setPosition(x+Math.round(gust*amplitude*(1+blow*2.4)+blow*amplitude*.9),y+Math.round(gust*amplitude*blow*.45));
  }
  for(let i=0;i<this.ambient.length;i++){
   const {image,kind,x,y}=this.ambient[i],phase=t+i*2.27;
   if(kind==='petal'){
    // In a gust the cherry's petals are carried well downwind instead of falling straight.
    const blow=this.atmosphere?.gust(x)??0,fall=(phase%11)/11;
    image.setPosition(Math.round(x+fall*(13+blow*70)+Math.sin(phase)*3),Math.round(y+fall*(27-blow*8))).setAlpha(Math.sin(fall*Math.PI)*.83);
   }else if(kind==='koi'){
    image.setPosition(Math.round(x+Math.sin(phase*.34)*5),Math.round(y+Math.cos(phase*.34)*2));
   }else if(kind==='ripple'){
    // Gusts reach the pond as quicker, brighter rings.
    const blow=this.atmosphere?.gust(x)??wind;
    const progress=(phase*(.28+blow*.5))%2.8;
    image.setFrame('ripple-'+Math.min(5,Math.floor(progress*5))).setAlpha(progress<1.15?(1-progress/1.15)*(.38+blow*.5):0);
   }else{
    image.setPosition(Math.round(x+Math.sin(phase*.7)*4),Math.round(y+Math.cos(phase*.9)*3)).setAlpha((this.atmosphere?.lightLevel??0)*(this.storm?0:.55+.4*Math.sin(phase)));
   }
  }
 }
}
export function mountGarden(host:HTMLDivElement,snapshot:Snapshot,view:()=>WorldView|undefined,fallback:()=>void,paintTouches:(targets:TouchTargets)=>void){
 const scene=new GardenScene(snapshot,view,fallback,paintTouches);
 // Render at device pixels (capped for phones' fill rate) and at the display's own frame rate.
 // The canvas keeps its CSS size through the scale zoom, and the camera zoom is multiplied to match.
 const ratio=scene.pixelRatio=Math.max(1,Math.min(2,window.devicePixelRatio||1));
 const game=new Phaser.Game({type:Phaser.AUTO,parent:host,transparent:true,pixelArt:true,roundPixels:true,
  scale:{mode:Phaser.Scale.NONE,width:Math.max(1,Math.round(host.clientWidth*ratio)),height:Math.max(1,Math.round(host.clientHeight*ratio)),zoom:1/ratio},
  input:{keyboard:false,mouse:false,touch:false,gamepad:false},audio:{noAudio:true},
  banner:false,scene});
 return {scene,destroy:()=>{game.loop.wake();game.destroy(true);}};
}
