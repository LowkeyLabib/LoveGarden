// Display coordinates only. Persisted plot, hiding-place and decoration slot IDs stay unchanged.
export const iso=(u:number,v:number)=>({x:320+(u-v)*16,y:64+(u+v)*8});
export const grid={minU:-12,maxU:32,minV:-11,maxV:29};
export const terrainBounds={x:-304,y:-152,width:1280,height:728};
export const gardenBounds={x:-368,y:-216,width:1408,height:824};
export const groundPoint=(x:number,y:number)=>({u:((x-320)/16+(y-64)/8)/2,v:((y-64)/8-(x-320)/16)/2});
const originalBeds=Array.from({length:15},(_,id)=>({u:7+(id%5)*2,v:6+Math.floor(id/5)*2}));
const newBeds=[{u:5,v:-6},{u:23,v:5},{u:6,v:21},{u:-7,v:1}].flatMap(({u,v})=>
 Array.from({length:6},(_,i)=>({u:u+(i%3)*2,v:v+Math.floor(i/3)*2})));
export const spots=originalBeds.map(({u,v},id)=>({id,u,v,...iso(u,v)}));
export const retiredSpots=newBeds.map(({u,v},i)=>({id:spots.length+i,u,v,...iso(u,v)}));
export function visibleLandSpots(occupied:ReadonlyMap<number,unknown>){
 return [...spots,...retiredSpots.filter(spot=>occupied.has(spot.id))];
}
export const hidingPlaces=[
 {...iso(2,6),name:'By the willow'}, {...iso(16,15),name:'Behind the hydrangeas'},
 {...iso(5.8,11.7),name:'Beside the pond'}, {...iso(18,4),name:'Under the wishing tree'},
 {...iso(7,16),name:'Near the garden gate'},
 {...iso(-7,-1),name:'Along the fern trail'}, {...iso(22,1),name:'By the orchard path'},
 {...iso(20,19),name:'In the sunset meadow'}, {...iso(-3,19),name:'Near the lower pond bank'},
 {...iso(12,-3),name:'Beyond the north beds'},
];
/** Gifts take up this much ground, in grid units, wherever they are hidden. */
export const giftRadius=.4;
export type GiftPosition={location:number;placement_u?:number|null;placement_v?:number|null};
/** Where a gift sits: its free position, or one of the original hiding places. */
export function giftPoint(gift:GiftPosition){
 const {placement_u:u,placement_v:v}=gift;
 if(Number.isFinite(u)&&Number.isFinite(v))return {u:u!,v:v!,...iso(u!,v!),name:'Somewhere in the garden'};
 const p=hidingPlaces[gift.location];
 return p?{...groundPoint(p.x,p.y),...p}:undefined;
}
const originalBays=[[7,14],[10,14],[13,14],[16,13],[3,6],[11,2],[18,7],[18,11],[9,16],[14,16]];
const newBays=[
 [-7,-6,3],[-2,-6,2],[14,-6,3],[20,-6,3],[26,-6,3],[26,-1,2],
 [24,12,3],[26,17,2],[26,23,3],[19,23,3],[14,24,2],[1,23,3],
 [-5,23,3],[-6,18,2],[-7,14,1],[-8,7,1],[-3,-2,1],[18,-2,1],
];
const outerClearings=[[7,-5,3],[25,6,3],[8,22,3],[-5,2,3]];
const firstClearing=originalBays.length+newBays.length;
export function clearingBlocked(slot:number,occupied:ReadonlyMap<number,unknown>){
 const group=slot-firstClearing;
 return group>=0&&group<outerClearings.length&&retiredSpots.slice(group*6,group*6+6).some(p=>occupied.has(p.id));
}
export const decorSlots=[...originalBays,...newBays,...outerClearings].map(([u,v,capacity=0])=>({u,v,capacity,...iso(u,v)}));
export type DecorationPosition={slot:number;catalog_id:string;placement_u?:number|null;placement_v?:number|null};
export function decorationPoint(decoration:DecorationPosition){
 const {placement_u:u,placement_v:v}=decoration;
 return Number.isFinite(u)&&Number.isFinite(v)?{u:u!,v:v!,...iso(u!,v!)}:decorSlots[decoration.slot];
}
const decorationSizes: Record<string,number> = {
 'garden-birdhouse':1,
 'heart-stepping-stones':1,
 'glowing-mushrooms':1,
 'flower-cart':1,
 'wind-chimes':1,
 'clay-pots':1,
 'picnic-spot':2,
 'garden-swing':2,
 'cat-house':2,
 'koi-pond':2,
 'cherry-blossom-tree':2,
 'rose-heart-arch':3,
 'romantic-gazebo':3,
 'moonlit-bridge':3,
 'fairy-cottage':3,
 'ferris-wheel':3,
};
export const footprintRadius=(size:number)=>[0,0.65,1.25,1.7][size]??0;
export const decorationRadius=(catalogId:string)=>footprintRadius(decorationSizes[catalogId]??0);
const classicBaySizes:Record<string,number>={bench:2,butterfly:2,arch:3,fountain:3,cottage:3,tree:3,seasonal:2};
export function fitsDecorationBay(capacity:number,catalogId:string,placementSize=0){
 return capacity===0?placementSize===0:capacity>=(placementSize||classicBaySizes[catalogId]||1);
}
export const placementRadius=(kind:string)=>footprintRadius(decorationSizes[kind]??classicBaySizes[kind]??1);
export const aquaticFlowerIds=['pink-water-lily','white-water-lily','moon-lily'] as const;
export const isAquaticFlower=(type:string)=>aquaticFlowerIds.some(id=>id===type);
const lilyOffsets=[[-15,1],[0,-8],[15,2]];
const mainWater=[[-5.7,10.2],[-5,12.7],[-3.55,8.95],[-3.2,13.75],[-1.55,8.7],[-1.2,13.8],[.55,9.1],[.65,13.2]];
export type WaterSpot={id:number;x:number;y:number;u:number;v:number;pondSlot:number|null;pondY?:number;name:string};
export const pondSpots:WaterSpot[]=[
 ...mainWater.map(([u,v],i)=>{
  const {x,y}=iso(u,v);return {id:100+i,u,v,x:Math.round(x),y:Math.round(y),pondSlot:null,name:`Main pond Â· lily spot ${i+1}`};
 }),
 ...decorSlots.flatMap((bay,slot)=>bay.capacity<2?[]:lilyOffsets.map(([dx,dy],i)=>{
  const x=bay.x+dx,y=bay.y+dy;
  return {id:1000+slot*3+i,x,y,...groundPoint(x,y),pondSlot:slot,name:`Koi Pond ${slot+1} Â· lily spot ${i+1}`};
 })),
];
export const availablePondSpots=(decorations:readonly DecorationPosition[])=>[
 ...pondSpots.filter(p=>p.pondSlot===null),
 ...decorations.flatMap(decoration=>{
  if(decoration.catalog_id!=='koi-pond')return [];
  const bay=decorationPoint(decoration);
  const slot=decoration.slot;
  return bay?lilyOffsets.map(([dx,dy],i)=>{
   const x=bay.x+dx,y=bay.y+dy;
   return {id:1000+slot*3+i,x,y,...groundPoint(x,y),pondSlot:slot,pondY:bay.y,name:`Koi Pond ${slot+1} · lily spot ${i+1}`};
  }):[];
 }),
] as WaterSpot[];
export const waterSpotDepth=(spot:WaterSpot)=>Math.max(spot.y,(spot.pondY??decorSlots[spot.pondSlot??-1]?.y??spot.y-1)+1);
export const spotById=new Map<number,(typeof spots)[number]|WaterSpot>([...spots,...retiredSpots,...pondSpots].map(spot=>[spot.id,spot]));
export const mainPond={
 lobes:[{u:3.1,v:11.2,ru:2.25,rv:2.9},{u:-1.7,v:11.15,ru:5.8,rv:3.35}],
 shoreline:{sinSize:.035,sinFrequency:5,cosSize:.02,cosFrequency:7},
} as const;
export const pondRadius=(u:number,v:number,padding=0)=>{
 const [east,west]=mainPond.lobes;
 const radius=(lobe:typeof east|typeof west)=>Math.hypot((u-lobe.u)/(lobe.ru+padding),(v-lobe.v)/(lobe.rv+padding));
 const a=Math.atan2((v-west.v)/west.rv,(u-west.u)/west.ru);
 const {sinSize,sinFrequency,cosSize,cosFrequency}=mainPond.shoreline;
 return Math.min(radius(east),radius(west))/(1+sinSize*Math.sin(a*sinFrequency)+cosSize*Math.cos(a*cosFrequency));
};
export type Scenery={name:string;x:number;y:number};
const objects:[string,number,number][]=[
 ['oak',1,1],['pine',3,1],['willow',1,4],['pine',.4,7],['cherry',18,1],['bush',19,4],
 ['wildflowers',19,15],['bush',17,17],['oak',1,15],['pine',3,17],
 ['cottage',15,2],['sign',8,2],['bench',8,14.5],['lantern',5,4],['lantern',17,12],['lantern',5,15],
 ['bush',3,3],['hydrangea',16,16],['hydrangea',18,15],['bush',2,16],['bush',19,9],['hydrangea',13,1],
 ['reeds',1,10],['reeds',4,13],['reeds',1,12],['rock',4,8],['koi',3,10.5],['rock',1,13],['rock',19,12],
 ['wildflowers',4,4],['wildflowers',4,15],['wildflowers',15,16],['wildflowers',18,5],['wildflowers',9,1],
 ['wildflowers',2,7],['wildflowers',18,14],['wildflowers',11,16],['wildflowers',1,5],
 ['birdhouse',2,3],['butterfly-small',5,8],['butterfly-small',15,12],
];
// Span centers and posts use the same endpoints. Leave openings at the garden paths.
export const fenceRuns=[
 {axis:'u',at:.5,from:4,to:18},
 {axis:'v',at:19.5,from:4,to:14},
 {axis:'u',at:17.5,from:4,to:6},
 {axis:'u',at:17.5,from:8,to:16},
] as const;
export const fencePosts:Scenery[]=fenceRuns.flatMap(({axis,at,from,to})=>
 Array.from({length:(to-from)/2+1},(_,i)=>{
  const along=from+2*i;
  return {name:'fence-post',...(axis==='u'?iso(along,at):iso(at,along))};
 }));
