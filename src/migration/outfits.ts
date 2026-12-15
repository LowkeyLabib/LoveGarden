// Boutique outfits for the cast.
//
// Every outfit is baked by tools/garden-preview/build-outfits.py as its own art: one layer per
// person per live sheet, with props (bench, cats, speaker...) as a separate layer. Each layer
// keeps its depth in alpha (1 nearest .. 255 farthest, 0 empty), so any outfit of Labib's goes
// with any of Mehezad's: the layers are combined pixel by pixel, nearest wins.
import index from '../../public/art/garden/outfits/outfits.json';
import type {Person} from '../garden/characters';
import {mergeLayers} from './mergeLayers';

type OutfitEntry={slug:string;person:Person;sheets:string[]};
const outfits=(index as {outfits:Record<string,OutfitEntry>;props:string[]}).outfits;
const props=new Set((index as {props:string[]}).props);
export const defaultOutfit:Record<Person,string>={labib:'fashion/labib/default-black',mehezad:'fashion/mehezad/default-pink'};
const root='/art/garden/outfits/';
/** Bump whenever baked outfit art changes: phones keep outfit art cached by URL. */
const artVersion=5;
const art=(path:string)=>root+path+'?v='+artVersion;

/** The baked outfit a person is wearing; unknown or missing outfits fall back to their default. */
export function wornOutfit(person:Person,sprite:string|undefined){
 return sprite&&outfits[sprite]?.person===person?sprite:defaultOutfit[person];
}
export const hasOutfitArt=(sprite:string)=>Boolean(outfits[sprite]);

/** URLs of the layers that make up one sheet, or null when the approved sheet is already right.
 * A person whose outfit has no art for this sheet wears their default in it. */
export function sheetLayers(sheet:string,worn:Record<Person,string>){
 const people=(['labib','mehezad'] as const).filter(person=>outfits[defaultOutfit[person]]?.sheets.includes(sheet));
 const dressed=(person:Person)=>outfits[worn[person]]?.sheets.includes(sheet)?worn[person]:defaultOutfit[person];
 if(!people.length||people.every(person=>dressed(person)===defaultOutfit[person]))return null;
 const urls=people.map(person=>art(outfits[dressed(person)].slug+'/'+sheet+'.png'));
 if(props.has(sheet))urls.unshift(art('props/'+sheet+'.png'));
 return urls;
}

const images=new Map<string,Promise<HTMLImageElement>>();
export function loadLayer(url:string){
 let image=images.get(url);
 if(!image){
  image=new Promise((resolve,reject)=>{
   const element=new Image();
   element.onload=()=>resolve(element);
   element.onerror=()=>{images.delete(url);reject(new Error('Could not load '+url));};
   element.src=url;
  });
  images.set(url,image);
 }
 return image;
}

/** Nearest pixel of all the layers, as a canvas. The work runs in a background worker where the
 * browser has one, else here. */
let worker:Worker|null|undefined;
let nextJob=0;
const jobs=new Map<number,{resolve:(image:ImageData)=>void;reject:(error:Error)=>void}>();
function mergeWorker(){
 if(worker!==undefined)return worker;
 try{
  if(typeof OffscreenCanvas==='undefined'||typeof createImageBitmap==='undefined')throw new Error('no worker canvas');
  worker=new Worker(new URL('./mergeLayers.worker.ts',import.meta.url),{type:'module'});
  worker.onmessage=(event:MessageEvent<{id:number;image?:ImageData;error?:string}>)=>{
   const job=jobs.get(event.data.id);jobs.delete(event.data.id);
   if(!job)return;
   if(event.data.image)job.resolve(event.data.image);else job.reject(new Error(event.data.error));
  };
  worker.onerror=()=>{worker=null;for(const job of jobs.values())job.reject(new Error('worker failed'));jobs.clear();};
 }catch{worker=null;}
 return worker;
}
function onMainThread(layers:HTMLImageElement[],width:number,height:number){
 const canvas=document.createElement('canvas');
 canvas.width=width;canvas.height=height*2;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 if(!ctx)throw new Error('No 2D context');
 return mergeLayers(ctx,layers,width,height);
}
export async function combineLayers(layers:HTMLImageElement[]){
 const width=Math.max(...layers.map(layer=>layer.naturalWidth)),height=Math.max(...layers.map(layer=>layer.naturalHeight))/2;
 const background=mergeWorker();
 let image:ImageData;
 if(background){
  try{
   const bitmaps=await Promise.all(layers.map(layer=>createImageBitmap(layer)));
   const id=++nextJob;
   image=await new Promise<ImageData>((resolve,reject)=>{
    jobs.set(id,{resolve,reject});
    background.postMessage({id,layers:bitmaps,width,height},bitmaps);
   });
  }catch{image=onMainThread(layers,width,height);}
 }else image=onMainThread(layers,width,height);
 const canvas=document.createElement('canvas');
 canvas.width=width;canvas.height=height;
 canvas.getContext('2d')?.putImageData(image,0,0);
 return canvas;
}

/** One person's walk/idle sheet in an outfit, for the boutique's previews. */
export function previewSheet(sprite:string){
 const entry=outfits[sprite];
 return entry?art(entry.slug+'/'+entry.person+'.png'):null;
}
