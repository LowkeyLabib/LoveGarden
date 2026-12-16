import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {fixtureDatabase,fixtureRole,gardener,caretaker,stranger} from './fixtures/isolated-db.mjs';
import { daylightTotal, EPOCH } from '../src/lib/clock.mjs';
import {decorSlots, pondSpots, retiredSpots} from '../src/garden/world.ts';
const flower='20000000-0000-0000-0000-000000000001',gift='30000000-0000-0000-0000-000000000001',purchase='40000000-0000-0000-0000-000000000001';
test('PostgreSQL permissions, private storage, atomic rewards and purchases',async t=>{
 const db=await fixtureDatabase();
 const as=(...args)=>fixtureRole(db,...args);
 const one=async(sql,params=[]) => (await db.query(sql,params)).rows[0];
 const plant=()=>db.query('select public.plant_seed($1,0,$2,$3,$4,$5,$6)',[flower,'rose','Only for us','https://open.spotify.com/track/0123456789012345678901',gardener+'/photo.jpg','A flower caption']);
 await t.test('guest and unassigned accounts cannot read private data or perform mutations',async()=>{
  await as(null,'anon');assert.equal((await one("select count(*)::int n from public.store_catalog where category='DECORATION' and placement_size=0")).n,10);
  await assert.rejects(()=>db.query('select * from public.flower_content'),/permission denied/);
  await assert.rejects(()=>db.query('select * from public.profiles'),/permission denied/);
  await assert.rejects(()=>db.query('select public.water_seed($1)',[flower]),/permission denied/);
  await assert.rejects(()=>plant(),/permission denied/);
  await as(stranger);assert.equal((await one('select count(*)::int n from public.flower_content')).n,0);
  await assert.rejects(()=>plant(),/gardener/);
  await assert.rejects(()=>db.query('insert into public.profiles values($1,$2)',[stranger,'GARDENER']),/permission denied/);
 });
 await t.test('gardener can plant and hide gifts but cannot water, claim points or buy',async()=>{
  await as(gardener);
  await db.query("insert into storage.objects(bucket_id,name) values('memories',$1),('memories',$2)",[gardener+'/photo.jpg',gardener+'/gift.png']);
  await plant();await plant();
  assert.equal((await one('select count(*)::int n from public.seeds')).n,1);
  await assert.rejects(()=>db.query('select public.water_seed($1)',[flower]),/caretaker/);
  await assert.rejects(()=>db.query('select public.purchase($1,$2)',['lantern',purchase]),/caretaker/);
  await assert.rejects(()=>db.query('update public.seeds set watered_at=now()'),/permission denied/);
  await db.query('select public.hide_gift($1,0,$2,$3,$4,$5,$6)',[gift,'special','A special surprise','https://open.spotify.com/track/0123456789012345678901',gardener+'/gift.png','A gift caption']);
  assert.equal((await one('select public.open_memory($1,$2) result',[gift,'gift'])).result.awarded,0);
  assert.equal((await one('select claimed_at from public.gifts where id=$1',[gift])).claimed_at,null);
 });
 await t.test('private photos enforce both role and uploader folder',async()=>{
  const path=`${gardener}/photo.jpg`;
  await as(gardener);
  assert.equal((await one('select caption from public.flower_content')).caption,'A flower caption');
  assert.equal((await one('select caption from public.gift_content')).caption,'A gift caption');
  assert.equal((await one('select count(*)::int n from storage.objects')).n,2);
  await assert.rejects(()=>db.query('insert into storage.objects(bucket_id,name) values($1,$2)',['memories',`${caretaker}/forged.jpg`]),/row-level security/);
  await as(caretaker);assert.equal((await one('select count(*)::int n from storage.objects')).n,0);
  assert.equal(await one('select message,spotify_url,caption,photo_path from public.flower_content where seed_id=$1',[flower]),undefined);
  assert.equal(await one('select message,spotify_url,caption,photo_path from public.gift_content where gift_id=$1',[gift]),undefined);
  await assert.rejects(()=>db.query('insert into storage.objects(bucket_id,name) values($1,$2)',['memories',`${caretaker}/photo.jpg`]),/row-level security/);
  await as(stranger);assert.equal((await one('select count(*)::int n from storage.objects')).n,0);
  await as(null,'anon');assert.equal((await one('select count(*)::int n from storage.objects')).n,0);
 });
 await t.test('flower lifecycle validates server daylight and reward retries cannot duplicate points',async()=>{
  await as(caretaker);await assert.rejects(()=>plant(),/gardener/);
  await assert.rejects(()=>db.query('select public.hide_gift($1,1,$2,$3,null,null,$4)',[crypto.randomUUID(),'letter','','']),/gardener/);
  await assert.rejects(()=>db.query('select public.open_memory($1,$2)',[flower,'flower']),/still growing/);
  await db.query('select public.water_seed($1)',[flower]);const first=(await one('select watered_at from public.seeds where id=$1',[flower])).watered_at;
  await db.query('select public.water_seed($1)',[flower]);assert.deepEqual((await one('select watered_at from public.seeds where id=$1',[flower])).watered_at,first);
  await assert.rejects(()=>db.query('select public.open_memory($1,$2)',[flower,'flower']),/still growing/);
  await db.exec('reset role');await db.query("update public.seeds set watered_at=now()-interval '1 day' where id=$1",[flower]);await as(caretaker);
  assert.equal(await one('select photo_path from public.flower_content where seed_id=$1',[flower]),undefined);
  const opened=await one('select public.open_memory($1,$2) result',[flower,'flower']);assert.equal(opened.result.awarded,10);assert.equal(opened.result.message,'Only for us');
  assert.equal((await one('select caption,spotify_url from public.flower_content where seed_id=$1',[flower])).caption,'A flower caption');
  assert.equal((await one('select count(*)::int n from storage.objects')).n,1);
  assert.equal(await one('select photo_path from public.gift_content where gift_id=$1',[gift]),undefined);
  assert.equal((await one('select public.open_memory($1,$2) result',[flower,'flower'])).result.awarded,0);
  assert.equal((await one('select public.open_memory($1,$2) result',[gift,'gift'])).result.awarded,100);
  assert.equal((await one('select public.open_memory($1,$2) result',[gift,'gift'])).result.awarded,0);
  assert.equal((await one('select caption,spotify_url from public.gift_content where gift_id=$1',[gift])).caption,'A gift caption');
  assert.equal((await one('select count(*)::int n from storage.objects')).n,2);
  assert.equal((await one('select balance from public.wallets')).balance,110);
  assert.equal((await one('select count(*)::int n from public.point_transactions')).n,2);
  await assert.rejects(()=>db.query('insert into public.point_transactions(user_id,amount,reason,source_id) values($1,10000,$2,$3)',[caretaker,'gift',crypto.randomUUID()]),/permission denied/);
 });
 await t.test('purchase idempotency, funds checks, placement ownership and rollback',async()=>{
  await as(caretaker);await db.query('select public.purchase($1,$2)',['lantern',purchase]);await db.query('select public.purchase($1,$2)',['lantern',purchase]);
  assert.equal((await one('select balance from public.wallets')).balance,35);
  assert.equal((await one('select count(*)::int n from public.inventory')).n,1);
  await assert.rejects(()=>db.query('select public.purchase($1,$2)',['bench',purchase]),/different item/);
  await assert.rejects(()=>db.query('select public.purchase($1,$2)',['cottage',crypto.randomUUID()]),/LovePoints/);
  assert.equal((await one('select balance from public.wallets')).balance,35);
  assert.equal((await one('select count(*)::int n from public.point_transactions')).n,3);
  await assert.rejects(()=>db.query('select public.place_decoration($1,0)',[crypto.randomUUID()]),/not in your collection/);
  await db.query('select public.place_decoration($1,0)',[purchase]);await db.query('select public.place_decoration($1,1)',[purchase]);
  assert.equal((await one('select slot from public.decorations')).slot,1);
  await assert.rejects(()=>db.query('select public.place_decoration($1,99)',[purchase]),/foreign key/);
  assert.equal((await one('select slot from public.decorations')).slot,1);
  await as(gardener);await assert.rejects(()=>db.query('select public.place_decoration($1,0)',[purchase]),/caretaker/);
  await as(null,'anon');assert.equal((await one('select count(*)::int n from public.decorations')).n,1);
  const publicSeed=await one('select * from public.seeds');assert.equal('message' in publicSeed,false);assert.equal('photo_path' in publicSeed,false);
 });
 await t.test('claimed flowers expire by real timestamps, release spots offline and keep history',async()=>{
  await as(gardener);
  const replacement=crypto.randomUUID();
  const replant=()=>db.query('select public.plant_seed($1,0,$2,$3,null,null,$4)',[replacement,'daisy','A new chapter','']);
  await db.exec('reset role');await db.query("update public.seeds set opened_at=now()-interval '119 seconds' where id=$1",[flower]);await as(gardener);
  await assert.rejects(replant,/already holds/);
  await db.exec('reset role');await db.query("update public.seeds set opened_at=now()-interval '121 seconds' where id=$1",[flower]);await as(gardener);
  await replant();await replant();
  assert.equal((await one('select count(*)::int n from public.seeds where spot=0')).n,2);
  assert.equal((await one('select message from public.flower_content where seed_id=$1',[flower])).message,'Only for us');
  await db.query('select public.open_memory($1,$2)',[replacement,'flower']);
  assert.equal((await one('select opened_at from public.seeds where id=$1',[replacement])).opened_at,null);
  await assert.rejects(()=>db.query('select public.plant_seed($1,0,$2,$3,null,null,$4)',[crypto.randomUUID(),'rose','Collision','']),/already holds/);
  await as(caretaker);assert.equal((await one('select public.open_memory($1,$2) result',[flower,'flower'])).result.awarded,0);
  assert.equal((await one('select balance from public.wallets')).balance,35);
  assert.equal((await one('select count(*)::int n from public.point_transactions')).n,3);
 });
 await t.test('only the gardener can soft-remove, including direct private RPC attempts',async()=>{
  for(const user of [caretaker,stranger]){await as(user);await assert.rejects(()=>db.query('select public.remove_seed($1)',[flower]),/gardener/);await assert.rejects(()=>db.query('select private.remove_seed($1)',[flower]),/gardener/);await assert.rejects(()=>db.query('update public.seeds set removed_at=now() where id=$1',[flower]),/permission denied/);}
  await as(null,'anon');await assert.rejects(()=>db.query('select public.remove_seed($1)',[flower]),/permission denied/);
  await as(gardener);await assert.rejects(()=>db.query('delete from public.seeds where id=$1',[flower]),/permission denied/);
  const first=await one('select public.remove_seed($1) stamp',[flower]);assert.ok(first.stamp);
  assert.deepEqual((await one('select public.remove_seed($1) stamp',[flower])).stamp,first.stamp);
  await as(caretaker);const memory=(await one('select public.open_memory($1,$2) result',[flower,'flower'])).result;
  assert.equal(memory.awarded,0);assert.equal(memory.message,'Only for us');assert.equal((await one('select balance from public.wallets')).balance,35);
 });
 await t.test('unclaimed seeds, sprouts, buds and blooms remove without rewards or lost media',async()=>{
  for(let stage=0;stage<4;stage++){
   const id=crypto.randomUUID(),slot=stage+1;await as(gardener);
   await db.query('select public.plant_seed($1,$2,$3,$4,$5,$6,$7)',[id,slot,'rose','Keep the original','https://open.spotify.com/track/0123456789012345678901',gardener+'/photo.jpg','Our photograph']);
   if(stage){await db.exec('reset role');await db.query("update public.seeds set watered_at=now()-($2::int * interval '1 second') where id=$1",[id,stage===3?86400:stage===2?150:1]);}
   await as(gardener);await db.query('select public.remove_seed($1)',[id]);
   const kept=await one('select * from public.flower_content where seed_id=$1',[id]);assert.equal(kept.caption,'Our photograph');assert.equal(kept.photo_path,gardener+'/photo.jpg');assert.ok(kept.spotify_url);
   assert.equal((await one('select opened_at from public.seeds where id=$1',[id])).opened_at,null);
   await db.query('select public.plant_seed($1,$2,$3,$4,null,null,$5)',[crypto.randomUUID(),slot,'tulip','Ready immediately','']);
   await as(caretaker);await assert.rejects(()=>db.query('select public.water_seed($1)',[id]),/left the garden/);await assert.rejects(()=>db.query('select public.open_memory($1,$2)',[id,'flower']),/removed before/);
  }
  assert.equal((await one('select balance from public.wallets')).balance,35);
  assert.equal((await one('select count(*)::int n from public.point_transactions')).n,3);
  assert.equal((await one('select count(*)::int n from storage.objects')).n,2);
 });
 await t.test('fashion purchases and wardrobes preserve the shared economy and enforce each owner',async()=>{
  const soloRequest=crypto.randomUUID(),duplicateRequest=crypto.randomUUID(),matchRequest=crypto.randomUUID();
  await as(null,'anon');
  assert.equal((await one("select count(*)::int n from public.fashion_catalog where collection='classic'")).n,11);
  const desi = (await db.query(`
   select f.ownership_target, count(distinct f.catalog_id)::int as items, count(v.sprite_ref)::int as variants
   from public.fashion_catalog f join public.fashion_variants v using (catalog_id)
   where f.collection='desi' group by f.ownership_target order by f.ownership_target
  `)).rows;
  assert.deepEqual(desi,[{ownership_target:'BOTH',items:7,variants:14},{ownership_target:'MEHEZAD',items:8,variants:8}]);
  const manifest=JSON.parse(await readFile('src/garden/fashion.json','utf8'));
  const desiRefs=(await db.query("select sprite_ref from public.fashion_variants where catalog_id like 'desi-%'")).rows;
  assert.deepEqual(desiRefs.map(row=>row.sprite_ref).sort(),manifest.styles.filter(ref=>ref.includes('/desi-')).sort());
  assert.equal((await one('select count(*)::int n from public.character_wardrobe')).n,2);
  assert.equal((await one('select count(*)::int n from public.fashion_ownership')).n,0);
  await assert.rejects(()=>db.query('select public.purchase_fashion($1,$2)',['desi-floral-kurti',soloRequest]),/permission denied/);
  await assert.rejects(()=>db.query('select public.equip_fashion($1)',['default-labib']),/permission denied/);

  await as(stranger);
  await assert.rejects(()=>db.query('select public.purchase_fashion($1,$2)',['desi-floral-kurti',soloRequest]),/caretaker/);
  await assert.rejects(()=>db.query('select private.purchase_fashion($1,$2)',['desi-floral-kurti',soloRequest]),/caretaker/);
  await assert.rejects(()=>db.query('select public.equip_fashion($1)',['default-labib']),/belongs to Labib and Mehezad/);
  await assert.rejects(()=>db.query('select private.equip_fashion($1)',['default-labib']),/belongs to Labib and Mehezad/);
  await assert.rejects(()=>db.query('insert into public.fashion_ownership(id,catalog_id,purchased_by) values($1,$2,$3)',[soloRequest,'desi-floral-kurti',caretaker]),/permission denied/);

  await as(gardener);
  await assert.rejects(()=>db.query('select public.purchase_fashion($1,$2)',['desi-floral-kurti',soloRequest]),/caretaker/);
  await assert.rejects(()=>db.query('select private.purchase_fashion($1,$2)',['desi-floral-kurti',soloRequest]),/caretaker/);
  await db.query('select public.equip_fashion($1)',['default-labib']);
  await assert.rejects(()=>db.query('select public.equip_fashion($1)',['desi-floral-kurti']),/not available/);

  await db.exec('reset role');await db.query('update public.wallets set balance=2000 where user_id=$1',[caretaker]);
  await as(caretaker);
  await assert.rejects(()=>db.query('select public.purchase_fashion($1,$2)',['default-mehezad',crypto.randomUUID()]),/not found/);
  await assert.rejects(()=>db.query('select public.purchase($1,$2)',['desi-floral-kurti',crypto.randomUUID()]),/Decoration not found/);
  const first=(await one('select public.purchase_fashion($1,$2) result',['desi-floral-kurti',soloRequest])).result;
  assert.equal(first.purchased,true);assert.equal(first.balance,1910);
  const replay=(await one('select public.purchase_fashion($1,$2) result',['desi-floral-kurti',soloRequest])).result;
  assert.equal(replay.purchased,false);assert.equal(replay.ownership_id,soloRequest);
  const duplicate=(await one('select public.purchase_fashion($1,$2) result',['desi-floral-kurti',duplicateRequest])).result;
  assert.equal(duplicate.purchased,false);assert.equal(duplicate.ownership_id,soloRequest);
  assert.equal((await one('select balance from public.wallets where user_id=$1',[caretaker])).balance,1910);
  assert.equal((await one("select count(*)::int n from public.point_transactions where reason='fashion_purchase'")).n,1);
  await assert.rejects(()=>db.query('select public.purchase_fashion($1,$2)',['desi-casual-kurti-panjabi',soloRequest]),/different item/);
  await db.query('select public.equip_fashion($1)',['desi-floral-kurti']);
  assert.equal((await one("select catalog_id from public.character_wardrobe where character='MEHEZAD' and slot='outfit'")).catalog_id,'desi-floral-kurti');

  const matching=(await one('select public.purchase_fashion($1,$2) result',['desi-casual-kurti-panjabi',matchRequest])).result;
  assert.equal(matching.purchased,true);assert.equal(matching.balance,1660);
  await db.query('select public.equip_fashion($1)',['desi-casual-kurti-panjabi']);
  await assert.rejects(()=>db.query('select public.equip_fashion($1)',['matching-hoodies']),/not been unlocked/);
  await as(gardener);await db.query('select public.equip_fashion($1)',['desi-casual-kurti-panjabi']);
  assert.equal((await one("select catalog_id from public.character_wardrobe where character='LABIB' and slot='outfit'")).catalog_id,'desi-casual-kurti-panjabi');
  await assert.rejects(()=>db.query("update public.character_wardrobe set catalog_id='default-labib' where character='LABIB'"),/permission denied/);
  assert.equal((await one('select count(*)::int n from public.fashion_ownership')).n,2);
  await as(stranger);assert.equal((await one('select count(*)::int n from public.fashion_ownership')).n,0);
  assert.equal((await one("select count(*)::int n from public.character_wardrobe where catalog_id='desi-casual-kurti-panjabi'")).n,2);

  await db.exec('reset role');await db.query('update public.wallets set balance=100 where user_id=$1',[caretaker]);
  await as(caretaker);
  await assert.rejects(()=>db.query('select public.purchase_fashion($1,$2)',['romantic-formal-set',crypto.randomUUID()]),/LovePoints/);
  assert.equal((await one('select balance from public.wallets where user_id=$1',[caretaker])).balance,100);
  assert.equal((await one("select count(*)::int n from public.fashion_ownership where catalog_id='romantic-formal-set'")).n,0);
  assert.equal((await one("select count(*)::int n from public.point_transactions where reason='fashion_purchase'")).n,2);
  const tiers=await one("select max(s.price) filter(where f.ownership_target='MEHEZAD')::int solo_max,min(s.price) filter(where f.ownership_target='BOTH')::int matching_min from public.store_catalog s join public.fashion_catalog f on f.catalog_id=s.id where f.collection='classic'");
  assert.ok(tiers.matching_min>tiers.solo_max);
  const desiPrices=await one(`
   select array_agg(s.price order by s.price) filter(where f.ownership_target='MEHEZAD') as solo,
          array_agg(s.price order by s.price) filter(where f.ownership_target='BOTH') as matching
   from public.store_catalog s join public.fashion_catalog f on f.catalog_id=s.id
   where f.collection='desi'
  `);
  assert.deepEqual(desiPrices,{solo:[90,110,120,160,180,200,250,300],matching:[250,300,350,400,450,550,750]});
 });
 await t.test('Angry Mode is shared, reversible and restricted to the gardener without changing garden data',async()=>{
  await db.exec('reset role');
  const snapshot=()=>one("select (select epoch from public.game_clock) epoch,(select count(*)::int from public.seeds) seeds,(select count(*)::int from public.flower_content) memories,(select sum(balance)::int from public.wallets) points");
  const before=await snapshot();
  await as(null,'anon');assert.equal((await one('select public.garden_clock() state')).state.angry_mode,false);
  await assert.rejects(()=>db.query('select public.set_angry_mode(true)'),/permission denied/);
  for(const user of [caretaker,stranger]){await as(user);await assert.rejects(()=>db.query('select public.set_angry_mode(true)'),/gardener/);await assert.rejects(()=>db.query('select private.set_angry_mode(true)'),/gardener/);await assert.rejects(()=>db.query('update public.game_clock set angry_mode=true'),/permission denied/);}
  await as(gardener);await db.query('select public.set_angry_mode(true)');await db.query('select public.set_angry_mode(true)');
  await assert.rejects(()=>db.query('select public.set_angry_mode(null)'),/Choose whether/);
  for(const user of [caretaker,null]){await as(user,user?'authenticated':'anon');assert.equal((await one('select public.garden_clock() state')).state.angry_mode,true);}
  await as(gardener);await db.query('select public.set_angry_mode(false)');
  await as(null,'anon');assert.equal((await one('select public.garden_clock() state')).state.angry_mode,false);
  await db.exec('reset role');assert.deepEqual(await snapshot(),before);
 });
 await t.test('Rainbow Mode is gardener-only and atomically replaces Angry Mode without changing time or history',async()=>{
  await db.exec('reset role');const snapshot=()=>one("select (select epoch from public.game_clock) epoch,(select count(*)::int from public.seeds) seeds,(select count(*)::int from public.flower_content) memories,(select sum(balance)::int from public.wallets) points");const before=await snapshot();
  await as(null,'anon');await assert.rejects(()=>db.query('select public.set_rainbow_mode(true)'),/permission denied/);
  for(const user of [caretaker,stranger]){await as(user);await assert.rejects(()=>db.query('select public.set_rainbow_mode(true)'),/gardener/);await assert.rejects(()=>db.query('select private.set_rainbow_mode(true)'),/gardener/);await assert.rejects(()=>db.query('update public.game_clock set rainbow_mode=true'),/permission denied/);}
  await as(gardener);await db.query('select public.set_angry_mode(true)');await db.query('select public.set_rainbow_mode(true)');await db.query('select public.set_rainbow_mode(true)');
  await assert.rejects(()=>db.query('select public.set_rainbow_mode(null)'),/Choose whether/);
  for(const user of [caretaker,null]){await as(user,user?'authenticated':'anon');const state=(await one('select public.garden_clock() state')).state;assert.equal(state.rainbow_mode,true);assert.equal(state.angry_mode,false);}
  await as(gardener);await db.query('select public.set_angry_mode(false)');assert.equal((await one('select public.garden_clock() state')).state.rainbow_mode,true);
  await db.query('select public.set_angry_mode(true)');let state=(await one('select public.garden_clock() state')).state;assert.equal(state.rainbow_mode,false);assert.equal(state.angry_mode,true);
  await db.query('select public.set_rainbow_mode(true)');await db.query('select public.set_rainbow_mode(false)');state=(await one('select public.garden_clock() state')).state;assert.equal(state.rainbow_mode,false);assert.equal(state.angry_mode,false);
  await db.exec('reset role');await assert.rejects(()=>db.query('update public.game_clock set angry_mode=true,rainbow_mode=true'),/one_garden_mood/);assert.deepEqual(await snapshot(),before);
 });
 await t.test('NoData Mode is gardener-only, shared and preserves all saved records and the previous mood',async()=>{
  const snapshot=async()=>{
   await db.exec('reset role');
   const records={};
   for(const table of ['seeds','flower_content','gifts','gift_content','wallets','point_transactions','inventory','decorations'])records[table]=(await db.query(`select to_jsonb(t) row from public.${table} t order by to_jsonb(t)::text`)).rows;
   records.clock=await one('select epoch,angry_mode,rainbow_mode from public.game_clock');
   return records;
  };
  await as(null,'anon');assert.equal((await one('select public.garden_clock() state')).state.no_data_mode,false);
  await assert.rejects(()=>db.query('select public.set_no_data_mode(true)'),/permission denied/);
  for(const user of [caretaker,stranger]){
   await as(user);
   for(const enabled of [true,false]){
    await assert.rejects(()=>db.query('select public.set_no_data_mode($1)',[enabled]),/gardener/);
    await assert.rejects(()=>db.query('select private.set_no_data_mode($1)',[enabled]),/gardener/);
   }
   await assert.rejects(()=>db.query('update public.game_clock set no_data_mode=true'),/permission denied/);
  }
  for(const mood of ['angry','rainbow']){
   await as(gardener);await db.query(`select public.set_${mood}_mode(true)`);
   const before=await snapshot();
   await as(gardener);await db.query('select public.set_no_data_mode(true)');await db.query('select public.set_no_data_mode(true)');
   await assert.rejects(()=>db.query('select public.set_no_data_mode(null)'),/Choose whether/);
   for(const user of [gardener,caretaker,null]){await as(user,user?'authenticated':'anon');assert.equal((await one('select public.garden_clock() state')).state.no_data_mode,true);}
   assert.deepEqual(await snapshot(),before);
   await as(gardener);await db.query('select public.set_no_data_mode(false)');
   await as(null,'anon');assert.equal((await one('select public.garden_clock() state')).state.no_data_mode,false);
   assert.deepEqual(await snapshot(),before);
   await as(gardener);await db.query(`select public.set_${mood}_mode(false)`);
  }
 });
 await t.test('SQL and frontend agree on daylight at boundaries and before the epoch',async()=>{
  await db.exec('reset role');
  for(const elapsed of [-1_200_001,-900_000,-1,0,599_999,600_000,1_199_999,1_200_000,10_800_000]){
   const row=await one('select private.daylight($1) value',[new Date(EPOCH+elapsed).toISOString()]);assert.equal(Number(row.value)*1000,daylightTotal(EPOCH+elapsed));
  }
 });
 await t.test('public tables enforce RLS and public RPCs are security invokers',async()=>{
  await db.exec('reset role');
  const rls=await one("select count(*)::int n from pg_tables where schemaname='public' and not rowsecurity");assert.equal(rls.n,0);
  const exposed=await one("select count(*)::int n from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef");assert.equal(exposed.n,0);
 });
 await t.test('expanded decoration purchases and aquatic flowers reuse secure placement and rewards',async()=>{
  const products=(await db.query("select name,price from public.store_catalog where placement_size>0 order by price,id")).rows;
  assert.deepEqual(products.map(p=>[p.name,p.price]),[
   ['Clay Pots',40],['Birdhouse',40],['Heart Stepping Stones',50],['Wind Chimes',50],['Glowing Mushrooms',60],['Flower Cart',80],
   ['Picnic Spot',150],['Moon Nook Cat House',180],['Garden Swing',180],['Koi Pond',250],['Cherry Blossom Tree',300],
   ['Rose Heart Arch',400],['Romantic Gazebo',550],['Moonlit Bridge',650],['Fairy Cottage',750],['Mini Ferris Wheel',750],
  ]);
  const mapped=(await db.query('select id,x,y,pond_slot from public.planting_spots where id>=15 order by id')).rows;
  assert.deepEqual(mapped,[...retiredSpots,...pondSpots].map(p=>({id:p.id,x:p.x,y:p.y,pond_slot:p.pondSlot??null})));
  assert.deepEqual((await db.query('select capacity from public.decoration_slots order by id')).rows.map(r=>r.capacity),decorSlots.map(s=>s.capacity));
  const pond=crypto.randomUUID(),lily=crypto.randomUUID(),bay=11,pondPlot=1000+bay*3;
  const plant=(spot,type,id=crypto.randomUUID())=>db.query("select public.plant_seed($1,$2,$3,'Pond memory',null,null,'')",[id,spot,type]);
  const place=(slot)=>db.query("select public.place_decoration($1,$2)",[pond,slot]);
  await db.exec('reset role');await db.query("update public.wallets set balance=1000 where user_id=$1",[caretaker]);
  await db.exec("update public.game_clock set epoch=now()-interval '11 minutes'");
  await as(gardener);
  await assert.rejects(()=>db.query("select public.purchase('koi-pond',$1)",[pond]),/caretaker/);
  await assert.rejects(()=>plant(pondPlot,'pink-water-lily'),/needs a placed Koi Pond/);
  await assert.rejects(()=>plant(12,'pink-water-lily'),/different planting habitat/);
  await assert.rejects(()=>plant(15,'rose'),/central garden/);
  await assert.rejects(()=>plant(100,'sunflower'),/different planting habitat/);
  await as(caretaker);
  await assert.rejects(()=>plant(100,'moon-lily'),/gardener/);
  await db.query("select public.purchase('koi-pond',$1)",[pond]);
  await db.query("select public.purchase('koi-pond',$1)",[pond]);
  assert.equal((await one('select balance from public.wallets')).balance,750);
  await assert.rejects(()=>place(24),/larger clearing/);
  await place(bay);
  await as(gardener);
  await assert.rejects(()=>place(16),/caretaker/);
  for(const [i,type] of ['tulip','sunflower','lavender','peony','forget-me-not','jasmine'].entries())await plant(i+5,type);
  await plant(100,'pink-water-lily');await plant(101,'white-water-lily');await plant(102,'moon-lily');
  await plant(pondPlot,'pink-water-lily',lily);
  await assert.rejects(()=>plant(pondPlot,'white-water-lily'),/already holds/);
  await assert.rejects(()=>db.query('select public.water_seed($1)',[lily]),/caretaker/);
  await as(caretaker);
  await assert.rejects(()=>place(16),/active lilies/);
  await assert.rejects(()=>place(null),/active lilies/);
  await db.query('select public.water_seed($1)',[lily]);
  const open=()=>one("select public.open_memory($1,'flower') result",[lily]);
  await assert.rejects(open,/still growing/);
  await db.exec('reset role');await db.query("update public.seeds set watered_at=now()-interval '30 minutes' where id=$1",[lily]);
  await as(caretaker);assert.equal((await open()).result.awarded,10);assert.equal((await open()).result.awarded,0);
  assert.equal((await one('select balance from public.wallets')).balance,760);
  await assert.rejects(()=>place(null),/active lilies/);
  await db.exec('reset role');await db.query("update public.seeds set opened_at=now()-interval '121 seconds' where id=$1",[lily]);
  await as(caretaker);await place(16);assert.equal((await open()).result.message,'Pond memory');
  await as(gardener);await assert.rejects(()=>plant(pondPlot,'white-water-lily'),/needs a placed Koi Pond/);
  const next=crypto.randomUUID();await plant(1000+16*3,'moon-lily',next);
  await db.query('select public.remove_seed($1)',[next]);
  await plant(1000+16*3,'white-water-lily');
 });
 await t.test('cat house costs 180 LP once per request and needs a medium clearing',async()=>{
  const house=crypto.randomUUID();
  await as(gardener);await assert.rejects(()=>db.query("select public.purchase('cat-house',$1)",[house]),/caretaker/);
  await as(caretaker);
  const before=(await one('select balance from public.wallets')).balance;
  for(let i=0;i<2;i++)await db.query("select public.purchase('cat-house',$1)",[house]);
  assert.equal((await one('select balance from public.wallets')).balance,before-180);
  await assert.rejects(()=>db.query('select public.place_decoration($1,24)',[house]),/larger clearing/);
  // Recreate a pre-migration flower in this isolated database.
  await db.exec('reset role');
  await db.exec("alter table public.seeds disable trigger retire_outer_plot");
  const legacy=crypto.randomUUID();
  await db.query("insert into public.seeds(id,spot,flower_type) values($1,15,'rose')",[legacy]);
  await db.exec("alter table public.seeds enable trigger retire_outer_plot");
  await as(caretaker);
  await db.query('select public.place_decoration($1,11)',[house]);
  await assert.rejects(()=>db.query('select public.place_decoration($1,28)',[house]),/still has a flower/);
  assert.equal((await one('select slot from public.decorations where inventory_id=$1',[house])).slot,11);
  await as(gardener);await db.query('select public.remove_seed($1)',[legacy]);await as(caretaker);
  for(const slot of [11,28,29,30,31,null])await db.query('select public.place_decoration($1,$2)',[house,slot]);
 });
 await t.test('dedication grants are once-only and late confirmation changes only the original history',async()=>{
  const a=crypto.randomUUID(),b=crypto.randomUUID(),sessionA=crypto.randomUUID(),sessionB=crypto.randomUUID();
  const files=Array.from({length:4},()=>crypto.randomUUID()+'.mp3');
  const queue=(path,title)=>db.query('select public.queue_mp3($1,$2)',[path,title]);
  const claim=token=>(one('select public.authorize_dedication($1,$2) result',[first.id,token])).then(r=>r.result);
  const offer=async()=>(await one('select public.dedication_offer() result')).result;
  const history=async(before=null)=>(await db.query('select * from public.boombox_history_page($1)',[before])).rows;
  const receive=(id,token,action='confirm')=>db.query('select public.dedication_receipt($1,$2,$3)',[id,token,action]);
  await db.exec('reset role');
  await db.query("insert into auth.sessions values($1,$2,now()-interval '1 minute'),($3,$2,now()-interval '1 minute')",[sessionA,caretaker,sessionB]);
  await as(gardener);
  for(const path of files)await db.query("insert into storage.objects(bucket_id,name) values('dedications',$1)",[path]);
  await queue(files[0],'Our song');
  await queue(files[0],'Our song after a retry');
  await db.query("select public.queue_boombox('abcdefghijk')");
  assert.deepEqual((await history()).map(h=>[h.title,h.status]),[['Our song','queued']]);
  await assert.rejects(()=>offer(),/caretaker/i);
  await as(caretaker,'authenticated',sessionA);
  assert.equal(await offer(),null);
  await assert.rejects(()=>queue(files[0],'Other song'),/gardener/i);
  await db.exec('reset role');
  await db.query("update auth.sessions set created_at=clock_timestamp() where id in ($1,$2)",[sessionA,sessionB]);
  await as(caretaker,'authenticated',sessionA);
  assert.equal((await one('select public.claim_boombox() result')).result,'abcdefghijk');
  assert.equal((await one('select public.claim_boombox() result')).result,null);
  const first=await offer();
  assert.equal(first.path,files[0]);
  await as(caretaker,'authenticated',sessionB);
  assert.equal((await offer()).id,first.id);
  await as(caretaker,'authenticated',sessionA);
  assert.equal(await claim(a),true);
  assert.equal(await claim(a),true);
  assert.equal(await offer(),null);
  assert.equal((await one('select public.reserve_mp3($1) result',[a])).result,null);
  await as(caretaker,'authenticated',sessionB);
  assert.equal(await claim(b),false);
  assert.equal(await claim(a),false);
  await receive(first.id,b);
  await as(gardener);
  assert.deepEqual((await history()).map(h=>h.status),['unconfirmed']);
  await queue(files[1],'Second song');
  await queue(files[2],'Third song');
  await queue(files[1],'Retry for replaced song');
  await queue(files[3],'Fourth song');
  await as(caretaker,'authenticated',sessionB);
  assert.equal(await offer(),null);
  await receive(first.id,a,'finish');
  await receive(first.id,a);
  await as(gardener);
  const entries=await history();
  assert.deepEqual(entries.map(h=>[h.title,h.status]),[['Fourth song','queued'],['Third song','replaced'],['Second song','replaced'],['Our song','played']]);
  await as(caretaker,'authenticated',sessionA);
  await receive(first.id,a);
  await assert.rejects(()=>history(),/gardener/i);
  await as(gardener);
  assert.deepEqual(await history(entries[2].id),[entries[3]]);
  assert.deepEqual(await history(),entries);
  await assert.rejects(()=>db.query('select * from private.boombox_history'),/permission denied/);
  await as(stranger);await assert.rejects(()=>history(),/gardener/i);
  await as(null,'anon');await assert.rejects(()=>offer(),/permission denied/);
  await assert.rejects(()=>history(),/permission denied/);
 });

 await t.test('dedication dry runs protect queued and playing audio and retain completed history',async()=>{
  const paths=Array.from({length:6},()=>crypto.randomUUID()+'.mp3');
  await db.exec('reset role');
  await db.exec("update private.dedication_cleanup_window set ready_at=clock_timestamp()-interval '1 hour'");
  for(const [index,path] of paths.entries())await db.query("insert into storage.objects(bucket_id,name,created_at) values('dedications',$1,now()-make_interval(days=>$2))",[path,index===0?1:10]);
  const entries=[[paths[1],true,null,null],[paths[2],false,'2 hours',null],[paths[3],false,'-9 days','-8 days'],[paths[4],false,null,'-8 days']];
  for(const [path,waiting,protect,finish] of entries){
   if(waiting)await db.exec('update private.boombox_history set waiting=false where waiting');
   await db.query("insert into private.boombox_history(title,queued_at,path,waiting,protected_until,finished_at) values('Fixture history',now()-interval '10 days',$1,$2,now()+$3::interval,now()+$4::interval)",[path,waiting,protect,finish]);
  }
  const candidates=async(apply)=>(await db.query('select path from public.dedication_cleanup_candidates($1)',[apply])).rows.map(r=>r.path).sort();
  await as(caretaker);await assert.rejects(()=>candidates(false),/permission denied/);
  await as(null,'service_role');
  assert.deepEqual(await candidates(false),paths.slice(3).sort());
  await db.exec('reset role');
  assert.equal((await one('select count(*)::int n from private.dedication_cleanup_claims')).n,0);
  await as(null,'service_role');assert.deepEqual(await candidates(true),paths.slice(3).sort());
  await as(gardener);await assert.rejects(()=>db.query("select public.queue_mp3($1,'late upload')",[paths[5]]),/Upload missing/);
  await db.exec('reset role');
  // The Storage API remains responsible for object deletion. Simulate its successful response here.
  await db.query("delete from storage.objects where bucket_id='dedications' and name=any($1::text[])",[paths.slice(3)]);
  assert.equal((await one('select count(*)::int n from private.boombox_history where path=any($1::text[])',[paths.slice(3)])).n,2);
  assert.equal((await one("select count(*)::int n from storage.objects where name=any($1::text[])",[paths.slice(0,3)])).n,3);
 });
 await db.close();
});

