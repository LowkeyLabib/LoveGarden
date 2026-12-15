import {useEffect,useRef,useState} from 'react';
import type {ViewBridge} from '../migration/PhaserGarden';
import {previewWish} from '../migration/preview';
import {layoutWish,paintStar,paintWish,starPoint,STAR_SECONDS,wishSeconds} from '../garden/wishSky';
import Modal from './Modal';
import {errorMessage} from './Forms';

type Phase='waiting'|'star'|'wish'|'sent';
type Saving='saving'|'saved'|{error:string}|null;

/**
 * Now and then on a night in the garden a shooting star crosses the sky. Labib or Mehezad can tap
 * it and make a wish: the star bursts and its pieces write the wish across the sky
 * (src/garden/wishSky.ts), and the wish is kept in their memory book.
 */
export default function WishStar({bridge,player,chime,onWish}:{bridge:ViewBridge;player:boolean;chime:()=>void;onWish?:(wish:string)=>Promise<unknown>}){
 const [phase,set]=useState<Phase>('waiting');
 const [wish,setWish]=useState('');
 const [saving,setSaving]=useState<Saving>(null);
 const canvas=useRef<HTMLCanvasElement>(null),target=useRef<HTMLButtonElement>(null),sound=useRef(chime),seed=useRef(Math.random()*100);
 sound.current=chime;
 const canWish=player||previewWish;

 useEffect(()=>{
  if(phase!=='waiting')return;
  // If the garden is not drawing yet when the star is due, look again shortly.
  let timer=0;
  const appear=()=>{
   if(bridge.scene?.sys.isActive()){seed.current=Math.random()*100;set('star');sound.current();}
   else timer=window.setTimeout(appear,1500);
  };
  timer=window.setTimeout(appear,previewWish?1500:180000+Math.random()*240000);
  if(import.meta.env.DEV)window.addEventListener('lovegarden:test-star',appear);
  return ()=>{clearTimeout(timer);if(import.meta.env.DEV)window.removeEventListener('lovegarden:test-star',appear);};
 },[phase,bridge]);

 useEffect(()=>{
  if(phase!=='star'&&phase!=='sent')return;
  const el=canvas.current,ctx=el?.getContext('2d');
  if(!el||!ctx)return;
  const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const start=performance.now(),length=phase==='star'?STAR_SECONDS:wishSeconds(still);
  let frame=0,layout:ReturnType<typeof layoutWish>|undefined,laidFor='';
  const draw=()=>{
   const t=(performance.now()-start)/1000;
   if(t>=length){set('waiting');return;}
   const w=el.clientWidth,h=el.clientHeight,dpr=Math.min(2,window.devicePixelRatio||1);
   if(el.width!==Math.round(w*dpr)||el.height!==Math.round(h*dpr)){el.width=Math.round(w*dpr);el.height=Math.round(h*dpr);}
   ctx.setTransform(dpr,0,0,dpr,0,0);ctx.imageSmoothingEnabled=false;
   ctx.clearRect(0,0,w,h);
   if(phase==='star'){
    paintStar(ctx,w,h,t,seed.current,still);
    const p=starPoint(w,h,t,seed.current,still);
    if(target.current){target.current.style.left=p.x+'px';target.current.style.top=p.y+'px';}
   }else{
    if(!layout||laidFor!==`${w}x${h}`){layout=layoutWish(wish,w,h);laidFor=`${w}x${h}`;}
    paintWish(ctx,layout,w,h,t,seed.current,still);
   }
   frame=requestAnimationFrame(draw);
  };
  frame=requestAnimationFrame(draw);
  return ()=>{cancelAnimationFrame(frame);ctx.clearRect(0,0,el.width,el.height);};
 },[phase,wish]);

 function send(text:string){
  const made=text.trim();
  if(!made)return;
  setWish(made);set('sent');sound.current();
  if(!onWish){setSaving(null);return;}
  setSaving('saving');
  onWish(made).then(()=>setSaving('saved'),e=>setSaving({error:errorMessage(e)}));
 }

 const sky=(phase==='star'||phase==='sent')&&<canvas ref={canvas} className="wish-sky" aria-hidden="true"/>;
 if(phase==='star')return <>{sky}{canWish&&<button ref={target} className="wish-star-target" aria-label="Make a wish on the shooting star" onClick={()=>set('wish')}/>}</>;
 if(phase==='wish'&&canWish)return <Modal title="Make a wish…" subtitle="Whisper it to the star. It will keep it in your memory book." onClose={()=>set('waiting')}>
  <form className="wish-form" onSubmit={e=>{e.preventDefault();send(new FormData(e.currentTarget).get('wish') as string??'');}}>
   <span className="wish-form-star" aria-hidden="true"/>
   <textarea name="wish" aria-label="Your wish" placeholder="I wish…" maxLength={200} rows={3} autoComplete="off" spellCheck={false} autoFocus required/>
   <button>Send to the stars</button>
  </form>
 </Modal>;
 if(phase==='sent')return <>{sky}
  <span className="wish-sky-caption" role="status" aria-label={`Your wish, “${wish}”, is written in the stars.`}>
   {saving&&typeof saving==='object'?`The stars heard you, but the wish couldn’t be kept: ${saving.error}`:
    saving==='saving'?'The universe is listening…':saving==='saved'?'Written in the stars · kept in your memories':'The universe is listening.'}
  </span></>;
 return null;
}
