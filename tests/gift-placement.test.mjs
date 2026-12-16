import assert from 'node:assert/strict';
import test from 'node:test';
import {caretaker,fixtureDatabase,fixtureRole,gardener} from './fixtures/isolated-db.mjs';
import {placementBlocker} from '../src/garden/decorationPlacement.ts';
import {giftPoint,hidingPlaces,spots} from '../src/garden/world.ts';

test('gifts can be hidden anywhere that nothing blocks, and are still found there',async()=>{
 const db=await fixtureDatabase();
 const as=(...args)=>fixtureRole(db,...args);
 const one=async(sql,params=[])=>(await db.query(sql,params)).rows[0];
 const hide=(id,p,kind='teddy')=>db.query("select public.hide_gift_at($1,$2,$3,$4,'Find me',null,null,'')",[id,p.u,p.v,kind]);
 const blocker=async(p,radius=.4)=>{await db.exec('reset role');return (await one('select private.placement_blocker($1,$2,$3,null) b',[p.u,p.v,radius])).b;};
 try{
  const state={seeds:[],gifts:[],decorations:[]},now=Date.now();
  // Open ground the client and the server both accept, well apart from each other.
  const free=[];
  for(let u=-8;u<=28;u+=3)for(let v=-7;v<=25;v+=3){
   if(!placementBlocker({u,v},{gift:true},state,now)&&free.every(p=>Math.hypot(p.u-u,p.v-v)>3))free.push({u,v});
  }
  assert.ok(free.length>=6);
  for(const p of free.slice(0,6))assert.equal(await blocker(p),null,`server agrees ${p.u},${p.v} is open`);

  await as(caretaker);
  await assert.rejects(()=>hide(crypto.randomUUID(),free[0]),/gardener/);
  await as(gardener);
  await assert.rejects(()=>hide(crypto.randomUUID(),spots[0]),/flower bed|Scenery/);
  await assert.rejects(()=>hide(crypto.randomUUID(),{u:-2,v:11}),/pond/);
  await assert.rejects(()=>hide(crypto.randomUUID(),{u:900,v:11}),/inside the garden/);
  await assert.rejects(()=>hide(crypto.randomUUID(),free[0],'diamond'),/Choose a gift/);

  const first=crypto.randomUUID(),second=crypto.randomUUID();
  assert.equal((await one('select public.hide_gift_at($1,$2,$3,$4,$5,null,null,$6) id',[first,free[0].u,free[0].v,'teddy','Find me',''])).id,first);
  await hide(first,free[0]);
  await hide(second,free[1],'bouquet');
  // Two gifts can't share a spot.
  await assert.rejects(()=>hide(crypto.randomUUID(),{u:free[0].u+.5,v:free[0].v}),/A gift is in the way/);

  // Everyone sees where they are, including guests, without the private content.
  await as(null,'anon');
  const visible=(await db.query('select id,location,kind,placement_u,placement_v from public.garden_gifts order by created_at')).rows;
  assert.deepEqual(visible.map(g=>[g.id,g.placement_u,g.placement_v]),[[first,free[0].u,free[0].v],[second,free[1].u,free[1].v]]);
  assert.ok(visible.every(g=>g.location>=1000));
  assert.deepEqual(giftPoint(visible[0]).u,free[0].u);
  assert.equal(giftPoint(visible[0]).name,'Somewhere in the garden');

  // A decoration can't be dropped on a hidden gift, and the client says the same.
  const lantern=crypto.randomUUID();
  await db.exec('reset role');
  await db.query("insert into public.inventory(id,user_id,catalog_id) values($1,$2,'lantern')",[lantern,caretaker]);
  await as(caretaker);
  await assert.rejects(()=>db.query('select public.place_decoration_at($1,$2,$3,0)',[lantern,free[0].u+.3,free[0].v]),/A gift is in the way/);
  assert.equal(placementBlocker({u:free[0].u+.3,v:free[0].v},{id:lantern,catalog_id:'lantern'},{...state,gifts:visible},now),'A gift is in the way.');
  await db.query('select public.place_decoration_at($1,$2,$3,0)',[lantern,free[2].u,free[2].v]);
  // …and a gift can't be hidden under a decoration.
  await as(gardener);
  await assert.rejects(()=>hide(crypto.randomUUID(),{u:free[2].u+.3,v:free[2].v}),/Another decoration/);

  // Finding the gift works the same as before.
  await as(caretaker);
  const opened=(await one('select public.open_memory($1,$2) r',[first,'gift'])).r;
  assert.equal(opened.message,'Find me');
  assert.equal(opened.awarded,30);
  // Once found, the spot is free again.
  await as(gardener);
  await hide(crypto.randomUUID(),{u:free[0].u+.5,v:free[0].v},'letter');

  // Old app versions can still use the ten original hiding places…
  const legacy=crypto.randomUUID();
  await db.query("select public.hide_gift($1,0,'letter','Old way',null,null,'')",[legacy]);
  assert.equal((await one('select location,placement_u from public.gifts where id=$1',[legacy])).placement_u,null);
  assert.ok(giftPoint({location:0}).x===hidingPlaces[0].x);
  // …but not on top of a gift hidden freely next to one.
  const nearLegacy=giftPoint({location:1});
  assert.equal(await blocker(nearLegacy),null);
  await as(gardener);
  await hide(crypto.randomUUID(),{u:nearLegacy.u,v:nearLegacy.v});
  await assert.rejects(()=>db.query("select public.hide_gift($1,1,'letter','Old way',null,null,'')",[crypto.randomUUID()]),/A gift is in the way/);
  // A freely hidden gift also keeps clear of a gift in an original hiding place.
  const zero=giftPoint({location:0});
  await assert.rejects(()=>hide(crypto.randomUUID(),{u:zero.u+.3,v:zero.v}),/A gift is in the way/);
 }finally{
  await db.close();
 }
});
