import Modal from './Modal';
import {decorationArt} from '../garden/gardenArt';
import WishStar from './WishStar';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, MouseEvent, ReactNode } from 'react';
import type { GardenState, Seed, Gift } from '../lib/types';
import { growth, clockState } from '../lib/clock.mjs';
import {isActiveFlower,departingFlowers,FLOWER_FADE_MS} from '../lib/flowers';
import PhaserGarden,{type TouchPoint,type TouchTargets,type ViewBridge} from '../migration/PhaserGarden';
import {castReview,environmentReview,previewLight,previewSwing} from '../migration/preview';
import {swingPromptMs,swingSheet,swingTogether} from '../garden/swing';
import { Icon } from './Art';
import { PixelSprite } from '../garden/PixelSprite';
import { DecorationSprite } from '../garden/DecorationSprite';
import { CastReviewControls } from './CastReviewControls';
import {castReviewCamera} from '../garden/castReview';
import {DecorationLights,PondLife,SceneryLife,MushroomFireflies} from '../garden/DecorationDetails';
import {connectGardenCamera,type Camera} from '../garden/camera';
import { iso, spots, giftPoint, giftRadius, scenery, fencePosts, gardenBounds, availablePondSpots, spotById, visibleLandSpots, decorationPoint, groundPoint, placementRadius, waterSpotDepth } from '../garden/world';
import {placementBlocker,type Placeable,type PlacementPoint} from '../garden/decorationPlacement';
export { spots, hidingPlaces, decorSlots } from '../garden/world';

