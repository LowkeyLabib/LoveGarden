import type Phaser from 'phaser';
import layout from '../garden-preview/art/layout.json';
import labib from '../garden-preview/art/labib.png?url';
import mehezad from '../garden-preview/art/mehezad.png?url';
import cast from '../../public/art/garden/cast/cast.json';
import contact from '../../public/art/garden/cast/contact.json';
import type {Direction,Person} from '../garden/characters';
import type {GardenState} from '../lib/types';
import {humanScale} from '../garden/positions';
import {wardrobeLayers} from '../garden/wardrobe';
import {combineLayers,defaultOutfit,loadLayer,sheetLayers,wornOutfit} from './outfits';

type Point={x:number;y:number};
type SmokePoint=[number,number];
type SmokeFrame=[SmokePoint|null,SmokePoint|null,number];
type Sheet={frame:{w:number;h:number;ax:number;ay:number};anims:Record<string,number[]>;smoke?:Record<string,SmokeFrame[]>};
type Image=Phaser.GameObjects.Image;
const base=layout.people;
export const walkStride:Record<Person,number>={labib:base.labib.stride,mehezad:base.mehezad.stride};
const resource='/art/garden/cast/';
const sheets:Record<string,Sheet>={
 labib:{frame:base.frame,anims:base.labib.anims},mehezad:{frame:base.frame,anims:base.mehezad.anims},
 ...cast,...Object.fromEntries(Object.entries(contact).map(([name,data])=>['contact-'+name,data])),
};
export const spriteKey=(sheet:string)=>'live-'+sheet;
const url=(sheet:string)=>sheet==='labib'?labib:sheet==='mehezad'?mehezad:resource+sheet+'.png';
export function preloadLiveCast(scene:Phaser.Scene){
 for(const [key,{frame}] of Object.entries(sheets)){
  if(key==='contact-with-cats')continue;
  scene.load.spritesheet(spriteKey(key),url(key),{frameWidth:frame.w,frameHeight:frame.h});
 }
}

export function clipFor(sheet:string,names:string[]){
 return names.find(name=>sheets[sheet]?.anims[name]);
}

// Outfits are real baked art (see outfits.ts). Every sheet of the current outfits is dressed in
// the background, one at a time, as soon as they are known, so a new pose (the cats, the bench)
// is ready before it is needed. Until a sheet is dressed the outfit it showed before stays on;
// only a sheet never dressed yet falls back to the approved art.
const dressable=Object.keys(sheets).filter(sheet=>sheet!=='shontu'&&sheet!=='kitten'&&sheet!=='contact-with-cats');
const idle=(run:()=>void)=>{const w=window as Window&{requestIdleCallback?:(cb:()=>void,o?:{timeout:number})=>number};
 if(w.requestIdleCallback)w.requestIdleCallback(run,{timeout:400});else setTimeout(run,16);};
export class Wardrobe {
 private worn:Record<Person,string>={...defaultOutfit};
 private source?:GardenState['fashion'];
 private version=0;
 /** Sheet -> texture for the outfits worn now (null while it is being dressed). */
 private dressed=new Map<string,string|null>();
 /** Sheet -> texture of the outfits worn before, shown until the new one is ready. */
 private previous=new Map<string,string>();
 private queue:string[]=[];
 private working=false;

 constructor(private scene:Phaser.Scene){}
 sync(fashion:GardenState['fashion']){
  if(this.source===fashion)return;
  this.source=fashion;
  const layers=wardrobeLayers(fashion);
  const worn={labib:wornOutfit('labib',layers.labib[0]),mehezad:wornOutfit('mehezad',layers.mehezad[0])};
  if(this.version&&worn.labib===this.worn.labib&&worn.mehezad===this.worn.mehezad)return;
  this.worn=worn;
  this.version++;
  for(const [sheet,key] of this.dressed){
   if(!key||key===spriteKey(sheet))continue;
   const old=this.previous.get(sheet);
   if(old&&old!==key)this.drop(old);
   this.previous.set(sheet,key);
  }
  this.dressed.clear();
  this.queue=dressable.filter(sheet=>this.scene.textures.exists(spriteKey(sheet)));
  this.work();
 }
 private drop(key:string){
  // Let the images that still show it pick up their new texture first.
  setTimeout(()=>{if(this.scene.sys.isActive()&&this.scene.textures.exists(key)&&![...this.dressed.values()].includes(key)&&![...this.previous.values()].includes(key))this.scene.textures.remove(key);},3000);
 }
 key(sheet:string){
  const original=spriteKey(sheet);
  if(sheet==='shontu'||sheet==='kitten')return original;
  const ready=this.dressed.get(sheet);
  if(ready)return ready;
  if(!this.dressed.has(sheet)){
   // Needed now: dress it next.
   this.queue=[sheet,...this.queue.filter(name=>name!==sheet)];
   this.work();
  }
  return this.previous.get(sheet)??original;
 }
 private work(){
  if(this.working)return;
  const sheet=this.queue.shift();
  if(!sheet)return;
  if(this.dressed.has(sheet)){this.work();return;}
  const urls=sheetLayers(sheet,this.worn),original=spriteKey(sheet);
  if(!urls){this.settle(sheet,original);this.work();return;}
  this.dressed.set(sheet,null);
  this.working=true;
  const version=this.version;
  const done=()=>{this.working=false;if(this.scene.sys.isActive())idle(()=>this.work());};
  Promise.all(urls.map(loadLayer)).then(combineLayers).then(canvas=>{
   if(version!==this.version||!this.scene.sys.isActive())return;
   const key=original+'-dressed-'+version;
   if(this.scene.textures.exists(key))this.scene.textures.remove(key);
   const texture=this.scene.textures.addCanvas(key,canvas);
   if(!texture){this.settle(sheet,original);return;}
   const {w,h}=sheets[sheet].frame,columns=Math.floor(canvas.width/w);
   for(let y=0;y<Math.floor(canvas.height/h);y++)for(let x=0;x<columns;x++)
    texture.add(String(y*columns+x),0,x*w,y*h,w,h);
   this.settle(sheet,key);
  }).catch(()=>{if(version===this.version)this.settle(sheet,original);}).finally(done);
 }
 private settle(sheet:string,key:string){
  this.dressed.set(sheet,key);
  const old=this.previous.get(sheet);
  this.previous.delete(sheet);
  if(old&&old!==key)this.drop(old);
 }
}

