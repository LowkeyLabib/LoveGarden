import atlas from './objects.json';
import propsAtlas from '../garden-preview/art/props.json';
import propsUrl from '../garden-preview/art/props.png?url';
import {swingAngles,swingFrame,swingSheet} from './swing';

export const groundUrl='/art/garden/ground.png';
export const rainbowUrl='/art/garden/rainbow.png';
export const objectsUrl='/art/garden/objects.png';
export const catHouseUrl='/art/garden/cat-house.png';
export const benchSpriteUrl=(facing:number)=>`/art/garden/bench-${facing}.png`;
export const moonReflectionUrl='/art/garden/moon-reflection.png';
export {propsUrl};

export type PropFrame=keyof typeof propsAtlas.frames;
export const propArt:Partial<Record<string,{frame:PropFrame;scale:number}>>={
 lantern:{frame:'lantern',scale:1},
 cottage:{frame:'cottage',scale:.62},
 sign:{frame:'sign',scale:1},
};

export const benchSprite={w:96,h:96,anchorX:48,anchorY:72,scale:.82};
export const catHouseArt={w:86,h:69,anchorX:43,anchorY:45,scale:1};
/** The mini Ferris wheel: a sheet of `frames` frames, 10 to a row, that turn it through one loop
 * (tools/garden-preview/ferris.py), and a matching sheet of just its bulbs for night. */
export const ferrisWheelArt={url:'/art/garden/ferris-wheel.png',lightsUrl:'/art/garden/ferris-wheel-lights.png',
 w:86,h:115,anchorX:43,anchorY:95,scale:1,frames:60,sheetWidth:860,sheetHeight:690,secondsPerFrame:.3};
const fenceSize={w:56,h:48,anchorX:28,anchorY:36,scale:1};
type StandaloneProp={url:string;w:number;h:number;anchorX:number;anchorY:number;scale:number};
export const standaloneArt:Partial<Record<string,StandaloneProp>>={
 fountain:{url:'/art/garden/fountain.png',w:74,h:66,anchorX:37,anchorY:47,scale:.9},
 butterfly:{url:'/art/garden/butterfly-haven.png',w:62,h:60,anchorX:31,anchorY:44,scale:1},
 'fence-x':{url:'/art/garden/fence-x.png',...fenceSize},
 'fence-y':{url:'/art/garden/fence-y.png',...fenceSize},
 'fence-post':{url:'/art/garden/fence-post.png',...fenceSize},
};

type DecorationArt={
 url:string;sheetWidth:number;sheetHeight:number;
 x:number;y:number;w:number;h:number;anchorX:number;anchorY:number;scale:number;
};

export function decorationArt(kind:string,facing=0):DecorationArt|undefined{
 if(kind==='bench')return {url:benchSpriteUrl(facing),sheetWidth:benchSprite.w,sheetHeight:benchSprite.h,
  x:0,y:0,...benchSprite};
 if(kind==='cat-house')return {url:catHouseUrl,sheetWidth:catHouseArt.w,sheetHeight:catHouseArt.h,
  x:0,y:0,...catHouseArt};
 if(kind==='ferris-wheel')return {...ferrisWheelArt,x:0,y:0};
 if(kind==='garden-swing')return {...swingSheet,sheetWidth:swingSheet.w*swingAngles.count,sheetHeight:swingSheet.h,
  x:swingSheet.w*swingFrame(0),y:0};
 const standalone=standaloneArt[kind];
 if(standalone)return {sheetWidth:standalone.w,sheetHeight:standalone.h,x:0,y:0,...standalone};
 const prop=propArt[kind];
 if(prop){
  const {frame,pivot}=propsAtlas.frames[prop.frame];
  return {url:propsUrl,sheetWidth:propsAtlas.meta.size.w,sheetHeight:propsAtlas.meta.size.h,...frame,
   anchorX:pivot.x*frame.w,anchorY:pivot.y*frame.h,scale:prop.scale};
 }
 const frame=atlas.frames[kind as keyof typeof atlas.frames];
 if(frame)return {url:objectsUrl,sheetWidth:atlas.width,sheetHeight:atlas.height,...frame,scale:1};
}
