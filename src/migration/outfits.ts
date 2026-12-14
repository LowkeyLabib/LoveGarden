// Boutique outfits for the cast.
//
// Every outfit is baked by tools/garden-preview/build-outfits.py as its own art: one layer per
// person per live sheet, with props (bench, cats, speaker...) as a separate layer. Each layer
// keeps its depth in alpha (1 nearest .. 255 farthest, 0 empty), so any outfit of Labib's goes
// with any of Mehezad's: the layers are combined pixel by pixel, nearest wins.
import index from '../../public/art/garden/outfits/outfits.json';
import type {Person} from '../garden/characters';

type OutfitEntry={slug:string;person:Person;sheets:string[]};
const outfits=(index as {outfits:Record<string,OutfitEntry>;props:string[]}).outfits;
const props=new Set((index as {props:string[]}).props);
export const defaultOutfit:Record<Person,string>={labib:'fashion/labib/default-black',mehezad:'fashion/mehezad/default-pink'};
const root='/art/garden/outfits/';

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
 const urls=people.map(person=>root+outfits[dressed(person)].slug+'/'+sheet+'.png');
 if(props.has(sheet))urls.unshift(root+'props/'+sheet+'.png');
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

/** Nearest pixel of all the layers. Each layer image holds its colour on top and its depth
 * below as grey (1 nearest .. 255 farthest), so its colours stay exact. */
export function combineLayers(layers:HTMLImageElement[]){
 const width=Math.max(...layers.map(layer=>layer.naturalWidth)),height=Math.max(...layers.map(layer=>layer.naturalHeight))/2;
 const canvas=document.createElement('canvas');
 canvas.width=width;canvas.height=height*2;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 if(!ctx)return canvas;
 const out=ctx.createImageData(width,height),best=new Uint8Array(width*height).fill(255),target=out.data;
 for(const layer of layers){
  ctx.clearRect(0,0,width,height*2);
  ctx.drawImage(layer,0,0);
  const color=ctx.getImageData(0,0,width,height).data,depth=ctx.getImageData(0,height,width,height).data;
  for(let p=0,i=0;p<best.length;p++,i+=4){
   if(!depth[i+3])continue;
   const d=depth[i];
   if(target[i+3]&&d>=best[p])continue;
   best[p]=d;
   target[i]=color[i];target[i+1]=color[i+1];target[i+2]=color[i+2];target[i+3]=255;
  }
 }
 canvas.height=height;
 ctx.putImageData(out,0,0);
 return canvas;
}

/** One person's walk/idle sheet in an outfit, for the boutique's previews. */
export function previewSheet(sprite:string){
 const entry=outfits[sprite];
 return entry?root+entry.slug+'/'+entry.person+'.png':null;
}