test('the dedication migration carries forward the waiting song and previous history',async()=>{
 const path=crypto.randomUUID()+'.mp3',lease=crypto.randomUUID(),legacyPath=crypto.randomUUID()+'.mp3';
 const db=await fixtureDatabase(async(filename,db)=>{
  if(!filename.endsWith('_boombox_playback_and_cleanup.sql'))return;
  await db.query("insert into private.mp3_dedication(slot,path,title,queued_at) values(true,$1,'Waiting before the update',now()-interval '1 minute')",[path]);
  await db.query("insert into private.boombox_history(title,queued_at,played_at,replaced_lease,replaced_path) values('Confirmed earlier',now()-interval '1 day',now(),null,null),('Waiting for a legacy receipt',now()-interval '2 hours',null,$1,$2)",[lease,legacyPath]);
 });
 try{
  await fixtureRole(db,gardener);
  const history=async()=>(await db.query('select title,status from public.boombox_history_page(null)')).rows;
  assert.deepEqual(await history(),[
   {title:'Waiting before the update',status:'queued'},
   {title:'Waiting for a legacy receipt',status:'unconfirmed'},
   {title:'Confirmed earlier',status:'played'}
  ]);
  await fixtureRole(db,caretaker);
  await db.query('select public.ack_mp3($1,$2)',[lease,legacyPath]);
  await fixtureRole(db,gardener);
  assert.equal((await history())[1].status,'played');
 }finally{await db.close();}
});

