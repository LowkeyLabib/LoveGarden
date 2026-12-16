import Phaser from 'phaser';
import {gardenBounds,iso} from '../garden/world';
import {gardenWeather,type WeatherKind} from '../garden/weather';
import {clockState} from '../lib/clock.mjs';
import type {GardenState} from '../lib/types';
import {previewLight,previewWeather} from './preview';
import {sceneryImage} from './scenery';
import {FerrisWheel,FountainWater,GardenSwing,HavenButterflies,HouseBirds} from './gardenMotion';

type Image=Phaser.GameObjects.Image;
const lampOffsets:Partial<Record<string,[number,number]>>={
 'fairy-cottage':[10,-23],'glowing-mushrooms':[0,-6],'romantic-gazebo':[0,-30],'moonlit-bridge':[12,-16],
};

/** Rows of a pixel leaf, [x,y,width,height], in four turns as it tumbles. */
const leafShapes=[
 [[1,-2,4,1],[0,-1,7,2],[2,1,3,1]],
 [[1,-3,2,1],[0,-2,3,4],[1,2,2,1]],
 [[0,-1,3,1],[1,0,5,1],[3,1,3,1]],
 [[1,-2,3,1],[0,-1,5,3]],
];

export class Atmosphere {
 private lights=new Map<Image,Image[]>();
 private cottageLit?:Image;
 private cottageCut?:Phaser.Display.Masks.GeometryMask;
 private fountains=new Map<Image,FountainWater>();
 private havens=new Map<Image,HavenButterflies>();
 private birds=new Map<Image,HouseBirds>();
 private wheels=new Map<Image,FerrisWheel>();
 private swings=new Map<Image,GardenSwing>();
 private veil:Phaser.GameObjects.Rectangle;
 private moon:Image;
 private clouds:Image[];
 private overcast:Phaser.GameObjects.Rectangle;
 private mist:Image[];
 private haze:Phaser.GameObjects.Rectangle;
 private dapples:Image[];
 private dew:Image[]=[];
 private leaves:Phaser.GameObjects.Graphics;
 private sparkles:Image[];
 private night=0;
 private dawn=0;
 private weather:{kind:WeatherKind;intensity:number}={kind:'clear',intensity:0};
 private timeOffset=0;
 private mood=false;
 private rain=false;
 private gustFront=-1e9;

 constructor(private scene:Phaser.Scene){
  const b=gardenBounds;
  this.veil=scene.add.rectangle(b.x+b.width/2,b.y+b.height/2,b.width,b.height,0x142447)
   .setDepth(2000);
  const moon=iso(-2.25,11);
  this.moon=scene.add.image(moon.x,moon.y,'scene-moon-reflection').setDepth(-1250).setAlpha(0);
  const haze=scene.textures.createCanvas('scene-haze',96,96)!;
  const gradient=haze.context.createRadialGradient(48,48,0,48,48,47);
  gradient.addColorStop(0,'rgba(255,255,255,.9)');
  gradient.addColorStop(.37,'rgba(255,255,255,.7)');
  gradient.addColorStop(.75,'rgba(255,255,255,.24)');
  gradient.addColorStop(1,'rgba(255,255,255,0)');
  haze.context.fillStyle=gradient;
  haze.context.fillRect(0,0,96,96);
  haze.refresh();
  // Passing clouds: broad, ground-flattened shade that slides over the lawn, props and people.
  // Seven of them, spaced so one or two are always crossing whatever part of the garden is in view.
  this.clouds=[[330,150],[260,118],[300,132],[350,160],[240,110],[310,140],[280,126]].map(([w,h])=>
   scene.add.image(0,0,'scene-haze').setTint(0x5d7290).setBlendMode(Phaser.BlendModes.MULTIPLY)
    .setDisplaySize(w,h).setDepth(1950).setAlpha(0));
  this.overcast=scene.add.rectangle(b.x+b.width/2,b.y+b.height/2,b.width,b.height,0x6d7c88).setDepth(1949).setAlpha(0);
  // Pond mist: a low bank over the water, thickest at its middle, with a few strands on the banks.
  this.mist=[[-5.2,11.5,96],[-3.6,10.9,118],[-1.9,11.6,126],[-.2,10.8,118],[1.5,11.5,124],[3.1,10.9,110],[4.4,11.6,92],
   [-3,12.5,84],[1.9,12.6,90],[-.8,9.9,80]].map(([u,v,w])=>{
   const p=iso(u,v);
   return scene.add.image(p.x,p.y,'scene-haze').setTint(0xf2f7f5).setDisplaySize(w*1.25,w*.4).setDepth(-950).setAlpha(0);
  });
  this.haze=scene.add.rectangle(b.x+b.width/2,b.y+b.height/2,b.width,b.height,0xc8d6d2).setDepth(1948).setAlpha(0);
  // Clear days: warm light falling through the canopy onto the paths.
  this.dapples=[[1.5,4.5],[6,9],[9.5,3],[12,12.5],[15.5,7],[4,14],[17,13]].map(([u,v],i)=>{
   const p=iso(u,v);
   return scene.add.image(p.x,p.y,'scene-haze').setTint(0xfff0bd).setDisplaySize(64+i%3*14,26+i%3*5)
    .setBlendMode(Phaser.BlendModes.ADD).setDepth(-990).setAlpha(0);
  });
  // Breeze: leaves and petals carried across the view on each gust.
  this.leaves=scene.add.graphics().setDepth(1900);
  this.sparkles=[[-4.7,11.1],[-3,10.5],[-2,12],[-.5,11.1],[1.4,10.8],[2.7,11.2],[3.7,12]].map(([u,v])=>{
   const p=iso(u,v);
   return sceneryImage(scene,'sparkle',p.x,p.y,-1240);
  });
 }

