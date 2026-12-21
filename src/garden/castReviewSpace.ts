import {placementScenery} from './decorationPlacement.ts';
import {isActiveFlower} from '../lib/flowers.ts';
import type {GardenState} from '../lib/types';
import {swingFootprint} from './swing.ts';
import {catHousePost,catHouseWalls} from './catHouse.ts';
import {decorationPoint,fenceRuns,grid,giftPoint,giftRadius,groundPoint,iso,placementRadius,pondRadius,retiredSpots,scenery,spots} from './world.ts';

type Point={x:number;y:number};
type Ground={u:number;v:number};
type Block={point:Ground;radius?:number;halfU?:number;halfV?:number};
type State=Pick<GardenState,'decorations'|'gifts'|'seeds'>;
const benchScenery=scenery.find(p=>p.name==='bench')!;
const bench=groundPoint(benchScenery.x,benchScenery.y);
const middle={u:10,v:14.5};
const nearby=Array.from({length:25*25},(_,i)=>({
 u:middle.u+(i%25-12)*.5,v:middle.v+(Math.floor(i/25)-12)*.5,
})).sort((a,b)=>Math.hypot(a.u-middle.u,a.v-middle.v)-Math.hypot(b.u-middle.u,b.v-middle.v));
const rest=Array.from({length:44*40},(_,i)=>({u:grid.minU+i%44+.5,v:grid.minV+Math.floor(i/44)+.5}));
const candidates=[...nearby,...rest];
function benchFootprint(p:Ground,facing:number):Block{
 const [du,dv]=[[-.61,0],[0,-.61],[.61,0],[0,.61]][facing]??[-.61,0];
 const wide=facing===1||facing===3;
 return {point:{u:p.u+du,v:p.v+dv},halfU:wide?1.22:.315,halfV:wide?.315:1.22};
}
const paddedFootprints=new Set(scenery.filter(s=>s.name==='bench'||s.name.startsWith('fence-')).map(s=>`${s.x},${s.y}`));
const base:Block[]=[
 ...placementScenery.flatMap(point=>{
  const {x,y}=iso(point.u,point.v);
  return paddedFootprints.has(`${x},${y}`)?[]:[{point,radius:point.radius}];
 }),
 ...scenery.flatMap(s=>{
  const p=groundPoint(s.x,s.y);
  if(s.name==='bench')return [{point:{u:p.u-.61,v:p.v},halfU:.315,halfV:1.22}];
  if(s.name==='wildflowers'||s.name==='reeds')return [{point:p,halfU:.28,halfV:.28}];
  return [];
 }),
 ...fenceRuns.map(({axis,at,from,to})=>axis==='u'
  ?{point:{u:(to+from)/2,v:at},halfU:(to-from)/2+.14,halfV:.14}
  :{point:{u:at,v:(to+from)/2},halfU:.14,halfV:(to-from)/2+.14}),
 ...spots.map(point=>({point,halfU:.66,halfV:.66})),
];

// Paddings up to this many tiles are answered from the tile index below; larger ones scan every block.
const indexedPadding=1;
/** Blocks listed under every whole tile they can reach, so a clearance test only checks its neighbours. */
function tileIndex(blocks:Block[]){
 const index=new Map<number,Block[]>();
 for(const block of blocks){
  const reachU=(block.radius??block.halfU??0)+indexedPadding,reachV=(block.radius??block.halfV??0)+indexedPadding;
  for(let u=Math.floor(block.point.u-reachU);u<=Math.floor(block.point.u+reachU);u++)
   for(let v=Math.floor(block.point.v-reachV);v<=Math.floor(block.point.v+reachV);v++){
    const key=u*4096+v,list=index.get(key);
    if(list)list.push(block);else index.set(key,[block]);
   }
 }
 return index;
}

export class CastReviewSpace {
 private blocks=base;
 private index?:Map<number,Block[]>;
 private indexed?:Block[];
 private state?:State;
 private flowerSpots='';
 sync(state:State,now:number){
  const active=new Set(state.seeds.filter(s=>s.spot>=spots.length&&isActiveFlower(s,now)).map(s=>s.spot));
  const flowerSpots=[...active].sort().join(',');
  if(state.gifts===this.state?.gifts&&state.decorations===this.state?.decorations&&flowerSpots===this.flowerSpots)return false;
  this.state=state;
  this.flowerSpots=flowerSpots;
  this.blocks=[
   ...base,...retiredSpots.filter(p=>active.has(p.id)).map(point=>({point,halfU:.59,halfV:.59})),
   ...state.decorations.flatMap(d=>{
    const p=decorationPoint(d);
    if(!p)return [];
    if(d.catalog_id==='cat-house')return [catHouseWalls,catHousePost].map(({u,v,halfU,halfV})=>({point:{u:p.u+u,v:p.v+v},halfU,halfV}));
    if(d.catalog_id==='garden-swing')return swingFootprint.map(({u,v,halfU,halfV})=>({point:{u:p.u+u,v:p.v+v},halfU,halfV}));
    return [d.catalog_id==='bench'?benchFootprint(p,d.facing??0):{point:p,radius:placementRadius(d.catalog_id)}];
   }),
   ...state.gifts.flatMap(g=>{
    // Wherever the gift was hidden: one of the original places, or anywhere in the garden.
    const p=giftPoint(g);
    return p&&!g.claimed_at?[{point:{u:p.u,v:p.v},radius:giftRadius}]:[];
   }),
  ];
  return true;
 }

 clear(p:Point,padding:number){
  const {u,v}=groundPoint(p.x,p.y);
  if(u-padding<grid.minU||u+padding>grid.maxU||v-padding<grid.minV||v+padding>grid.maxV||
    pondRadius(u,v,padding)<1)return false;
  let blocks=this.blocks;
  if(padding<=indexedPadding){
   if(this.indexed!==this.blocks){this.index=tileIndex(this.blocks);this.indexed=this.blocks;}
   blocks=this.index!.get(Math.floor(u)*4096+Math.floor(v))??[];
  }
  return !blocks.some(({point,radius,halfU=0,halfV=0})=>{
   const du=Math.abs(point.u-u),dv=Math.abs(point.v-v);
   if(radius!==undefined)return Math.hypot(du,dv)<radius+padding;
   return Math.hypot(Math.max(0,du-halfU),Math.max(0,dv-halfV))<padding;
  });
 }

 // These are whole-motion envelopes in garden tiles, including body and foot reach.
 stage(padding:number){
  const point=candidates.find(({u,v})=>this.clear(iso(u,v),padding));
  return point?iso(point.u,point.v):null;
 }

 pass(length:number,axis:'u'|'v',padding:number){
  // Prefer a shorter unobstructed lane near the review camera over a full lane across the garden.
  for(const scale of [1,.84,.67,.5,.33]){
   const reach=length*scale/32;
   const steps=Math.ceil(reach*2/.075);
   for(const center of nearby){
    const clear=Array.from({length:steps+1},(_,i)=>-reach+2*reach*i/steps).every(offset=>
     this.clear(iso(center.u+(axis==='u'?offset:0),center.v+(axis==='v'?offset:0)),padding));
    if(clear)return {point:iso(center.u,center.v),length:length*scale};
   }
  }
  const point=this.stage(padding);
  return point?{point,length:0}:null;
 }

 benchApproach(){
  const vOffset=9.5*.82*.8165/16;
  let distance=0;
  for(let u=0;u<=3;u+=.05){
   if(![-vOffset,vOffset].every(v=>this.clear(iso(bench.u+u,bench.v+v),.27)))break;
   distance=u;
  }
  return Math.min(70,distance*16/(.82*.8165));
 }
}
