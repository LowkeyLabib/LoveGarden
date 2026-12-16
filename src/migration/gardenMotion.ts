import Phaser from 'phaser';
import {ferrisWheelArt} from '../garden/gardenArt';
import {swingAngle,swingFrame,type SwingRide} from '../garden/swing';

type Image=Phaser.GameObjects.Image;
type Graphics=Phaser.GameObjects.Graphics;
const frac=(n:number)=>n-Math.floor(n);
const hash=(n:number)=>frac(Math.sin(n*127.1)*43758.5453);

/**
 * Running water for the fountain, drawn in pixels over its art (public/art/garden/fountain.png,
 * 74×66, anchor 37,47). A jet rises from the finial and falls in arcs into the top bowl, the bowl
 * spills over its front lip in thin streams, and rings spread where they land in the basin.
 */
const top={x:36.5,y:15.5,rx:13.5,ry:5.5};
const basin={x:36.5,y:37.5,rx:30.5,ry:12.5};
const lip={rx:18,ry:7.5,drop:21.5};
const anchor={x:37,y:47};
const jets=9,streams=11;

export class FountainWater{
 private g:Graphics;
 constructor(scene:Phaser.Scene,private image:Image){
  this.g=scene.add.graphics().setDepth(image.depth+.02);
 }
 destroy(){this.g.destroy();}

 update(t:number,night:number){
  const {x:ox,y:oy,scaleX:s}=this.image,g=this.g;
  g.clear();
  if(!this.image.visible)return;
  const px=(x:number,y:number,color:number,alpha:number,w=1,h=1)=>{
   if(alpha>.02)g.fillStyle(color,alpha*(1-night*.35)).fillRect(ox+(x-anchor.x)*s,oy+(y-anchor.y)*s,w*s,h*s);
  };
  const foam=night>.5?0xbcd3e2:0xeaf8f6,water=night>.5?0x8fb3c8:0xbfe6e4,deep=night>.5?0x6f93ab:0x9cd0d2;

  // The jet: a short spout above the finial, then arcs falling into the top bowl all round.
  // A plume rises from the finial and breaks into a crown.
  const plume=7+Math.sin(t*3.1)*.8;
  for(let k=0;k<plume;k++){px(36,-k,foam,.95);if(k>1)px(35+(k%2)*2,-k,water,.45);}
  for(let k=0;k<4;k++){const a=t*4+k*1.6;px(36+Math.round(Math.cos(a)*1.5),-plume-1+Math.sin(a)*.6,foam,.75);}
  for(let j=0;j<jets;j++){
   const a=j/jets*Math.PI*2+.3,reach=8.5+(j%3)*.8;
   const landX=top.x+Math.cos(a)*reach,landY=top.y+Math.sin(a)*reach*.41;
   const behind=Math.sin(a)<-.2;
   const point=(p:number)=>({x:top.x+(landX-top.x)*p,y:-plume+(landY+plume)*p-7*p*(1-p)});
   for(let i=0;i<12;i++){
    const p=i/12,{x,y}=point(p);
    // Water falling behind the finial ball is hidden by it.
    if(behind&&y<7&&Math.abs(x-top.x)<5)continue;
    px(x,y,water,.55);
   }
   for(let i=0;i<3;i++){
    const p=frac(t*1.25+i/3+j*.13),{x,y}=point(p);
    if(behind&&y<7&&Math.abs(x-top.x)<5)continue;
    px(x,y,foam,Math.sin(Math.PI*Math.min(1,p*1.1)));
   }
   // A little splash and a ring where each arc lands.
   const ring=frac(t*1.1+j*.37);
   if(j%2===0)this.ring(landX,landY,1+ring*2.2,foam,.28*(1-ring),s);
  }

  // Thin streams spilling over the front lip of the top bowl into the basin.
  for(let k=0;k<streams;k++){
   const a=(.1+.8*k/(streams-1))*Math.PI+(hash(k)-.5)*.08;
   const x=Math.round(top.x+Math.cos(a)*lip.rx),y0=top.y+Math.sin(a)*lip.ry+.5,y1=y0+lip.drop*(.9+.1*Math.sin(a));
   const speed=1.6+hash(k+4)*.5;
   for(let y=y0;y<y1;y++){
    const flow=frac((y-y0)/6-t*speed+hash(k)*3);
    px(x,y,flow<.28?foam:water,flow<.28?.8:.42);
   }
   const ring=frac(t*.9+hash(k+9));
   if(k%2===0)this.ring(x,y1,1.5+ring*5,foam,.3*(1-ring)**2,s);
   if(ring<.3)px(x+(k%2?1:-1)*ring*5,y1-1-ring*6,foam,.8*(1-ring/.3));
  }

  // Light playing on both surfaces.
  for(let i=0;i<9;i++){
   const big=i<6,pool=big?basin:top;
   const a=t*(.18+hash(i)*.12)*(i%2?1:-1)+hash(i+2)*6.3,r=.35+.5*hash(i+5);
   const x=pool.x+Math.cos(a)*pool.rx*r,y=pool.y+Math.sin(a)*pool.ry*r;
   if(big&&Math.abs(x-basin.x)<8&&y<basin.y+4)continue;
   px(x,y,foam,.45*(.5+.5*Math.sin(t*2.3+i*1.7)),2,1);
   px(x+1,y+1,deep,.3);
  }
 }