test('shared boombox exposes scenery but keeps the current track and timeline private',async()=>{
 const db=await fixtureDatabase();
 const path=crypto.randomUUID()+'.mp3',session=crypto.randomUUID(),token=crypto.randomUUID();
 const one=async(sql,args=[]) => (await db.query(sql,args)).rows[0];
 const as=(...args)=>fixtureRole(db,...args);
 try{
  await db.query("insert into storage.objects(bucket_id,name) values('dedications',$1)",[path]);
  await as(gardener);
  await db.query("select public.queue_mp3($1,'Private dedication')",[path]);
  await db.exec('reset role');
  await db.query('insert into auth.sessions values($1,$2,clock_timestamp())',[session,caretaker]);
  await as(caretaker,'authenticated',session);
  const {song}=await one('select public.dedication_offer() as song');
  const id=song.id;
  const publish=async (seq,playing,ms,proof=token)=>(await one(
   'select public.publish_boombox_scene($1,$2,$3,$4,$5,90000) as ok',[id,proof,seq,playing,ms]
  )).ok;
  const listen=async()=>(await one('select public.listen_to_dedication($1) as audio',[id])).audio;
  assert.equal(await publish(1,true,6000),false);
  assert.equal((await one('select public.authorize_dedication($1,$2) as ok',[id,token])).ok,true);
  assert.equal(await publish(1,true,6000,crypto.randomUUID()),false);
  assert.equal(await publish(1,true,6000),true);
  await assert.rejects(listen,/gardener/i);
  await as(null,'anon');
  const visible=await one('select * from public.boombox_scene');
  assert.deepEqual(Object.keys(visible).sort(),['dedication_id','expires_at','playing','slot']);
  assert.equal(visible.playing,true);
  await assert.rejects(listen,/permission denied/);
  assert.equal((await one("select count(*)::int as n from storage.objects where bucket_id='dedications'")).n,0);
  await as(stranger);
  await assert.rejects(listen,/gardener/i);
  await assert.rejects(()=>db.query('update public.boombox_scene set playing=false'),/permission denied/);
  await as(gardener);
  const playing=await listen();
  assert.equal(playing.path,path);
  assert.equal(playing.title,'Private dedication');
  assert.ok(playing.position_ms>=6000);
  assert.equal(playing.playing,true);
  await assert.rejects(()=>publish(2,false,6500),/caretaker/i);
  await as(caretaker,'authenticated',session);
  assert.equal(await publish(3,false,7000),true);
  assert.equal(await publish(2,true,6500),false);
  await as(gardener);
  assert.deepEqual(await listen(),{path,title:'Private dedication',playing:false,position_ms:7000,duration_ms:90000});
  await as(caretaker,'authenticated',session);
  assert.equal(await publish(4,true,7200),true);
  await db.query("select public.dedication_receipt($1,$2,'finish')",[id,token]);
  assert.equal(await publish(5,true,7500),false);
  await as(gardener);
  assert.equal(await listen(),null);
  assert.equal((await one('select expires_at from public.boombox_scene')).expires_at,null);
 }finally{await db.close();}
});

