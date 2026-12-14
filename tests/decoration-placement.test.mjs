import assert from 'node:assert/strict';
import test from 'node:test';
import {caretaker,fixtureDatabase,fixtureRole,gardener} from './fixtures/isolated-db.mjs';
import {placementBlocker,placementScenery} from '../src/garden/decorationPlacement.ts';
import {availablePondSpots,decorationPoint,spots} from '../src/garden/world.ts';

test('free placement shares the collision rules and keeps facing and pond memories',async()=>{
 const db=await fixtureDatabase();
 try{
  const serverScenery=(await db.query('select u,v,radius from private.decoration_obstacles')).rows;
  const footprintKey=({u,v,radius})=>[u,v,radius].map(n=>Number(n.toFixed(5))).join(',');
  assert.deepEqual(serverScenery.map(footprintKey).sort(),placementScenery.map(footprintKey).sort());
  const bench=crypto.randomUUID(),cart=crypto.randomUUID(),pond=crypto.randomUUID();
  await db.query("insert into public.inventory(id,user_id,catalog_id) values($1,$2,'bench'),($3,$2,'flower-cart'),($4,$2,'koi-pond')",[bench,caretaker,cart,pond]);
  const put=(id,p,facing=0)=>db.query('select public.place_decoration_at($1,$2,$3,$4)',[id,p.u,p.v,facing]);
  const placed=async id=>(await db.query('select * from public.decorations where inventory_id=$1',[id])).rows[0];
  const state={seeds:[],gifts:[],decorations:[]};
  const now=Date.now();
  const item={id:bench,catalog_id:'bench'};
  const free=[];
  for(let u=-8;u<=28;u+=4)for(let v=-7;v<=25;v+=4){
   if(!placementBlocker({u,v},item,state,now)&&free.every(p=>Math.hypot(p.u-u,p.v-v)>3))free.push({u,v});
  }
  assert.ok(free.length>=4);
  await fixtureRole(db,null,'anon');
  await assert.rejects(()=>put(bench,free[0]),/permission denied/);
  await fixtureRole(db,caretaker);
  await assert.rejects(()=>put(bench,spots[0]),/flower bed|scenery/);
  await assert.rejects(()=>put(bench,{u:-2,v:11}),/pond/);
  await assert.rejects(()=>put(bench,{u:900,v:11}),/inside the garden/);
  for(const facing of [0,1,2,3]){
   await put(bench,free[0],facing);
   assert.equal((await placed(bench)).facing,facing);
  }
  const original=await placed(bench);
  await assert.rejects(()=>put(cart,free[0]),/Another decoration/);
  await put(bench,free[1],1);
  const moved=await placed(bench);
  assert.equal(moved.slot,original.slot);
  assert.equal(Number(moved.placement_u),free[1].u);
  await put(cart,free[0]);
  await put(pond,free[2]);
  const saved=await placed(pond);
  const clientPond={...saved,placement_u:Number(saved.placement_u),placement_v:Number(saved.placement_v)};
  const lily=availablePondSpots([clientPond]).find(p=>p.pondSlot===saved.slot);
  assert.ok(lily);
  await fixtureRole(db,gardener);
  await db.query("select public.plant_seed($1,$2,'pink-water-lily','By the water',null,null,'')",[crypto.randomUUID(),lily.id]);
  await fixtureRole(db,caretaker);
  await put(pond,free[3]);
  const movedPond=await placed(pond);
  const spotsAfter=availablePondSpots([{...movedPond,placement_u:Number(movedPond.placement_u),placement_v:Number(movedPond.placement_v)}]);
  assert.equal(movedPond.slot,saved.slot);
  assert.equal(spotsAfter.find(p=>p.id===lily.id)?.x,decorationPoint({slot:saved.slot,...movedPond,placement_u:free[3].u,placement_v:free[3].v}).x-15);
  await assert.rejects(()=>db.query('select public.place_decoration($1,null)',[pond]),/active lilies/);
 }finally{
  await db.close();
 }
});