export function drawCast(image:Image,wardrobe:Wardrobe,sheet:string,clip:string,progress:number,at:Point,
 depth=at.y,flip=false,scale=humanScale){
 const meta=sheets[sheet],frames=meta.anims[clip];
 if(!frames||!image.scene.textures.exists(spriteKey(sheet)))return false;
 const frame=frames[Math.max(0,Math.min(frames.length-1,Math.round(progress*(frames.length-1))))];
 const key=wardrobe.key(sheet);
 if(image.texture.key!==key)image.setTexture(key,frame);
 else if(image.frame.name!==String(frame))image.setFrame(frame);
 image.setOrigin(meta.frame.ax/meta.frame.w,meta.frame.ay/meta.frame.h)
  // Snapped to screen pixels by the camera (roundPixels), not to garden units: rounding garden
  // units at a fractional zoom makes uneven one- and two-pixel steps while walking.
  .setPosition(at.x,at.y).setScale(scale).setDepth(depth).setFlipX(flip).setVisible(true);
 return true;
}

export function drawCycle(image:Image,wardrobe:Wardrobe,sheet:string,clip:string,index:number,at:Point,depth:number){
 const n=sheets[sheet].anims[clip].length;
 return drawCast(image,wardrobe,sheet,clip,(Math.max(0,index)%n)/Math.max(1,n-1),at,depth);
}

export function catClip(sheet:'kitten'|'shontu',art:string,dir:Direction){
 return clipFor(sheet,[art+'-'+dir,(sheet==='kitten'?'idle':'sit')+'-'+dir])!;
}

export function drawCastSmoke(g:Phaser.GameObjects.Graphics,sheet:string,clip:string,elapsed:number,duration:number,
 at:Point,options:{dir?:Direction;flip?:boolean;loop?:boolean;held?:number}={}){
 const frames=sheets[sheet].smoke?.[clip];
 if(!frames)return;
 const sign=options.flip?-1:1;
 const dir=options.dir??'se';
 const forward=dir.endsWith('e')?1:-1;
 const height=dir.startsWith('n')?-6:4;
 const scale=humanScale;
 g.setPosition(at.x,at.y).setDepth(at.y+.55).setScale(scale);
 for(const [source,interval,life] of [[0,115,1370],[1,65,800]] as const){
  const head=Math.floor(elapsed/interval);
  for(let i=Math.ceil(life/interval);i>=0;i--){
   const born=(head-i)*interval,age=(elapsed-born)/life;
   if(born<0||age>1)continue;
   const ms=options.held!==undefined?options.held*duration:options.loop?born%duration:Math.min(born,duration);
   const frame=frames[Math.round(ms/duration*(frames.length-1))];
   const point=frame[source];
   if(!point||source===1&&options.held!==undefined)continue;
   const strength=source===0?1:frame[2];
   const wobble=Math.sin(age*6+(head-i)*1.91);
   const x=Math.round(sign*(point[0]+(source===0?-5:forward*20)*age)+wobble*(.4+age*2));
   const y=Math.round(point[1]-(source===0?14*age:height*age+8*age**2)+wobble*age);
   const radius=source===0?.64+age*1.47:1+age*3.3;
   const alpha=(1-age)*strength*(source===0?.74:.67);
   g.fillStyle(0x8d9e9e,alpha*.45).fillCircle(x,y+.65,radius+.55);
   g.fillStyle(0xe7efe5,alpha).fillCircle(x,y,radius);
  }
 }
}
