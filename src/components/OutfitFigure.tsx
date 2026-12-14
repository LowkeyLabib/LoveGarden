import {useEffect,useRef,useState} from 'react';
import layout from '../garden-preview/art/layout.json';
import type {Person} from '../garden/characters';
import {loadLayer,previewSheet,wornOutfit} from '../migration/outfits';

type Figure={person:Person;sprite?:string};
const {frame:size,labib,mehezad}=layout.people;
const anims:Record<Person,Record<string,number[]>>={labib:labib.anims,mehezad:mehezad.anims};
const columns=16;
// Logical stage, in art pixels: one figure, or the couple side by side as they stand in the garden.
const stage=(count:number)=>({w:count>1?84:44,h:76});

/** The couple drawn from their baked outfit art, at whole-pixel scale. */
export function OutfitFigure({figures,frame=0,className='',label}:{figures:Figure[];frame?:number;className?:string;label:string}){
 const canvas=useRef<HTMLCanvasElement>(null);
 const [images,setImages]=useState<(HTMLImageElement|null)[]>([]);
 const [box,setBox]=useState({w:0,h:0});
 const urls=figures.map(({person,sprite})=>previewSheet(wornOutfit(person,sprite))).join('|');
 useEffect(()=>{
  let live=true;
  Promise.all(urls.split('|').map(url=>url?loadLayer(url).catch(()=>null):Promise.resolve(null))).then(next=>{if(live)setImages(next);});
  return()=>{live=false;};
 },[urls]);
 useEffect(()=>{
  const element=canvas.current;
  if(!element)return;
  const observer=new ResizeObserver(([entry])=>setBox({w:entry.contentRect.width,h:entry.contentRect.height}));
  observer.observe(element);
  return()=>observer.disconnect();
 },[]);
 useEffect(()=>{
  const element=canvas.current;
  if(!element||!box.w||!box.h)return;
  const ratio=window.devicePixelRatio||1,{w,h}=stage(figures.length);
  element.width=Math.round(box.w*ratio);element.height=Math.round(box.h*ratio);
  const ctx=element.getContext('2d');
  if(!ctx)return;
  ctx.clearRect(0,0,element.width,element.height);
  ctx.imageSmoothingEnabled=false;
  const scale=Math.max(1,Math.floor(Math.min(element.width/w,element.height/h)));
  const left=Math.floor((element.width-w*scale)/2),top=Math.floor((element.height-h*scale)/2);
  figures.forEach(({person},index)=>{
   const image=images[index];
   if(!image?.complete||!image.naturalWidth)return;
   const facing=figures.length>1&&index===1?'idle-sw':'idle-se';
   const clip=anims[person][facing],cell=clip[frame%clip.length];
   const footX=figures.length>1?(index?58:26):22,footY=72;
   ctx.drawImage(image,(cell%columns)*size.w,Math.floor(cell/columns)*size.h,size.w,size.h,
    left+(footX-size.ax)*scale,top+(footY-size.ay)*scale,size.w*scale,size.h*scale);
  });
 },[images,box,frame,figures.length]);
 return <canvas ref={canvas} className={`fashion-characters outfit-figure ${figures.length>1?'couple':''} ${className}`} role="img" aria-label={label}/>;
}
