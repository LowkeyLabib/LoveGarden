import Modal from './Modal';
import art from '../garden/atlas.json';
import WishStar from './WishStar';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import type { GardenState, Seed, Gift } from '../lib/types';
import { growth, clockState } from '../lib/clock.mjs';
import {isActiveFlower,departingFlowers,FLOWER_FADE_MS} from '../lib/flowers';
import PhaserGarden,{type TouchPoint,type TouchTargets,type ViewBridge} from '../migration/PhaserGarden';
import {previewLight} from '../migration/preview';
import { Icon } from './Art';
import StormScene from './StormScene';
import { PixelSprite } from '../garden/PixelSprite';
import {wardrobeLayers} from '../garden/characterFrames';
import {useCharacters} from '../garden/useCharacters';
import catFrames from '../garden/shontuFrames.json';
import {kittenArt} from '../garden/kitten';
import {CharacterSprite} from '../garden/CharacterSprite';
import {rainUmbrella} from '../garden/gardenTouches';
import {DecorationLights,PondLife,SceneryLife,MushroomFireflies} from '../garden/DecorationDetails';
import {connectGardenCamera,type Camera} from '../garden/camera';
import { iso, spots, hidingPlaces, decorSlots, scenery, gardenBounds, availablePondSpots, spotById, fitsDecorationBay, visibleLandSpots, clearingBlocked } from '../garden/world';
export { spots, hidingPlaces, decorSlots } from '../garden/world';