type Props={onSwing?:(decoration:string)=>Promise<unknown>;onWish?:(wish:string)=>Promise<unknown>;onCancelPlacement?:()=>void;chime:()=>void;homeView?:Camera;state:GardenState;now:number;onSpot:(n:number)=>void;onSeed:(s:Seed)=>void;onGift:(g:Gift)=>void;onPlace:(point:PlacementPoint,facing:number)=>void;hidingGift?:boolean;onHideAt?:(point:PlacementPoint)=>void;onCancelHide?:()=>void;placingBusy?:boolean;onMove:(id:string)=>void;placing:string|null};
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
export default function Garden({onSwing,onWish,chime,homeView,state,now,onSpot,onSeed,onGift,onPlace,onMove,onCancelPlacement,placing,placingBusy,hidingGift=false,onHideAt,onCancelHide}:Props){
 // If the engine fails to load, try once more; after that the garden area stays empty.
 const [engineFailures,setEngineFailures]=useState(0);
 const onEngineError=useCallback(()=>setEngineFailures(n=>n+1),[]);
 const bridge=useRef<ViewBridge>({}).current;
 const shontuTarget=useRef<SVGGElement>(null),boomboxTarget=useRef<SVGGElement>(null);
 const lastTargets=useRef<TouchTargets>({});
 const boxPlaying=state.role==='CARETAKER'&&state.boombox&&state.musicPlaying;
 // "Swing together": tapping the garden swing offers a small button just above it for a few seconds.
 const swingPrompt=useRef<HTMLDivElement>(null);
 const placeSwingPrompt=useRef(()=>{});
 const [swingAsk,setSwingAsk]=useState<{decoration:string;x:number;y:number}|null>(null);
 const [swingBusy,setSwingBusy]=useState(false);
 placeSwingPrompt.current=()=>{
  const el=swingPrompt.current,view=bridge.view;
  if(!el||!swingAsk||!view)return;
  el.style.left=(swingAsk.x-view.x)*view.zoom+view.width/2+'px';
  el.style.top=(swingAsk.y-view.y)*view.zoom+view.height/2+'px';
 };
 useLayoutEffect(()=>placeSwingPrompt.current(),[swingAsk]);
 useEffect(()=>{
  if(!swingAsk||swingBusy)return;
  const timeout=window.setTimeout(()=>setSwingAsk(null),swingPromptMs);
  return ()=>window.clearTimeout(timeout);
 },[swingAsk,swingBusy]);
 useLayoutEffect(()=>{
  bridge.paintTouches=({shontu,boombox})=>{
   lastTargets.current={shontu,boombox};
   placeSwingPrompt.current();
   positionTouch(shontuTarget.current,shontu,bridge.view?.zoom);
   positionTouch(boomboxTarget.current,boombox,bridge.view?.zoom);
  };
  return ()=>{bridge.paintTouches=undefined;};
 },[bridge]);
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
   bridge.scene?.setView(bridge.view);
   bridge.paintTouches?.(lastTargets.current);
  },new URLSearchParams(location.search).get('view')==='overview',homeView??(castReview?castReviewCamera:undefined));
  camera.current=controls;
  return ()=>{controls.dispose();camera.current=null;};
 },[bridge,homeView]);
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
 // Choosing a spot on the ground works the same for a decoration and for a gift being hidden.
 const placingItem=hidingGift?undefined:state.inventory.find(item=>item.id===placing);
 const placeable:Placeable|undefined=hidingGift?{gift:true}:placingItem;
 const placeId=hidingGift?'gift':placingItem?.id;
 const choosing=!!placing||hidingGift;
 const [placement,setPlacement]=useState<{id:string;point:PlacementPoint;facing:number}|null>(null);
 useEffect(()=>setPlacement(null),[placing,hidingGift]);
 const moved=hidingGift?undefined:state.decorations.find(d=>d.inventory_id===placing);
 const candidate=placement&&placement.id===placeId?placement:null;
 const facing=candidate?.facing??moved?.facing??0;
 const blocker=candidate&&placeable?placementBlocker(candidate.point,placeable,state,now):null;
 const placeRadius=placingItem?placementRadius(placingItem.catalog_id):giftRadius;
 const confirmPlacement=(point:PlacementPoint)=>hidingGift?onHideAt?.(point):onPlace(point,facing);
 const cancelPlacement=()=>hidingGift?onCancelHide?.():onCancelPlacement?.();
 function selectPlacement(event:MouseEvent<SVGRectElement>){
  if(!placeId||placingBusy)return;
  const matrix=event.currentTarget.getScreenCTM();
  if(!matrix)return;
  const screen=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
  const {u,v}=groundPoint(screen.x,screen.y);
  setPlacement({id:placeId,point:{u:Number(u.toFixed(3)),v:Number(v.toFixed(3))},facing});
 }
 function nudgePlacement(event:KeyboardEvent<SVGRectElement>){
  if(!placeId||placingBusy)return;
  const shift:Record<string,[number,number]>={ArrowUp:[0,-12],ArrowDown:[0,12],ArrowLeft:[-12,0],ArrowRight:[12,0]};
  if(event.key==='Escape'){cancelPlacement();return;}
  if(event.key==='Enter'&&candidate&&!blocker){event.preventDefault();confirmPlacement(candidate.point);return;}
  const step=shift[event.key];
  if(!step)return;
  event.preventDefault();
  const point=candidate?.point??(moved&&decorationPoint(moved))??groundPoint(bridge.view?.x??320,bridge.view?.y??220);
  const {x,y}=iso(point.u,point.v);
  setPlacement({id:placeId,point:groundPoint(x+step[0],y+step[1]),facing});
 }
 function rotateBench(){
  if(!placingItem||placingBusy)return;
  const point=candidate?.point??(moved&&decorationPoint(moved))??groundPoint(bridge.view?.x??320,bridge.view?.y??220);
  setPlacement({id:placingItem.id,point,facing:(facing+1)%4});
 }
 const [inspectedId,setInspectedId]=useState<string|null>(null);
 const owned=new Set(state.role==='CARETAKER'?state.inventory.map(item=>item.id):[]);
 const swingPlayers=(state.role==='GARDENER'||state.role==='CARETAKER'||previewSwing)&&!!state.swingReady&&!!onSwing
  &&!state.angryMode&&!state.noDataMode&&!environmentReview;
 const swings=swingPlayers?state.decorations.filter(d=>d.catalog_id==='garden-swing'&&decorationPoint(d)):[];
 const swinging=swingTogether(state,now);
 const askedSwing=swingAsk&&swings.find(d=>d.inventory_id===swingAsk.decoration);
 const askSwing=(d:GardenState['decorations'][number])=>{
  const p=decorationPoint(d)!;
  setSwingAsk(old=>old?.decoration===d.inventory_id?null:{decoration:d.inventory_id,x:p.x,y:p.y-swingSheet.anchorY*swingSheet.scale-4});
 };
 async function startSwing(){
  if(!askedSwing||swingBusy||!onSwing)return;
  setSwingBusy(true);
  try{await onSwing(askedSwing.inventory_id);setSwingAsk(null);}
  finally{setSwingBusy(false);}
 }
 const inspected=state.decorations.find(d=>d.inventory_id===inspectedId&&owned.has(d.inventory_id));
 const waterSpots=useMemo(()=>availablePondSpots(state.decorations),[state.decorations]);
 const activeSeeds=useMemo(()=>new Map(state.seeds.filter(seed=>isActiveFlower(seed,now)).map(seed=>[seed.spot,seed])),[state.seeds,now]);
 // Feedback observes public state transitions; rewards and growth remain authoritative.
 useEffect(()=>{
  const next=new Map<string,{watered:boolean;bloom:boolean;claimed:boolean}>(), additions:Effect[]=[];
  for(const seed of state.seeds.filter(seed=>isActiveFlower(seed,now))){const value={watered:!!seed.watered_at,bloom:growth(seed.watered_at,now,state.epoch)===1,claimed:false};next.set(seed.id,value);const old=previous.current?.get(seed.id),p=waterSpots.find(s=>s.id===seed.spot)??spotById.get(seed.spot);if(old&&p){if(!old.watered&&value.watered)additions.push({...p,id:seed.id,kind:'water'});else if(!old.bloom&&value.bloom)additions.push({...p,id:seed.id,kind:'bloom'});}}
  for(const gift of state.gifts){const value={watered:false,bloom:false,claimed:!!gift.claimed_at};next.set(gift.id,value);const old=previous.current?.get(gift.id),p=giftPoint(gift);if(old&&!old.claimed&&value.claimed&&p)additions.push({id:gift.id,...p,kind:'gift'});}
  previous.current=next;if(additions.length)setEffects(e=>[...e,...additions]);
 },[state.seeds,state.gifts,state.epoch,now,waterSpots]);
 useEffect(()=>{if(!effects.length)return;const timeout=window.setTimeout(()=>setEffects([]),1500);return()=>window.clearTimeout(timeout);},[effects]);
 const objectProps=(label:string,action:()=>void,placement=false)=>choosing&&!placement?{}:({role:'button',tabIndex:0,'aria-label':label,className:'world-object',onClick:action,onKeyDown:(e:KeyboardEvent)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();action();}}});
 const objects:{key:string;y:number;x:number;node:ReactNode}[]=[];
 for(const spot of visibleLandSpots(activeSeeds)){const seed=activeSeeds.get(spot.id);const value=seed?growth(seed.watered_at,now,state.epoch):0;const stage=!seed?.watered_at?0:value===1?3:value<.33?1:2;const status=!seed?.watered_at?'needs water':stage===3?'in bloom':stage===1?'sprouting':'budding';
  objects.push({key:`plot-${spot.id}`,x:spot.x,y:spot.y,node:<g transform={`translate(${spot.x} ${spot.y})`}><g {...objectProps(seed?`Plot ${spot.id+1}: ${seed.flower_type}, ${status}`:`Empty plot ${spot.id+1}${state.role==='GARDENER'?', plant a memory':''}`,()=>seed?onSeed(seed):onSpot(spot.id))}>
   <polygon points={diamond} className="plot-focus"/>{seed&&<rect x="-16" y="-38" width="32" height="42" fill="transparent"/>}</g>
   {seed?<>{stage===3&&!seed.opened_at&&<path className="bloom-spark" d="M17-33v6m-3-3h6" stroke="#fff1ad" strokeWidth="2"/>}{!seed.watered_at&&state.role==='CARETAKER'&&<path d="m13-18 3-5 3 5v3h-6Z" fill="#bcf0ee" stroke="#38677e"/>}</>:null}
   <title>{seed?`${seed.flower_type} · ${status}`:`Plot ${spot.id+1}`}</title>
  </g>});
 }
 for(const {seed,stage} of departures){const p=waterSpots.find(s=>s.id===seed.spot)??spotById.get(seed.spot);if(p&&(!("pondSlot" in p)||waterSpots.some(w=>w.id===p.id))&&!state.seeds.some(s=>s.spot===seed.spot&&isActiveFlower(s,now)))objects.push({key:'departing-'+seed.id,x:p.x,y:"pondSlot" in p?waterSpotDepth(p as Parameters<typeof waterSpotDepth>[0]):p.y,node:<g transform={`translate(${p.x} ${p.y})`} pointerEvents="none" aria-hidden="true"><g className="flower-departure"><PixelSprite name={`flower-${seed.flower_type}-${stage}`}/>{[-15,-7,1,9,17].map((x,i)=><g key={x} transform={`translate(${x} ${-17-i%3*7})`}><path className="departure-petal" d="M0 0h3v2H1v1H0Z" fill={seed.flower_type==='bluebell'?'#b8d8e3':seed.flower_type==='daisy'?'#f7dfa3':'#efbacb'} style={{animationDelay:`${i*.09}s`}}/></g>)}</g></g>});}
 for(const spot of waterSpots){
  const seed=activeSeeds.get(spot.id);
  const value=seed?growth(seed.watered_at,now,state.epoch):0;
  const stage=!seed?.watered_at?0:value===1?3:value<.33?1:2;
  const depth=waterSpotDepth(spot);
  const label=seed?`${spot.name} · ${seed.flower_type}${stage===3?' in bloom':''}`:spot.name;
  objects.push({key:`water-${spot.id}`,x:spot.x,y:depth,node:<g transform={`translate(${spot.x} ${spot.y})`}>
   {seed||state.role==='GARDENER'?<g {...objectProps(label,()=>seed?onSeed(seed):onSpot(spot.id))}>
    <ellipse className="plot-focus" rx="9" ry="6"/>
    {seed&&<rect x="-7" y="-15" width="14" height="14" fill="transparent"/>}
   </g>:null}
   {seed&&stage===3&&<path className="pond-glimmer" d="M-11 4h6m11-2h5" stroke="#c7e0d1" fill="none" pointerEvents="none"/>}
   {seed?.flower_type==='moon-lily'&&stage===3&&<circle cy="-10" r="17" fill="url(#lily-light)" opacity={lighting} pointerEvents="none"/>}
  </g>});
 }
 for(const gift of state.gifts){const p=giftPoint(gift);if(!p||gift.claimed_at)continue;objects.push({key:gift.id,x:p.x,y:p.y,node:<g transform={`translate(${p.x} ${p.y})`}><g {...objectProps(`Discover ${gift.kind} ${p.name.toLowerCase()}`,()=>onGift(gift))}><rect className="gift-focus" x="-19" y="-38" width="38" height="45" rx="2"/></g><path className="bloom-spark" d="M18-32v6m-3-3h6" stroke="#fff1ad" strokeWidth="2"/></g>});}
 for(const decoration of state.decorations){const p=decorationPoint(decoration);if(p&&decoration.catalog_id==='koi-pond')objects.push({key:decoration.inventory_id,...p,node:<g data-decoration={decoration.catalog_id} data-slot={decoration.slot} transform={`translate(${p.x} ${p.y})`}><PondLife/></g>});}
 objects.sort((a,b)=>a.y-b.y||a.x-b.x);
 return <div className="garden-world" data-boombox={!!state.boombox} style={{'--night':lighting} as CSSProperties} data-light={cycle.day?'day':'night'} data-sleeping={!awake} data-angry={state.angryMode} data-rainbow={state.rainbowMode}>
 {engineFailures<2&&<PhaserGarden key={engineFailures} state={state} now={now} bridge={bridge} onError={onEngineError}/>}
 <svg ref={ref} style={{position:'absolute',inset:0}} className="garden-canvas" aria-label={state.angryMode?"Rain Mode: the garden under falling rain.":"Interactive isometric LoveGarden. Drag to explore; pinch, scroll, or use buttons to zoom."}>
  <title>Mehezad and Labib's LoveGarden</title>
  <defs><radialGradient id="lily-light"><stop stopColor="#c0baff" stopOpacity=".62"/><stop offset="1" stopColor="#9289ed" stopOpacity="0"/></radialGradient></defs>
  <defs><radialGradient id="lamp-light"><stop stopColor="#ffda78" stopOpacity=".5"/><stop offset="1" stopColor="#ffd879" stopOpacity="0"/></radialGradient></defs>
  <rect x={gardenBounds.x-1600} y={gardenBounds.y-1000} width={4480} height={2728} fill="transparent" aria-hidden="true"/>
  <>
  {!choosing&&!state.noDataMode&&<>
   {!environmentReview&&!state.angryMode&&<g ref={shontuTarget} visibility="hidden" {...objectProps('Peek at sleeping Shontu',()=>bridge.scene?.peekAtShontu())}><rect className="garden-touch-hit" rx="8"/></g>}
   {!environmentReview&&boxPlaying&&<g ref={boomboxTarget} visibility="hidden" {...objectProps('Show the playing song title',()=>window.dispatchEvent(new Event('boombox-show-title')))}><rect className="garden-touch-hit" rx="8"/></g>}
  </>}
  {!choosing&&state.decorations.filter(d=>(owned.has(d.inventory_id)||swings.includes(d))&&decorationPoint(d)).sort((a,b)=>decorationPoint(a)!.y-decorationPoint(b)!.y).map(d=>{
   const p=decorationPoint(d)!,a=decorationArt(d.catalog_id,d.facing),f=a&&{anchorX:a.anchorX*a.scale,anchorY:a.anchorY*a.scale,w:a.w*a.scale,h:a.h*a.scale};
   if(!p||!f)return null;
   const name=state.catalog.find(c=>c.id===d.catalog_id)?.name??d.catalog_id;
   const swing=swings.includes(d);
   return <g key={d.inventory_id} transform={`translate(${p.x} ${p.y})`} {...objectProps(swing?`${name}: swing together`:`Manage ${name}`,()=>swing?askSwing(d):setInspectedId(d.inventory_id))}>
    <rect className="decoration-hit" x={-f.anchorX+2} y={-f.anchorY+2} width={f.w-4} height={f.h-4} rx={5}/>
    <title>{name}</title></g>;
  })}
  {objects.map(o=><g key={o.key}>{o.node}</g>)}
  <g opacity={lighting} pointerEvents="none">{state.decorations.map(d=>{const p=decorationPoint(d);return p&&<DecorationLights key={d.inventory_id} kind={d.catalog_id} {...p}/>;})}</g>
  <g opacity={lighting} pointerEvents="none">{state.decorations.filter(d=>d.catalog_id==='glowing-mushrooms').slice(0,5).map(d=>{const p=decorationPoint(d);return p&&<MushroomFireflies key={d.inventory_id} {...p}/>;})}</g>
  <g pointerEvents="none">
   {scenery.filter(s=>s.name==='cherry').slice(0,6).map((s,i)=><SceneryLife key={i} kind={s.name} {...s}/>)}
   {state.decorations.filter(d=>d.catalog_id==='cherry-blossom-tree').slice(0,6).map(d=>{const p=decorationPoint(d);return p&&<SceneryLife key={d.inventory_id} kind={d.catalog_id} {...p}/>;})}
  </g>
  <g opacity={1-lighting*.75} pointerEvents="none">{[[569,160],[583,179],[555,170],[351,317],[371,320]].map(([x,y],i)=><g key={i} transform={`translate(${x} ${y})`}><path className="garden-petal" d="M0 0h3v1h-1v2H0Z" fill="#f6c6d0" style={{animationDelay:`${-i*3.3}s`}}/></g>)}</g>
  {placeable&&<rect x={gardenBounds.x-1600} y={gardenBounds.y-1000} width={4800} height={2800} fill="transparent"
    role="application" tabIndex={0} aria-label={hidingGift?'Choose where to hide the gift. Use arrow keys to move and Enter to hide it.':'Choose a decoration position. Use arrow keys to move and Enter to place.'}
    onClick={selectPlacement} onKeyDown={nudgePlacement} style={{cursor:'crosshair'}}/>}
  {candidate&&placeable&&<g pointerEvents="none" aria-hidden="true"
    transform={`translate(${iso(candidate.point.u,candidate.point.v).x} ${iso(candidate.point.u,candidate.point.v).y})`}>
    <ellipse cx="0" cy="0" rx={placeRadius*22.6} ry={placeRadius*11.3}
     fill={blocker?'#bd556b88':'#d4f2aa88'} stroke={blocker?'#a64258':'#506330'}/>
    <g opacity=".65">{placingItem?<DecorationSprite kind={placingItem.catalog_id} facing={facing}/>:<PixelSprite name="gift-box"/>}</g>
  </g>}
  <g pointerEvents="none">{effects.map((effect,i)=><g key={`${effect.id}-${i}`} transform={`translate(${effect.x} ${effect.y-20})`}><g className="world-feedback">{[-12,-5,2,9,16].map((x,n)=><rect key={x} x={x} y={-n%3*5} width="3" height={effect.kind==='water'?6:3} fill={effect.kind==='water'?'#b9f2f2':'#ffe6a0'}/>)}<text textAnchor="middle" y="-18">{effect.kind==='water'?'Watered':effect.kind==='bloom'?'In bloom!':'Discovered!'}</text></g></g>)}</g>
 </>
 </svg>
 {askedSwing&&!choosing&&<div ref={swingPrompt} className="swing-prompt" role="group" aria-label="Garden swing">
  <button className="hud-primary" onClick={()=>void startSwing()} disabled={swingBusy||!!swinging}>
   {swinging?'Swinging…':swingBusy?'Calling…':'Swing together'}</button>
  {owned.has(askedSwing.inventory_id)&&<button className="swing-prompt-move" onClick={()=>{setSwingAsk(null);setInspectedId(askedSwing.inventory_id);}}>Move</button>}
 </div>}
 {awake&&(previewLight?previewLight==='night':!cycle.day)&&!state.angryMode&&!state.rainbowMode&&!state.noDataMode&&<WishStar key={state.role} bridge={bridge} player={state.role==="GARDENER"||state.role==="CARETAKER"} chime={chime} onWish={onWish}/>}
 <div className="hud hud-zoom"><button aria-label="Zoom out" title="Zoom out" onClick={()=>camera.current?.zoom(1/1.2)}><Icon name="minus" size={17}/></button><button aria-label="Reset view" title="Reset view" onClick={()=>camera.current?.reset()}><Icon name="reset" size={16}/></button><button aria-label="Zoom in" title="Zoom in" onClick={()=>camera.current?.zoom(1.2)}><Icon name="plus" size={17}/></button></div>
 {castReview&&<CastReviewControls actor={castReview} bridge={bridge}/>}
 {showCameraHint&&!castReview&&!state.angryMode&&!choosing&&<div className="hud hud-hint"><span>Drag to explore • Scroll to zoom</span><span>Drag to explore • Pinch to zoom</span></div>}
 {placeable&&<div className="hud hud-placement">
  <span role="status">{blocker??(candidate?(hidingGift?'Ready to hide.':'Ready to place.'):(hidingGift?'Choose where to hide the gift.':'Choose a spot in the garden.'))}</span>
  {placingItem?.catalog_id==='bench'&&<button onClick={rotateBench} disabled={placingBusy}>Rotate bench · {['SE','SW','NW','NE'][facing]}</button>}
  <button disabled={!candidate||!!blocker||placingBusy} onClick={()=>candidate&&confirmPlacement(candidate.point)}>{hidingGift?'Hide here':moved?'Move here':'Place here'}</button>
  <button onClick={cancelPlacement} disabled={placingBusy}>Cancel</button>
 </div>}
 {inspected&&!placing&&<Modal title={state.catalog.find(c=>c.id===inspected.catalog_id)?.name??'Decoration'} onClose={()=>setInspectedId(null)}>
   <p>Choose a free spot anywhere in the garden.</p>
   <button className="primary full" onClick={()=>{setInspectedId(null);onMove(inspected.inventory_id);}}>Move decoration</button>
  </Modal>}
 </div>;
}


