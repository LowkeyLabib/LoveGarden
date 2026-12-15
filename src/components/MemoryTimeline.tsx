import {useEffect,useRef,useState} from 'react';
import {Flower,Icon,ItemPicture} from './Art';
import {Empty,giftNames,titleCase} from './Forms';
import type {Seed,Gift,Wish} from '../lib/types';
import Modal from './Modal';
import {layoutWish,paintWishCard} from '../garden/wishSky';

const collectedDate=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});
type Filter='All'|'Flowers'|'Gifts'|'Wishes';
const wisher={GARDENER:'Labib',CARETAKER:'Mehezad'} as const;
type Props={wishes?:Wish[];blooms:Seed[];gifts:Gift[];member:boolean;onOpen:(id:string,kind:'flower'|'gift',name:string,created:string,watered?:string|null,opened?:string|null)=>void};
export default function MemoryTimeline({wishes=[],blooms,gifts,member,onOpen}:Props){
 const [filter,setFilter]=useState<Filter>('All');
 const [wish,setWish]=useState<Wish|null>(null);
 const timeline=[
  ...blooms.map(s=>({id:s.id,kind:'flower' as const,type:s.flower_type,name:titleCase(s.flower_type)+', with love',created:s.planted_at,watered:s.watered_at,opened:s.opened_at})),
  ...gifts.map(g=>({id:g.id,kind:'gift' as const,type:g.kind,name:giftNames[g.kind],created:g.created_at,watered:null,opened:g.claimed_at})),
  ...wishes.map(w=>({id:w.id,kind:'wish' as const,type:'wish',name:'A wish on a shooting star',created:w.made_at,watered:null,opened:w.made_at}))
 ].sort((a,b)=>Number(!b.opened)-Number(!a.opened)||Date.parse(b.opened??b.created)-Date.parse(a.opened??a.created)||a.id.localeCompare(b.id));
 const visible=timeline.filter(m=>filter==='All'||m.kind===({Flowers:'flower',Gifts:'gift',Wishes:'wish'} as const)[filter]);
 return <><div className="collection-tabs" role="group" aria-label="Filter memories">{(['All','Flowers','Gifts','Wishes'] as const).map(f=><button key={f} aria-pressed={filter===f} className={filter===f?'selected':''} onClick={()=>setFilter(f)}>{f}</button>)}</div>
 {visible.length?<div className="memory-grid">{visible.map(m=><button className="collection-card" key={m.kind+m.id} onClick={()=>m.kind==='wish'?setWish(wishes.find(w=>w.id===m.id)??null):onOpen(m.id,m.kind,m.name,m.created,m.watered,m.opened)}>
 {m.kind==='wish'?<WishStarPicture/>:m.kind==='flower'?<svg viewBox="-60 -110 120 140" aria-hidden="true"><Flower type={m.type}/></svg>:<ItemPicture kind={m.type} gift/>}
 <h3>{m.name}</h3><span>{m.kind==='wish'?`Wished by ${wisher[wishes.find(w=>w.id===m.id)?.wished_by??'GARDENER']} · ${collectedDate.format(new Date(m.created))}`:m.opened?'Collected '+collectedDate.format(new Date(m.opened)):'Ready to open'}</span><small>{member?'Open this memory':'A private memory'}</small></button>)}</div>:
 <Empty icon="book" title={timeline.length?'No '+filter.toLowerCase()+' collected yet':'The first page is still waiting'} text="Bloomed flowers, discovered surprises and wishes made on shooting stars will find a forever home here."/>}
 {wish&&<Modal title="Written in the stars" subtitle={`A wish ${wisher[wish.wished_by]} made on a shooting star.`} onClose={()=>setWish(null)}>
  <article className="wish-memory"><WishWriting text={wish.wish}/><p className="wish-memory-text">“{wish.wish}”</p>
   <div className="memory-dates"><span>Wished {collectedDate.format(new Date(wish.made_at))}</span></div></article></Modal>}
 {!member&&<p className="privacy-note"><Icon name="lock" size={15}/>Private memories are only available to Labib and Mehezad.</p>}</>;
}

/** A little pixel shooting star for a wish's card. */
function WishStarPicture(){
 const trail=['#fff1b8','#ffe08a','#ffc58a','#ffa3c4','#e0a8f0','#c9a6ff','#a8c8f0','#8fd8e8'];
 return <svg viewBox="0 0 48 40" aria-hidden="true" shapeRendering="crispEdges" style={{background:'radial-gradient(circle at 70% 30%,#3d3170,#1d1a3c)',borderRadius:12}}>
  {[[6,8],[42,33],[12,31],[22,5],[27,35],[40,22]].map(([x,y],i)=><rect key={i} x={x} y={y} width="1" height="1" fill="#fff8e0" opacity=".7"/>)}
  {/* An unbroken streak running down and to the left of the star, thinning and cooling as it goes. */}
  {Array.from({length:16},(_,i)=><rect key={i} x={29-i*1.5} y={16+i} width={Math.max(1,3-i/5)} height={i<6?2:1}
   fill={trail[Math.min(trail.length-1,Math.floor(i/2))]} opacity={1-i/18}/>)}
  {[[20,26],[14,31],[24,24]].map(([x,y],i)=><rect key={'d'+i} x={x} y={y} width="1" height="1" fill={trail[i*3]} opacity=".8"/>)}
  <rect x="28" y="12" width="8" height="2" fill="#ffe7a3"/><rect x="31" y="9" width="2" height="8" fill="#ffe7a3"/>
  <rect x="26" y="12.5" width="1" height="1" fill="#ffd27a"/><rect x="37" y="12.5" width="1" height="1" fill="#ffd27a"/>
  <rect x="31.5" y="7" width="1" height="1" fill="#ffd27a"/><rect x="31.5" y="18" width="1" height="1" fill="#ffd27a"/>
  <rect x="30" y="11" width="4" height="4" fill="#fffdf2"/>
 </svg>;
}

/** The wish in the sky's own pixel letters, twinkling softly. */
function WishWriting({text}:{text:string}){
 const ref=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
  const el=ref.current,ctx=el?.getContext('2d');
  if(!el||!ctx)return;
  const w=el.clientWidth||320,h=Math.round(w*.62),dpr=Math.min(2,window.devicePixelRatio||1);
  el.style.height=h+'px';el.width=Math.round(w*dpr);el.height=Math.round(h*dpr);
  const layout=layoutWish(text,w,h*1.35),shift=(h-layout.height)/2-layout.top;
  const still=matchMedia('(prefers-reduced-motion: reduce)').matches,start=performance.now();
  let frame=0;
  const draw=()=>{
   ctx.setTransform(dpr,0,0,dpr,0,shift*dpr);ctx.clearRect(0,-shift,w,h);
   paintWishCard(ctx,layout,still?0:(performance.now()-start)/1000);
   if(!still)frame=requestAnimationFrame(draw);
  };
  draw();
  return ()=>cancelAnimationFrame(frame);
 },[text]);
 return <canvas ref={ref} className="wish-writing" aria-hidden="true"/>;
}