 attach(image:Image,name:string){
  const {x,y,scaleX:scale}=image;
  const glow=lampOffsets[name];
  // Morning dew catches the light on low planting.
  if(/bush|hydrangea|flower|fern|grass/.test(name))for(const [dx,dy] of [[-7,-3],[6,-6],[1,1]]){
   const drop=sceneryImage(this.scene,'sparkle',x+dx,y+dy,y+.03,.5).setAlpha(0);
   drop.setData('dew',image);
   this.dew.push(drop);
  }
  if(name==='fountain')this.fountains.set(image,new FountainWater(this.scene,image));
  if(name==='butterfly')this.havens.set(image,new HavenButterflies(this.scene,image));
  if(name==='birdhouse'||name==='garden-birdhouse')this.birds.set(image,new HouseBirds(this.scene,image,name));
  if(name==='ferris-wheel')this.wheels.set(image,new FerrisWheel(this.scene,image));
  if(name==='garden-swing')this.swings.set(image,new GardenSwing(image));
  const lights=name==='lantern'?[
   sceneryImage(this.scene,'lamp-pool',x,y,2400,scale),
   sceneryImage(this.scene,'lamp-halo',x,y-34*scale,2420,scale),
  ]:name==='cottage'?[
   this.cottageLit=sceneryImage(this.scene,'cottage-lit',x,y,2410,scale),
  ]:glow?[
   sceneryImage(this.scene,'lamp-halo',x+glow[0],y+glow[1],2420,.86),
  ]:[];
  if(lights.length){
   for(const light of lights){
    light.setAlpha(0);
    if(light.frame.name!=='cottage-lit')light.setBlendMode(Phaser.BlendModes.ADD);
   }
   this.lights.set(image,lights);
  }
 }

 /** The lit cottage sits above the night veil; cut the doorway out of it while someone stands there, so they stay in front. */
 cutCottageDoor(cut:boolean,door:{x:number;y:number}){
  const lit=this.cottageLit;
  if(!lit)return;
  if(!cut){if(lit.mask)lit.clearMask();return;}
  if(!this.cottageCut){
   const shape=this.scene.make.graphics({},false).fillStyle(0xffffff).fillRect(door.x-17,door.y-58,34,64);
   this.cottageCut=shape.createGeometryMask().setInvertAlpha(true);
  }
  if(!lit.mask)lit.setMask(this.cottageCut);
 }
 detach(image:Image){
  this.dew=this.dew.filter(drop=>drop.getData('dew')!==image||(drop.destroy(),false));
  this.lights.get(image)?.forEach(light=>light.destroy());
  this.lights.delete(image);
  this.fountains.get(image)?.destroy();
  this.fountains.delete(image);
  this.havens.get(image)?.destroy();
  this.havens.delete(image);
  this.birds.get(image)?.destroy();
  this.birds.delete(image);
  this.wheels.get(image)?.destroy();
  this.wheels.delete(image);
  this.swings.delete(image);
 }

 sync(state:GardenState,now:number,reviewNight=false){
  this.mood=state.angryMode||state.rainbowMode;
  this.rain=state.angryMode;
  const clock=clockState(now,state.epoch);
  this.night=state.rainbowMode?0:previewLight==='night'||reviewNight?1:previewLight==='day'?0:clock.night;
  // Dew lasts through the first few minutes of each morning; the daylight preview shows it.
  this.dawn=previewLight==='day'?1:previewLight==='night'?0:clock.day?1-Math.min(1,Math.max(0,(clock.phase-150_000)/90_000)):0;
  this.weather=this.mood?{kind:'clear',intensity:0}:previewWeather?{kind:previewWeather,intensity:1}:gardenWeather(now,state.epoch);
  this.timeOffset=now-this.scene.time.now;
  this.veil.setFillStyle(state.angryMode?0x334562:0x142447)
   .setAlpha(state.angryMode?.23+this.night*.31:this.night*.56);
 }

 get lightLevel(){return this.night;}

 /** How hard the wind blows at a point in the garden, 0..1: a breeze arrives as gusts that sweep across. */
 gust(x:number){
  const wind=this.rain?.75:this.weather.kind==='breeze'?this.weather.intensity:0;
  if(!wind)return 0;
  const front=Math.exp(-(((x-this.gustFront)/150)**2));
  return wind*(.35+.65*front);
 }