test('wishes on the shooting star are kept for the two of them only',async()=>{
 const db=await fixtureDatabase();
 try{
  const wishes=async()=>(await db.query('select wished_by,wish from public.wishes order by made_at,wish')).rows;
  await fixtureRole(db,gardener);
  await db.query('select public.make_wish($1)',['  To grow old in this garden with you  ']);
  await fixtureRole(db,caretaker);
  await db.query('select public.make_wish($1)',['More slow mornings ♥']);
  assert.deepEqual(await wishes(),[
   {wished_by:'GARDENER',wish:'To grow old in this garden with you'},
   {wished_by:'CARETAKER',wish:'More slow mornings ♥'}
  ]);
  await assert.rejects(()=>db.query('select public.make_wish($1)',['   ']),/between 1 and 200/);
  await assert.rejects(()=>db.query('select public.make_wish($1)',['x'.repeat(201)]),/between 1 and 200/);
  await assert.rejects(()=>db.query("insert into public.wishes(wished_by,wish) values('CARETAKER','sneaky')"),/permission denied/);
  await fixtureRole(db,stranger);
  assert.deepEqual(await wishes(),[]);
  await assert.rejects(()=>db.query('select public.make_wish($1)',['let me in']),/Only Labib and Mehezad/);
  await fixtureRole(db,null,'anon');
  await assert.rejects(()=>wishes(),/permission denied/);
  await assert.rejects(()=>db.query('select public.make_wish($1)',['hello']),/permission denied/);
 }finally{await db.close();}
});