 private ring(cx:number,cy:number,r:number,color:number,alpha:number,s:number){
  if(alpha<.03)return;
  const {x:ox,y:oy}=this.image;
  this.g.lineStyle(s,color,alpha).strokeEllipse(ox+(cx-anchor.x)*s,oy+(cy-anchor.y)*s,r*2*s,r*.84*s);
 }
}

/**
 * Butterflies round a Butterfly haven: three flutter about the bed by day, settle on the house
 * now and then, and go to rest at night and in the rain.
 */
const wingColours=[[0xe7a3b6,0xb8607e],[0xc3b2ea,0x7f6fb0],[0xf2cf78,0xc28a3a]] as const;

export class HavenButterflies{
 private front:Graphics;
 private back:Graphics;
 constructor(scene:Phaser.Scene,private image:Image){
  this.back=scene.add.graphics().setDepth(image.depth-.02);
  this.front=scene.add.graphics().setDepth(image.depth+.03);
 }
 destroy(){this.front.destroy();this.back.destroy();}

 update(t:number,awake:number){
  this.front.clear();this.back.clear();
  if(awake<.02||!this.image.visible)return;
  const {x:cx,y:cy}=this.image;
  for(let i=0;i<3;i++){
   // Each one loops round the bed for a while, then rests on the roof of the house.
   const cycle=14+i*3,phase=frac(t/cycle+i*.31),resting=phase>.78;
   let x:number,y:number,behind=false,flap:number;
   if(resting){
    x=cx-3+i*3;y=cy-33;flap=Math.sin(t*1.6+i)>.6?1:0;
   }else{
    const a=t*(.9+i*.17)+i*2.1;
    const r=13+5*Math.sin(t*.37+i);
    x=cx+Math.cos(a)*r+Math.sin(t*2.7+i)*2;
    y=cy-14+Math.sin(a)*r*.42-6*Math.sin(t*.8+i*1.3)-Math.abs(Math.sin(t*5.2+i))*2;
    behind=Math.sin(a)<0;
    flap=Math.floor(t*11+i*3)%3;
   }
   const g=behind?this.back:this.front,[light,dark]=wingColours[i];
   const fill=(dx:number,dy:number,w:number,h:number,c:number)=>g.fillStyle(c,awake).fillRect(Math.round(x)+dx,Math.round(y)+dy,w,h);
   if(flap===0){
    fill(-3,-2,2,2,light);fill(1,-2,2,2,light);fill(-2,0,1,1,dark);fill(1,0,1,1,dark);
   }else if(flap===1){
    fill(-2,-3,1,3,light);fill(1,-3,1,3,light);
   }else{
    fill(-2,-2,1,2,dark);fill(1,-2,1,2,dark);
   }
   fill(0,-2,1,3,0x3c2f3a);
  }
 }
}

/**
 * A doel (magpie-robin) that comes to each birdhouse now and then: it flies in, perches in
 * front of the entrance, looks about and flicks its tail, then flies off. Art is baked in 3D like
 * the rest of the garden (tools/garden-preview/songbird.py, public/art/garden/songbird.png):
 * frames 0 perched, 1 looking down, 2 tail flicked, 3 wings up, 4 wings down, all facing right.
 */
export const songbirdArt={url:'/art/garden/songbird.png',w:20,h:18,anchorX:10,anchorY:14};
/** Where the bird's feet go, from each birdhouse's anchor, unscaled. */
const perches:Record<string,[number,number]>={birdhouse:[7,-26],'garden-birdhouse':[8,-21]};