for(const {axis,at,from,to} of fenceRuns)
 for(let i=from+1;i<to;i+=2)objects.push(axis==='u'?['fence-x',i,at]:['fence-y',at,i]);

objects.push(
 ['willow',-8,11],['reeds',-6.9,11.5],['reeds',-5.4,8.8],['reeds',-4.4,14.4],['rock',-3,14.7],['koi',-3.8,11],
 ['wildflowers',-8,-3.8],['hydrangea',-6.3,-1.8],['rock',-4.5,5.7],['wildflowers',-8.5,4.5],
 ['hydrangea',-3,24.8],['bench',-3,16.2],['wildflowers',8,25],['hydrangea',24,2.5],['wildflowers',28,13],
 ['bush',21,20],['wildflowers',16,20],['hydrangea',19,19.2],['bush',11.5,-4],
 ['birdhouse',0,-5],['birdhouse',28,10],['lantern',5,-2],['lantern',22,4],['lantern',12,21],
 ['lantern',-2,15],['rock',-7,16],['wildflowers',-4,19.7],['wildflowers',2,20],['bush',25,-3],
 ['rock',-.5,27.5],['bush',5,27.2],['wildflowers',21,27.2],['bush',30.5,-4],['wildflowers',17,-9.5],
);

type EdgeTree=readonly [string,number];
const westTrees:EdgeTree[]=[['oak',-7.5],['pine',-2],['oak',3.2],['willow',8],['cherry',13],['pine',18.7],['cherry',23.6]];
const northTrees:EdgeTree[]=[['pine',-10.2],['oak',-5.6],['cherry',-.9],['pine',4.5],['pine',9.7],['oak',15],['cherry',20],['pine',25],['cherry',29]];
const southTrees:EdgeTree[]=[['oak',-10.1],['pine',-5.4],['willow',-.6],['oak',4.3],['cherry',9.8],['oak',14.7],['pine',19.5],['willow',24.3],['pine',29.6]];
const eastTrees:EdgeTree[]=[['oak',-7],['pine',-2.8],['cherry',1.7],['pine',6.2],['pine',11.2],['oak',16.4],['cherry',20.7],['oak',25.4]];
const edgeInset=.45;
objects.push(
 ...westTrees.map(([name,v]):[string,number,number]=>[name,grid.minU+edgeInset,v]),
 ...northTrees.map(([name,u]):[string,number,number]=>[name,u,grid.minV+edgeInset]),
 ...southTrees.map(([name,u]):[string,number,number]=>[name,u,grid.maxV-edgeInset]),
 ...eastTrees.map(([name,v]):[string,number,number]=>[name,grid.maxU-edgeInset,v]),
);
export const scenery:Scenery[]=objects.map(([name,u,v])=>({name,...iso(u,v)}));