test('either of them can start a shared swing ride, which carries on rather than restarting',async()=>{
 const db=await fixtureDatabase();
 const swing='20000000-0000-0000-0000-000000000001',fountain='20000000-0000-0000-0000-000000000002';
 try{
  await db.exec(`insert into public.inventory(id,user_id,catalog_id) values('${swing}','${caretaker}','garden-swing'),('${fountain}','${caretaker}','fountain');
   insert into public.decorations(inventory_id,catalog_id,slot) values('${swing}','garden-swing',(select min(id) from public.decoration_slots where capacity>=3)),
    ('${fountain}','fountain',(select max(id) from public.decoration_slots where capacity>=3));`);
  const scene=async()=>(await db.query('select decoration,started_at from public.swing_scene')).rows;
  const ride=async(id)=>(await db.query('select public.swing_together($1) as at',[id])).rows[0].at;
  await fixtureRole(db,null,'anon');
  assert.deepEqual(await scene(),[{decoration:null,started_at:null}]);
  await assert.rejects(()=>ride(swing),/permission denied/);
  await fixtureRole(db,stranger);
  await assert.rejects(()=>ride(swing),/Only Labib and Mehezad/);
  await assert.rejects(()=>db.query("update public.swing_scene set started_at=now()"),/permission denied/);
  await fixtureRole(db,gardener);
  await assert.rejects(()=>ride(fountain),/not in the garden/);
  const before=Date.now();
  const first=await ride(swing);
  assert.ok(first.getTime()>=before+1000&&first.getTime()<before+5000);
  await fixtureRole(db,caretaker);
  assert.equal((await ride(swing)).getTime(),first.getTime());
  await fixtureRole(db,null,'anon');
  assert.deepEqual(await scene(),[{decoration:swing,started_at:first}]);
  await db.exec('reset role');
  await db.exec(`update public.swing_scene set started_at=now()-interval '1 minute'`);
  await fixtureRole(db,caretaker);
  assert.ok((await ride(swing)).getTime()>first.getTime());
 }finally{await db.close();}
});