type Props={onCancelPlacement?:()=>void;chime:()=>void;phaser?:boolean;homeView?:Camera;state:GardenState;now:number;onSpot:(n:number)=>void;onSeed:(s:Seed)=>void;onGift:(g:Gift)=>void;onPlace:(slot:number)=>void;onMove:(id:string)=>void;placing:string|null};
type Effect={id:string;x:number;y:number;kind:'water'|'bloom'|'gift'};
const diamond='0,-15 29,0 0,15 -29,0';
const cameraHintKey='lovegarden.camera-hint-dismissed';
function positionTouch(target:SVGGElement|null,point:TouchPoint|undefined,zoom=1){
 if(!target)return;
 target.setAttribute('visibility',point?'visible':'hidden');
 target.setAttribute('tabindex',point?'0':'-1');
 if(!point)return;
 target.setAttribute('transform',`translate(${point.x} ${point.y})`);
 const radius=Math.max(12,22/zoom);
 const hit=target.firstElementChild!;
 hit.setAttribute('x',String(-radius));hit.setAttribute('y',String(-radius));
 hit.setAttribute('width',String(radius*2));hit.setAttribute('height',String(radius*2));
}
export default function Garden({chime,phaser=false,homeView,state,now,onSpot,onSeed,onGift,onPlace,onMove,onCancelPlacement,placing}:Props){
 const [engineFailed,setEngineFailed]=useState(false);
 const onEngineError=useCallback(()=>setEngineFailed(true),[]);
 const canvas=phaser&&!engineFailed;
 const bridge=useRef<ViewBridge>({}).current;
 const {poses:characters,cat,kitten,shontuIsSleeping,peekAtShontu}=useCharacters(state,now,!canvas);
 const shontuTarget=useRef<SVGGElement>(null),boomboxTarget=useRef<SVGGElement>(null);
 const lastTargets=useRef<TouchTargets>({});
 const boxPlaying=state.role==='CARETAKER'&&state.boombox&&state.musicPlaying;
 useLayoutEffect(()=>{
  bridge.paintTouches=({shontu,boombox})=>{
   lastTargets.current={shontu,boombox};
   positionTouch(shontuTarget.current,shontu,bridge.view?.zoom);
   positionTouch(boomboxTarget.current,boombox,bridge.view?.zoom);
  };
  return ()=>{bridge.paintTouches=undefined;};
 },[bridge]);
 useLayoutEffect(()=>{
  if(canvas)return;
  const box=boxPlaying?characters.find(actor=>actor.boombox):undefined;
  bridge.paintTouches?.({shontu:cat&&shontuIsSleeping?{x:cat.x,y:cat.y-9}:undefined,
   boombox:box?{x:box.x+13,y:box.y-5}:undefined});
 },[bridge,canvas,cat,characters,boxPlaying,shontuIsSleeping]);
 const boxReady=useRef(false);
 useEffect(()=>{
  if(!state.boombox||canvas){boxReady.current=false;return;}
  if(!boxReady.current&&characters.some(actor=>actor.boombox)&&characters.every(actor=>actor.pose==='sit')){
   boxReady.current=true;window.dispatchEvent(new Event('boombox-seated'));
  }
 },[state.boombox,canvas,characters]);
 const wardrobes=useMemo(()=>wardrobeLayers(state.fashion),[state.fashion]);
 const ref=useRef<SVGSVGElement>(null);
 const camera=useRef<ReturnType<typeof connectGardenCamera>>(null);
 const [showCameraHint,setShowCameraHint]=useState(()=>{
  try{return localStorage.getItem(cameraHintKey)!=='1';}catch{return true;}
 });
 useLayoutEffect(()=>{
  const controls=connectGardenCamera(ref.current!,()=>{
   setShowCameraHint(false);
   try{localStorage.setItem(cameraHintKey,'1');}catch{/* Storage may be unavailable. */}
  },(x,y,zoom,{width,height})=>{
   bridge.view={x,y,zoom,width,height};
   if(canvas)bridge.scene?.setView(bridge.view);
   bridge.paintTouches?.(lastTargets.current);
  },new URLSearchParams(location.search).get('view')==='overview',homeView);
  camera.current=controls;
  return ()=>{controls.dispose();camera.current=null;};
 },[canvas,bridge,homeView]);
 const visiblePlants=useRef<Seed[]|null>(null);
 const [departures,setDepartures]=useState<{seed:Seed;stage:number;until:number}[]>([]);
 const [awake,setAwake]=useState(document.visibilityState==='visible');
 useEffect(()=>{const visibility=()=>{visiblePlants.current=null;setDepartures([]);setAwake(document.visibilityState==='visible');};document.addEventListener('visibilitychange',visibility);return()=>document.removeEventListener('visibilitychange',visibility);},[]);
 useEffect(()=>{
  if(!awake){visiblePlants.current=null;return;}
  const leaving=departingFlowers(visiblePlants.current,state.seeds,now);
  visiblePlants.current=state.seeds.filter(seed=>isActiveFlower(seed,now));
  if(leaving.length&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches)setDepartures(old=>[...old,...leaving.map(seed=>({seed,stage:!seed.watered_at?0:growth(seed.watered_at,now,state.epoch)===1?3:growth(seed.watered_at,now,state.epoch)<.33?1:2,until:performance.now()+FLOWER_FADE_MS}))]);
 },[state.seeds,state.epoch,state.angryMode,now,awake]);
 useEffect(()=>{if(!departures.length)return;const timer=window.setTimeout(()=>setDepartures(old=>old.filter(item=>item.until>performance.now())),Math.max(0,Math.min(...departures.map(item=>item.until))-performance.now()));return()=>window.clearTimeout(timer);},[departures]);
 const [effects,setEffects]=useState<Effect[]>([]);
 const previous=useRef<Map<string,{watered:boolean;bloom:boolean;claimed:boolean}>|null>(null);
 const cycle=clockState(now,state.epoch);
 const lighting=previewLight?Number(previewLight==='night'):state.rainbowMode?0:cycle.night;
 const placingItem=state.inventory.find(item=>item.id===placing);
 const placingSize=state.catalog.find(item=>item.id===placingItem?.catalog_id)?.placement_size??0;
 const [inspectedId,setInspectedId]=useState<string|null>(null);
 const owned=new Set(state.role==='CARETAKER'?state.inventory.map(item=>item.id):[]);
 const inspected=state.decorations.find(d=>d.inventory_id===inspectedId&&owned.has(d.inventory_id));
 const occupiedBays=new Set(state.decorations.map(d=>d.slot));
 const waterSpots=useMemo(()=>availablePondSpots(state.decorations),[state.decorations]);
 const activeSeeds=useMemo(()=>new Map(state.seeds.filter(seed=>isActiveFlower(seed,now)).map(seed=>[seed.spot,seed])),[state.seeds,now]);
 const destinations=placingItem?decorSlots.map((point,slot)=>({point,slot})).filter(({point,slot})=>
  !occupiedBays.has(slot)&&!clearingBlocked(slot,activeSeeds)&&fitsDecorationBay(point.capacity,placingItem.catalog_id,placingSize)):[];
 const pondOccupied=inspected?.catalog_id==='koi-pond'&&waterSpots.some(s=>s.pondSlot===inspected.slot&&activeSeeds.has(s.id));
 // Feedback observes public state transitions; rewards and growth remain authoritative.
 useEffect(()=>{
  const next=new Map<string,{watered:boolean;bloom:boolean;claimed:boolean}>(), additions:Effect[]=[];
  for(const seed of state.seeds.filter(seed=>isActiveFlower(seed,now))){const value={watered:!!seed.watered_at,bloom:growth(seed.watered_at,now,state.epoch)===1,claimed:false};next.set(seed.id,value);const old=previous.current?.get(seed.id),p=spotById.get(seed.spot);if(old&&p){if(!old.watered&&value.watered)additions.push({...p,id:seed.id,kind:'water'});else if(!old.bloom&&value.bloom)additions.push({...p,id:seed.id,kind:'bloom'});}}
  for(const gift of state.gifts){const value={watered:false,bloom:false,claimed:!!gift.claimed_at};next.set(gift.id,value);const old=previous.current?.get(gift.id),p=hidingPlaces[gift.location];if(old&&!old.claimed&&value.claimed&&p)additions.push({id:gift.id,...p,kind:'gift'});}
  previous.current=next;if(additions.length)setEffects(e=>[...e,...additions]);
 },[state.seeds,state.gifts,state.epoch,now]);
 useEffect(()=>{if(!effects.length)return;const timeout=window.setTimeout(()=>setEffects([]),1500);return()=>window.clearTimeout(timeout);},[effects]);
 const objectProps=(label:string,action:()=>void,placement=false)=>placing&&!placement?{}:({role:'button',tabIndex:0,'aria-label':label,className:'world-object',onClick:action,onKeyDown:(e:KeyboardEvent)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();action();}}});
 const objects:{key:string;y:number;x:number;node:ReactNode}[]=canvas?[]:scenery.map((s,i)=>({key:`scene-${i}`,x:s.x,y:s.y,node:<g className={s.name==='butterfly-small'?'garden-butterfly':undefined} style={{animationDelay:`${-i*.37}s`}}><PixelSprite {...s}/></g>}));
 for(const spot of visibleLandSpots(activeSeeds)){const seed=activeSeeds.get(spot.id);const value=seed?growth(seed.watered_at,now,state.epoch):0;const stage=!seed?.watered_at?0:value===1?3:value<.33?1:2;const status=!seed?.watered_at?'needs water':stage===3?'in bloom':stage===1?'sprouting':'budding';
  objects.push({key:`plot-${spot.id}`,x:spot.x,y:spot.y,node:<g transform={`translate(${spot.x} ${spot.y})`}><g {...objectProps(seed?`Plot ${spot.id+1}: ${seed.flower_type}, ${status}`:`Empty plot ${spot.id+1}${state.role==='GARDENER'?', plant a memory':''}`,()=>seed?onSeed(seed):onSpot(spot.id))}>
   <polygon points={diamond} className="plot-focus"/>{seed&&<rect x="-16" y="-38" width="32" height="42" fill="transparent"/>}</g>
   {seed?<>{!canvas&&<PixelSprite name={`flower-${seed.flower_type}-${stage}`}/>}{stage===3&&!seed.opened_at&&<path className="bloom-spark" d="M17-33v6m-3-3h6" stroke="#fff1ad" strokeWidth="2"/>}{!seed.watered_at&&state.role==='CARETAKER'&&<path d="m13-18 3-5 3 5v3h-6Z" fill="#bcf0ee" stroke="#38677e"/>}</>:!canvas&&<PixelSprite name="marker" x={16} y={-1}/>}
   <title>{seed?`${seed.flower_type} · ${status}`:`Plot ${spot.id+1}`}</title>
  </g>});
 }
 for(const {seed,stage} of departures){const p=spotById.get(seed.spot);if(p&&(!("pondSlot" in p)||waterSpots.some(w=>w.id===p.id))&&!state.seeds.some(s=>s.spot===seed.spot&&isActiveFlower(s,now)))objects.push({key:'departing-'+seed.id,x:p.x,y:"pondSlot" in p&&p.pondSlot!==null?Math.max(p.y,decorSlots[p.pondSlot].y+1):p.y,node:<g transform={`translate(${p.x} ${p.y})`} pointerEvents="none" aria-hidden="true"><g className="flower-departure"><PixelSprite name={`flower-${seed.flower_type}-${stage}`}/>{[-15,-7,1,9,17].map((x,i)=><g key={x} transform={`translate(${x} ${-17-i%3*7})`}><path className="departure-petal" d="M0 0h3v2H1v1H0Z" fill={seed.flower_type==='bluebell'?'#b8d8e3':seed.flower_type==='daisy'?'#f7dfa3':'#efbacb'} style={{animationDelay:`${i*.09}s`}}/></g>)}</g></g>});}
 for(const spot of waterSpots){
  const seed=activeSeeds.get(spot.id);
  const value=seed?growth(seed.watered_at,now,state.epoch):0;
  const stage=!seed?.watered_at?0:value===1?3:value<.33?1:2;
  const depth=spot.pondSlot===null?spot.y:Math.max(spot.y,decorSlots[spot.pondSlot].y+1);
  const label=seed?`${spot.name} · ${seed.flower_type}${stage===3?' in bloom':''}`:spot.name;
  objects.push({key:`water-${spot.id}`,x:spot.x,y:depth,node:<g transform={`translate(${spot.x} ${spot.y})`}>
   {seed||state.role==='GARDENER'?<g {...objectProps(label,()=>seed?onSeed(seed):onSpot(spot.id))}>
    <ellipse className="plot-focus" rx="9" ry="6"/>
    {seed&&<rect x="-7" y="-15" width="14" height="14" fill="transparent"/>}
   </g>:null}
   {!canvas&&(seed?<PixelSprite name={`flower-${seed.flower_type}-${stage}`}/>:<PixelSprite name="lily-spot"/>)}
   {seed&&stage===3&&<path className="pond-glimmer" d="M-11 4h6m11-2h5" stroke="#c7e0d1" fill="none" pointerEvents="none"/>}
   {seed?.flower_type==='moon-lily'&&stage===3&&<circle cy="-10" r="17" fill="url(#lily-light)" opacity={lighting} pointerEvents="none"/>}
  </g>});
 }
 for(const gift of state.gifts){const p=hidingPlaces[gift.location];if(!p||gift.claimed_at)continue;objects.push({key:gift.id,...p,node:<g transform={`translate(${p.x} ${p.y})`}><g {...objectProps(`Discover ${gift.kind} ${p.name.toLowerCase()}`,()=>onGift(gift))}><rect className="gift-focus" x="-19" y="-38" width="38" height="45" rx="2"/></g>{!canvas&&<PixelSprite name={`gift-${gift.kind}`}/>}<path className="bloom-spark" d="M18-32v6m-3-3h6" stroke="#fff1ad" strokeWidth="2"/></g>});}
 for(const decoration of state.decorations){const p=decorSlots[decoration.slot];if(p&&(!canvas||decoration.catalog_id==='koi-pond'))objects.push({key:decoration.inventory_id,...p,node:<g data-decoration={decoration.catalog_id} data-slot={decoration.slot} transform={`translate(${p.x} ${p.y})`}>{!canvas&&<PixelSprite name={decoration.catalog_id}/>}{decoration.catalog_id==='koi-pond'&&<PondLife/>}</g>});}
 if(!canvas&&kitten){
  const {x,y,depth,cell,flip}=kitten;
  objects.push({key:'kitten',x,y:depth,node:<g pointerEvents="none" transform={`translate(${x} ${y}) scale(${flip?-.5:.5} .5)`}><svg x={-20} y={-30} width={40} height={36} viewBox={`${cell%8*40} ${Math.floor(cell/8)*36} 40 36`} overflow="hidden"><image href="/art/kitten.png" width={320} height={kittenArt.length*36}/></svg></g>});
  if(kitten.petal){
   const petal=kitten.petal;
   objects.push({key:'kitten-petal',x:petal.x,y:depth+.05,node:<path pointerEvents="none" transform={`translate(${Math.round(petal.x)} ${Math.round(petal.y)})`} d="M1 0h1v1h1v1H2v1H1V2H0V1h1Z" fill="#f5acc6" opacity={petal.opacity}/>});
  }
 }
 if(!canvas&&cat){
  const row=catFrames.indexOf(cat.art),col=['se','sw','ne','nw'].indexOf(cat.direction)*4+cat.frame;
  objects.push({key:'shontu',x:cat.x,y:cat.depth,node:<g pointerEvents="none" transform={`translate(${cat.x-cat.lift*.3} ${cat.y-cat.lift}) scale(.85)`}><svg x={-24} y={-49} width={48} height={56} viewBox={`${col*48} ${row*56} 48 56`} overflow="hidden"><image href="/art/shontu.png" width={768} height={catFrames.length*56}/></svg></g>});
 }
 if(!canvas)for(const character of characters)objects.push({key:`character-${character.person}`,x:character.x,y:character.depth,node:<><CharacterSprite character={character} layers={wardrobes[character.person]}/>{character.boombox&&<g aria-hidden="true" pointerEvents="none" transform={`translate(${character.x+6} ${character.y-9})`}><rect width="15" height="8" rx="1" fill="#342d38"/><path d="M4 0v-3h7v3" fill="none" stroke="#342d38"/><circle cx="4" cy="4" r="2" fill="#c9a780"/><circle cx="11" cy="4" r="2" fill="#c9a780"/>{state.musicPlaying&&<path d="M16-1v-6l4 1" stroke="#ffe5a7" fill="none"/>}</g>}{state.angryMode&&!state.boombox&&character.person==='mehezad'&&character.pose==='sit'&&<g aria-hidden="true" pointerEvents="none" transform={`translate(${Math.round(character.x)} ${Math.round(character.y)})`}>
  {rainUmbrella.map(([x,y,width,height,color],i)=><rect key={i} {...{x,y,width,height}} fill={'#'+color.toString(16)}/>)}
 </g>}</>});
 objects.sort((a,b)=>a.y-b.y||a.x-b.x);
 const cottages=scenery.filter(s=>s.name==='cottage').concat(state.decorations.filter(d=>d.catalog_id==='cottage'&&decorSlots[d.slot]).map(d=>({name:'cottage',...decorSlots[d.slot]}))); 
 const lamps=scenery.filter(s=>s.name==='lantern').concat(state.decorations.filter(d=>d.catalog_id==='lantern'&&decorSlots[d.slot]).map(d=>({name:'lantern',...decorSlots[d.slot]})));
 return <div className="garden-world" data-boombox={!!state.boombox} style={{'--night':lighting} as CSSProperties} data-light={cycle.day?'day':'night'} data-sleeping={!awake} data-angry={state.angryMode} data-rainbow={state.rainbowMode}>
 {canvas&&<PhaserGarden state={state} now={now} bridge={bridge} onError={onEngineError}/>}
 <svg ref={ref} style={canvas?{position:'absolute',inset:0}:undefined} className="garden-canvas" aria-label={state.angryMode?"Rain Mode: the garden under falling rain.":"Interactive isometric LoveGarden. Drag to explore; pinch, scroll, or use buttons to zoom."}>
  <title>Mehezad and Labib's LoveGarden</title>
  <defs><radialGradient id="lily-light"><stop stopColor="#c0baff" stopOpacity=".62"/><stop offset="1" stopColor="#9289ed" stopOpacity="0"/></radialGradient></defs>
  <defs><radialGradient id="lamp-light"><stop stopColor="#ffda78" stopOpacity=".5"/><stop offset="1" stopColor="#ffd879" stopOpacity="0"/></radialGradient></defs>
  <rect x={gardenBounds.x-1600} y={gardenBounds.y-1000} width={4480} height={2728} fill="transparent" aria-hidden="true"/>
  <> 
  {!canvas&&<>{state.rainbowMode&&<image href="/art/rainbow.png" width="720" height="450" style={{imageRendering:'pixelated'}} pointerEvents="none"/>}
  <image href="/art/terrain.png" {...gardenBounds} style={{imageRendering:'pixelated'}} pointerEvents="none"/>
  <g transform={`translate(${iso(-2.8,11).x} ${iso(-2.8,11).y})`}><PondLife main/></g>
  <g pointerEvents="none" opacity={.8-lighting*.5}>{[[2.3,10],[3.2,11.5],[4.4,11.5],[3,12.4]].map(([u,v],i)=>{const p=iso(u,v);return <g key={i} transform={`translate(${p.x} ${p.y})`}><path className="pond-glimmer" d="M-6 0h4m3 1h6m-2 2h3" fill="none" stroke="#d2e6ce" strokeWidth="1" style={{animationDelay:`${-i*1.3}s`}}/></g>;})}</g>
  {spots.map(p=><PixelSprite key={p.id} name="plot" x={p.x} y={p.y}/>)}</>}
  {!placing&&!state.noDataMode&&<>
   {!state.angryMode&&<g ref={shontuTarget} visibility="hidden" {...objectProps('Peek at sleeping Shontu',()=>canvas?bridge.scene?.peekAtShontu():peekAtShontu())}><rect className="garden-touch-hit" rx="8"/></g>}
   {boxPlaying&&<g ref={boomboxTarget} visibility="hidden" {...objectProps('Show the playing song title',()=>window.dispatchEvent(new Event('boombox-show-title')))}><rect className="garden-touch-hit" rx="8"/></g>}
  </>}
  {!placing&&state.decorations.filter(d=>owned.has(d.inventory_id)&&decorSlots[d.slot]).sort((a,b)=>decorSlots[a.slot].y-decorSlots[b.slot].y).map(d=>{
   const p=decorSlots[d.slot],f=d.catalog_id==='cat-house'?{anchorX:40,anchorY:51,w:84,h:80}:art.frames[d.catalog_id as keyof typeof art.frames];
   if(!p||!f)return null;
   const name=state.catalog.find(c=>c.id===d.catalog_id)?.name??d.catalog_id;
   return <g key={d.inventory_id} transform={`translate(${p.x} ${p.y})`} {...objectProps(`Manage ${name}`,()=>setInspectedId(d.inventory_id))}>
    <rect className="decoration-hit" x={-f.anchorX+2} y={-f.anchorY+2} width={f.w-4} height={f.h-4} rx={5}/>
    <title>{name}</title></g>;
  })}
  {objects.map(o=><g key={o.key}>{o.node}</g>)}
  {!canvas&&<><rect className="dusk-veil" x="-1000" y="-1000" width="3000" height="3000" fill="#f3bc9b" opacity={cycle.day?Math.sin(lighting*Math.PI)*.14:0} pointerEvents="none"/>
  <rect className="night-veil" x="-1000" y="-1000" width="3000" height="3000" fill="#25334f" opacity={lighting*.46} pointerEvents="none"/></>}
  <g opacity={lighting} pointerEvents="none">{state.decorations.map(d=>{const p=decorSlots[d.slot];return p&&<DecorationLights key={d.inventory_id} kind={d.catalog_id} {...p}/>;})}</g>
  <g opacity={lighting} pointerEvents="none">{state.decorations.filter(d=>d.catalog_id==='glowing-mushrooms').slice(0,5).map(d=>{const p=decorSlots[d.slot];return p&&<MushroomFireflies key={d.inventory_id} {...p}/>;})}</g>
  <g pointerEvents="none">
   {scenery.filter(s=>s.name==='cherry'||s.name==='birdhouse').slice(0,6).map((s,i)=><SceneryLife key={i} kind={s.name} {...s}/>)}
   {state.decorations.filter(d=>['birdhouse','garden-birdhouse','cherry-blossom-tree'].includes(d.catalog_id)).slice(0,6).map(d=>{const p=decorSlots[d.slot];return p&&<SceneryLife key={d.inventory_id} kind={d.catalog_id} {...p}/>;})}
  </g>
  {!canvas&&<g opacity={lighting} pointerEvents="none">{lamps.map((p,i)=><g key={i}><circle cx={p.x+11} cy={p.y-32} r="29" fill="url(#lamp-light)"/><rect x={p.x+7} y={p.y-35} width="8" height="10" fill="#ffe6a1" className="pixel-glow"/></g>)}{cottages.map((p,i)=><g key={i} transform={`translate(${p.x} ${p.y})`}><circle cx="14" cy="-20" r="16" fill="url(#lamp-light)"/></g>)}{Array.from({length:12},(_,i)=><rect key={i} className="pixel-firefly" x={165+i*27} y={183+(i*37)%130} width="2" height="2" fill="#fff1ab" style={{animationDelay:`${-i*.7}s`}}/>)}</g>}
  <g opacity={1-lighting*.75} pointerEvents="none">{[[569,160],[583,179],[555,170],[351,317],[371,320]].map(([x,y],i)=><g key={i} transform={`translate(${x} ${y})`}><path className="garden-petal" d="M0 0h3v1h-1v2H0Z" fill="#f6c6d0" style={{animationDelay:`${-i*3.3}s`}}/></g>)}</g>
  {placingItem&&destinations.map(({point:p,slot:i})=><g key={i} transform={`translate(${p.x} ${p.y})`} {...objectProps(`Place decoration in slot ${i+1}`,()=>onPlace(i),true)}><polygon points={diamond} className="placement-target"/><text className="slot-number" textAnchor="middle" y="4">{i+1}</text></g>)}
  <g pointerEvents="none">{effects.map((effect,i)=><g key={`${effect.id}-${i}`} transform={`translate(${effect.x} ${effect.y-20})`}><g className="world-feedback">{[-12,-5,2,9,16].map((x,n)=><rect key={x} x={x} y={-n%3*5} width="3" height={effect.kind==='water'?6:3} fill={effect.kind==='water'?'#b9f2f2':'#ffe6a0'}/>)}<text textAnchor="middle" y="-18">{effect.kind==='water'?'Watered':effect.kind==='bloom'?'In bloom!':'Discovered!'}</text></g></g>)}</g>
 {!canvas&&state.angryMode&&<StormScene terrain={false}/>}
 </>
 </svg>
 {canvas&&awake&&!cycle.day&&!state.angryMode&&!state.rainbowMode&&!state.noDataMode&&<WishStar key={state.role} bridge={bridge} player={state.role==="GARDENER"||state.role==="CARETAKER"} chime={chime}/>}
 <div className="hud hud-zoom"><button aria-label="Zoom out" title="Zoom out" onClick={()=>camera.current?.zoom(1/1.2)}><Icon name="minus" size={17}/></button><button aria-label="Reset view" title="Reset view" onClick={()=>camera.current?.reset()}><Icon name="reset" size={16}/></button><button aria-label="Zoom in" title="Zoom in" onClick={()=>camera.current?.zoom(1.2)}><Icon name="plus" size={17}/></button></div>
 {showCameraHint&&!state.angryMode&&!placing&&<div className="hud hud-hint"><span>Drag to explore • Scroll to zoom</span><span>Drag to explore • Pinch to zoom</span></div>}
 {placing&&<div className="hud hud-placement"><span role="status">{destinations.length?'Choose a numbered diamond':'No compatible clearing is free.'}</span><button onClick={onCancelPlacement}>Cancel</button></div>}
 {inspected&&!placing&&<Modal title={state.catalog.find(c=>c.id===inspected.catalog_id)?.name??'Decoration'} onClose={()=>setInspectedId(null)}>
   {pondOccupied?<p>Let the lilies finish blooming and clear the pond before moving it.</p>:<p>Choose an empty clearing for this decoration.</p>}
   <button className="primary full" disabled={pondOccupied} onClick={()=>{setInspectedId(null);onMove(inspected.inventory_id);}}>Move decoration</button>
  </Modal>}
 </div>;
}