 update(time:number,reduced:boolean){
  const t=reduced?0:(this.timeOffset+time)*.001;
  const kind=this.mood?'clear':this.weather.kind,level=this.mood?0:this.weather.intensity;
  const wind=this.rain?.75:kind==='breeze'?level:0;
  const cloud=kind==='clouds'?level:0;
  const mist=kind==='mist'?level:0;
  const clear=this.mood?0:kind==='clear'?1:kind==='breeze'?.6:kind==='clouds'?.35*(1-cloud):0;
  const b=gardenBounds;
  // A gust crosses the garden from west to east every ten seconds or so.
  const sweep=b.width+600;
  this.gustFront=reduced?b.x+b.width/2:b.x-300+((t*95)%(sweep+500));

  let shade=0;
  this.clouds.forEach((image,i)=>{
   const span=b.width+420,count=this.clouds.length;
   // They drift together on one wind, a little apart in height.
   const travel=(((reduced?0:t*7.5)+i*span/count)%span+span)%span;
   const x=b.x-210+travel,y=b.y+b.height*(.18+((i*3)%count)/count*.7)+(travel-span/2)*.12;
   image.setPosition(x,y).setAlpha(cloud*(.95-this.night*.35));
   shade=Math.max(shade,Math.max(0,1-Math.hypot((x-this.moon.x)/1.6,y-this.moon.y)/120)*cloud);
  });
  this.overcast.setAlpha(cloud*(.1-this.night*.05));
  this.moon.setScale(1+Math.sin(t*1.5)*.065,1)
   .setAlpha(this.mood?0:this.night*(.85-.7*shade));
  this.mist.forEach((w,i)=>{
   const base=w.getData('home')??w.setData('home',w.x).getData('home');
   w.setX(base+(reduced?0:Math.sin(t*.09+i*1.3)*9))
    .setAlpha(Math.min(1,mist*((i<7?.92:.6)+.08*Math.sin(t*.16+i*1.6))*(1-this.night*.3)));
  });
  this.haze.setAlpha(mist*(.1+this.night*.04));
  this.dapples.forEach((d,i)=>d.setAlpha(clear*(1-this.night)*(.3+.08*Math.sin(t*(.6+wind*1.4)+i*2.1))));
  this.dew.forEach((d,i)=>d.setAlpha(this.mood?0:this.dawn*(1-this.night)*(1-mist)*
   (reduced?.4:Math.max(0,Math.sin(t*1.9+i*2.37))**3)*.9));
  this.leaves.clear();
  if(wind>0&&!reduced){
   const view=this.scene.cameras.main.worldView;
   const colours=this.rain?[0x7f9b4c,0x6d8a42]:[0xcbd97c,0xf2bccb,0xdcb65e,0xa4c35c];
   const count=Math.round((this.rain?16:48)*wind);
   for(let i=0;i<count;i++){
    const speed=38+(i*37)%34,lane=(i*73.7)%1;
    const x=view.x-20+(((t*speed+i*131.3)%(view.width+40))+view.width+40)%(view.width+40);
    const lift=this.gust(x);
    const y=view.y+lane*view.height+Math.sin(t*2.1+i)*7-(x-view.x)*.08*lift;
    const spin=Math.floor(t*5+i)%4;
    // Pixel leaves and petals that tumble as they fly: four outlines for four turns of a leaf.
    const lx=Math.round(x),ly=Math.round(y),c=colours[i%colours.length];
    const shape=leafShapes[spin];
    this.leaves.fillStyle(0x24301c,.55*Math.min(1,.55+lift));
    for(const [dx,dy,w,h] of shape)this.leaves.fillRect(lx+dx-1,ly+dy+1,w+2,h);
    this.leaves.fillStyle(c,Math.min(1,.7+lift));
    for(const [dx,dy,w,h] of shape)this.leaves.fillRect(lx+dx,ly+dy,w,h);
    this.leaves.fillStyle(0xffffff,.35).fillRect(lx+shape[0][0]+1,ly+shape[0][1],2,1);
   }
  }
  this.sparkles.forEach((w,i)=>w.setAlpha(this.mood?0:(1-this.night)*(.55+wind*.24)*
   (reduced?.45:Math.max(0,Math.sin(t*(1.35+wind*.7)+i*2.9)))));
  for(const water of this.fountains.values())water.update(t,this.night);
  // Butterflies and birds are out by day and rest at night and in the rain.
  const awake=this.rain?0:Math.max(0,1-this.night*1.6);
  for(const wings of this.havens.values())wings.update(t,awake);
  for(const bird of this.birds.values())bird.update(t,awake,reduced);
  for(const wheel of this.wheels.values())wheel.update(t,this.night,reduced);
  for(const swing of this.swings.values())swing.update(this.timeOffset+time,reduced);
  for(const [source,lights] of this.lights){
   const flicker=1+Math.sin(t*4.1+source.x)*.08*Math.sin(t*2.3+source.y);
   lights.forEach(light=>light.setAlpha(this.night*flicker));
  }
  return wind;
 }
}