export class HouseBirds{
 private bird:Image;
 private seed:number;
 constructor(scene:Phaser.Scene,private image:Image,private name:string){
  this.seed=hash(image.x*.13+image.y*.71);
  this.bird=scene.add.image(image.x,image.y,'songbird',0)
   .setOrigin(songbirdArt.anchorX/songbirdArt.w,songbirdArt.anchorY/songbirdArt.h)
   .setDepth(image.depth+.03).setVisible(false);
 }
 destroy(){this.bird.destroy();}

 update(t:number,awake:number,reduced:boolean){
  const bird=this.bird,s=this.image.scaleX;
  if(awake<.02||!this.image.visible||!this.bird.scene.textures.exists('songbird')){bird.setVisible(false);return;}
  const [px,py]=perches[this.name]??[0,-26];
  const perch={x:this.image.x+px*s,y:this.image.y+py*s};
  const length=24+this.seed*12,visit=Math.floor(t/length),p=reduced?.7:frac(t/length+this.seed);
  const from=hash(visit+this.seed*91)<.5?-1:1,to=hash(visit*3.7+this.seed*17)<.5?-1:1;
  bird.setAlpha(awake).setScale(s);
  if(p<.42){bird.setVisible(false);return;}
  bird.setVisible(true);
  const flap=Math.floor(t*12)%2?3:4;
  if(p<.52){
   // Flying in along a dipping arc, slowing to land.
   const k=(p-.42)/.1,e=1-(1-k)*(1-k);
   bird.setPosition(perch.x+from*70*(1-e),perch.y-40*(1-e)+Math.sin(e*Math.PI)*10)
    .setFrame(k>.9?0:flap).setFlipX(from>0);
   return;
  }
  if(p<.88){
   // Perched: now and then it looks down or flicks its tail, and sometimes turns round.
   const beat=Math.floor(t*1.6),r=hash(beat+this.seed*53);
   const turned=hash(Math.floor(t*.35)+this.seed*7)<.35;
   bird.setPosition(perch.x,perch.y).setFrame(reduced?0:r<.18?1:r<.3?2:0).setFlipX(turned?from<0:from>0);
   return;
  }
  if(p<.98){
   // Off again, climbing away.
   const k=(p-.88)/.1;
   bird.setPosition(perch.x+to*80*k,perch.y-6*k-45*k*k).setFrame(flap).setFlipX(to<0);
   return;
  }
  bird.setVisible(false);
 }
}

/**
 * The mini Ferris wheel turns slowly: its art is a baked spritesheet of one loop
 * (tools/garden-preview/ferris.py), stepped through in order. Its bulbs come on after dark from a
 * matching sheet drawn above the night veil. With reduced motion it stands still.
 */
export class FerrisWheel{
 private lights:Image;
 constructor(scene:Phaser.Scene,private image:Image){
  this.lights=scene.add.image(image.x,image.y,'ferris-wheel-lights',0)
   .setOrigin(image.originX,image.originY).setScale(image.scaleX)
   .setBlendMode(Phaser.BlendModes.ADD).setDepth(2420).setAlpha(0);
 }
 destroy(){this.lights.destroy();}

 update(t:number,night:number,reduced:boolean){
  const frame=reduced?0:Math.floor(t/ferrisWheelArt.secondsPerFrame)%ferrisWheelArt.frames;
  if(this.image.frame.name!==String(frame))this.image.setFrame(frame);
  this.lights.setFrame(frame).setVisible(this.image.visible)
   .setAlpha(night*(.85+Math.sin(t*2.6+this.image.x)*.1));
 }
}

/**
 * The garden swing's seat rocks on its chains: a light rock in the breeze, or a real swing while
 * the two of them ride it. The couple's drawing (PhaserCouple) leaves the ride on the image's data
 * as {from, until}, so the empty seat carries on from wherever the ride left it and slows down.
 * Every frame comes from the shared clock, so both phones show the same swing.
 */
export class GardenSwing{
 constructor(private image:Image){}
 update(now:number,reduced:boolean){
  const ride=this.image.getData('ride') as SwingRide|undefined;
  if(ride&&now>ride.until+20_000)this.image.setData('ride',undefined);
  const frame=swingFrame(swingAngle(now,ride,reduced));
  if(this.image.frame.name!==String(frame))this.image.setFrame(frame);
 }
}
