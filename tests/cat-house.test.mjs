import assert from 'node:assert/strict';
import test from 'node:test';
import {CatHouse,beds} from '../src/garden/catHouse.ts';
import {CharacterDirector,WalkingMap} from '../src/garden/characters.ts';
import {Kitten} from '../src/garden/kitten.ts';
import {Shontu} from '../src/garden/shontu.ts';
import {decorationPoint,iso} from '../src/garden/world.ts';

// The garden as it was when two freely placed houses never got a single nap.
const layout=[
 ['lantern',1],['heart',2],['heart',5],['heart',7],['arch',3],['seasonal',10],['garden-birdhouse',27],['fairy-cottage',19],
 ['fountain',4,-4.975,3.559],['tree',6,20.613,1.399],['cat-house',28,6.552,-3.438],['garden-swing',32,24.19,15.871],
 ['butterfly',33,24.198,5.005],['picnic-spot',34,-9.15,21.077],['cat-house',35,-9.671,14.377],['flower-cart',36,2.809,5.278],
].map(([catalog_id,slot,u,v])=>({catalog_id,slot,inventory_id:'free-'+slot,placement_u:u??null,placement_v:v??null,facing:0}));
const state={decorations:layout,seeds:[],gifts:[],fashion:{variants:[],equipped:[]},epoch:0,
 angryMode:false,rainbowMode:false,noDataMode:false};
const houses=layout.filter(d=>d.catalog_id==='cat-house').map(decorationPoint);
const maps={precise:new WalkingMap(layout,false,0,{state,now:0}),simple:new WalkingMap(layout)};
const onBed=(pet,site,who)=>{
 const p=iso(pet.point.u,pet.point.v);
 // A walk ends within .05 px of its goal.
 return Math.hypot(p.x-site.x-beds[who].x,p.y-site.y-beds[who].y)<.05;
};

test('freely placed cat houses keep their walls solid and both beds open',()=>{
 for(const [mode,map] of Object.entries(maps))for(const site of houses){
  assert.ok(!map.canWalk(site),`${mode}: the house itself is not walkable`);
  assert.ok(!map.canWalk({u:site.u-1,v:site.v-1}),`${mode}: nor its back wall`);
 }
});

test('both cats walk to their beds and nap in each freely placed house',()=>{
 for(const [mode,map] of Object.entries(maps))for(const site of houses){
  const house=new CatHouse(),cat=new Shontu(),kitten=new Kitten();house.reset([site]);
  const seen=new Set();
  for(let t=1000;t<400_000;t+=160){
   house.step(t,.16,map,cat,kitten);
   const adult=house.has('adult')&&onBed(cat,site,'adult')&&cat.art==='loaf';
   const little=house.has('kitten')&&onBed(kitten,site,'kitten')&&kitten.art==='curl';
   if(adult&&little)seen.add('both');
   if(adult&&!house.has('kitten'))seen.add('adult');
   if(little&&!house.has('adult'))seen.add('kitten');
   assert.ok(map.canWalk(cat.point)&&map.canWalk(kitten.point),`${mode}: the cats stay on open ground`);
  }
  assert.deepEqual([...seen].sort(),['adult','both','kitten'],`${mode} house at ${site.u},${site.v}`);
 }
});

test('in the running garden, the cats keep going back to the freely placed houses for naps',()=>{
 for(const precise of [true,false]){
  const director=new CharacterDirector(precise,true);
  const naps={adult:0,kitten:0},was={adult:false,kitten:false};
  for(let t=0;t<=600_000;t+=80){
   director.update(state,t,.08);
   for(const who of ['adult','kitten']){
    const now=director.catHouse.has(who);
    if(now&&!was[who])naps[who]++;
    was[who]=now;
   }
  }
  assert.ok(naps.adult>=3&&naps.kitten>=3,`precise ${precise}: ${JSON.stringify(naps)}`);
 }
});

test('nobody jumps when a fresh run of the garden starts while the cats nap in a house',async()=>{
 const {CharacterTimeline}=await import('../src/garden/characterTimeline.ts');
 const epoch=Date.parse('2026-01-01T00:00:00Z'),garden={...state,epoch,serverTime:epoch,role:'GUEST'};
 const timeline=new CharacterTimeline(true),start=epoch+3_600_000;
 let last={},largest=0,where='';
 for(let t=start;t<start+20*60_000;t+=40){
  const all=[...timeline.sample(garden,t,false),{...timeline.cat(t,false),person:'shontu'},{...timeline.kitten(t,false),person:'kitten'}];
  for(const p of all){
   const l=last[p.person];
   if(l&&!p.away&&!l.away){const d=Math.hypot(p.x-l.x,p.y-l.y);if(d>largest){largest=d;where=`${p.person} at ${((t-start)/1000).toFixed(1)}s`;}}
   last[p.person]=p;
  }
 }
 assert.ok(largest<15,`largest single-frame move was ${largest.toFixed(1)}px (${where})`);
});
