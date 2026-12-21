import test from 'node:test';
import assert from 'node:assert/strict';
import {fixtureDatabase,fixtureRole,gardener,caretaker,stranger} from './fixtures/isolated-db.mjs';

const key=(n)=>'B'+String(n).repeat(86).slice(0,86);
const secret=(n)=>String(n).repeat(22).slice(0,22);
const device=(n)=>({endpoint:`https://push.example.test/${n}`,p256dh:key(n),auth:secret(n)});
const flower='20000000-0000-0000-0000-0000000000a1',gift='30000000-0000-0000-0000-0000000000a1',purchase='40000000-0000-0000-0000-0000000000a1';

test('Web Push queues notices for the partner and the sender delivers them once',async t=>{
 const db=await fixtureDatabase();
 const as=(...args)=>fixtureRole(db,...args);
 const one=async(sql,params=[])=>(await db.query(sql,params)).rows[0];
 const save=(d)=>db.query('select public.save_push_subscription($1,$2,$3,$4)',[d.endpoint,d.p256dh,d.auth,'Test phone']);
 const outbox=async()=>{await db.exec('reset role');return (await db.query(`select p.role,o.kind,o.payload,o.source_id from private.push_outbox o
  join public.profiles p on p.id=o.recipient_id where o.cancelled_at is null order by o.id`)).rows;};
 const clearOutbox=async()=>{await db.exec('reset role');await db.exec('delete from private.push_outbox');};

 await t.test('only the two members can sign a device up, and only with real keys',async()=>{
  await as(null,'anon');await assert.rejects(()=>save(device(1)),/permission denied/);
  await as(stranger);await assert.rejects(()=>save(device(1)),/Only Labib and Mehezad/);
  await as(caretaker);
  await assert.rejects(()=>save({...device(1),endpoint:'http://push.example.test/1'}),/check constraint/);
  await assert.rejects(()=>save({...device(1),p256dh:'short'}),/check constraint/);
  await save(device(1));await save(device(1));
  await assert.rejects(()=>db.query('select * from private.push_subscriptions'),/permission denied/);
  await db.exec('reset role');
  assert.equal((await one('select count(*)::int n from private.push_subscriptions')).n,1);
 });

 await t.test('only Labib can send one direct message to the caretaker, with no retained text',async()=>{
  const id=crypto.randomUUID();
  const send=(body='Hello',key=id)=>one('select public.send_garden_message($1,$2,$3) queued',[key,'LoveGarden',body]);
  await as(null,'anon');
  await assert.rejects(()=>send(),/permission denied/);
  for(const user of [stranger,caretaker]){
   await as(user);
   await assert.rejects(()=>send(),/Only Labib/);
  }
  await as(gardener);
  await assert.rejects(()=>send(' '),/Use a title/);
  await assert.rejects(()=>send('a'.repeat(241)),/Use a title/);
  assert.equal((await send()).queued,true);
  assert.equal((await send('Another',crypto.randomUUID())).queued,false);
  assert.deepEqual(await outbox(),[{role:'CARETAKER',kind:'garden_message',source_id:id,payload:{title:'LoveGarden',body:'Hello'}}]);
  await as(null,'service_role');
  const [notice]=(await one('select public.claim_push_batch() batch')).batch;
  await db.query('select public.finish_push_batch($1)',[JSON.stringify([{id:notice.id,sent:true,delivered:[],gone:[]}])]);
  assert.deepEqual((await outbox())[0].payload,{});
  await db.exec("update private.push_outbox set created_at=now()-interval '2 minutes'");
  await as(gardener);
  assert.equal((await send()).queued,false);
  await clearOutbox();
 });

 await t.test('nothing is queued for someone with no device',async()=>{
  await as(caretaker);await db.query('select public.make_wish($1)',['A quiet wish']);
  assert.deepEqual(await outbox(),[]);
  await as(gardener);await save(device(2));
 });

 await t.test('only fresh caretaker logins notify Labib, once per session',async()=>{
  const [first,second,old,other]=Array.from({length:4},()=>crypto.randomUUID());
  const notify=()=>db.query('select public.notify_garden_sign_in()');
  await db.exec('reset role');
  await db.query(`insert into auth.sessions values
   ($1,$5,now()-interval '1 minute'),($2,$5,now()),($3,$5,now()-interval '1 hour'),($4,$6,now())`,
   [first,second,old,other,caretaker,gardener]);
  await as(null,'anon');
  await assert.rejects(notify,/permission denied/);
  for(const [user,session] of [[gardener,other],[stranger,first],[caretaker,old],[caretaker,other],[caretaker,null]]){
   await as(user,'authenticated',session);
   await notify();
  }
  assert.deepEqual(await outbox(),[]);
  for(const session of [first,first,second]){
   await as(caretaker,'authenticated',session);
   await notify();
  }
  const rows=await outbox();
  assert.deepEqual(rows.map(r=>[r.role,r.kind,r.payload]),Array(2).fill(['GARDENER','caretaker_sign_in',{}]));
  assert.ok(!JSON.stringify(rows).includes(first));
  await as(gardener);
  await db.query("select public.set_push_preferences(array['watered'])");
  await as(null,'service_role');
  assert.deepEqual((await one('select public.claim_push_batch() b')).b,[]);
  await clearOutbox();
  await db.query('delete from private.push_preferences where user_id=$1',[gardener]);
 });

 await t.test('planting, watering and opening notify the other person, never the actor',async()=>{
  await as(gardener);
  await db.query('select public.plant_seed($1,0,$2,$3,null,null,$4)',[flower,'rose','Secret words','']);
  assert.deepEqual(await outbox(),[{role:'CARETAKER',kind:'planted',payload:{flower:'Blush rose',seed:flower},source_id:flower}]);
  await clearOutbox();
  await as(caretaker);await db.query('select public.water_seed($1)',[flower]);await db.query('select public.water_seed($1)',[flower]);
  assert.deepEqual((await outbox()).map(r=>[r.role,r.kind]),[['GARDENER','watered'],['CARETAKER','bloom_ready']]);
  const timing=await one(`select o.deliver_after,s.watered_at,
   private.daylight(o.deliver_after)-private.daylight(s.watered_at) grown,
   private.daylight(o.deliver_after-interval '1 second')-private.daylight(s.watered_at) almost,
   o.deliver_after>s.watered_at+interval '4 minutes' later from private.push_outbox o join public.seeds s on s.id::text=o.source_id where o.kind='bloom_ready'`);
  assert.equal(Number(timing.grown),300);
  assert.ok(Number(timing.almost)<300);
  assert.equal(timing.later,true);
  // Nothing about the memory itself goes into a payload.
  assert.ok(!JSON.stringify(await outbox()).includes('Secret words'));
  await db.exec("update public.seeds set watered_at=now()-interval '1 day' where id='"+flower+"'");
  await clearOutbox();
  await as(caretaker);await db.query('select public.open_memory($1,$2)',[flower,'flower']);
  assert.deepEqual((await outbox()).map(r=>[r.role,r.kind]),[['GARDENER','bloom_opened']]);
  await clearOutbox();
 });

 await t.test('bloom times line up with the garden clock at any time of day',async()=>{
  await db.exec('reset role');
  const rows=(await db.query(`select private.daylight(private.bloom_ready_at(w))-private.daylight(w) grown,
   private.daylight(private.bloom_ready_at(w)-interval '1 second')-private.daylight(w) almost
   from (select (select epoch from public.game_clock)+make_interval(secs=>s) w from generate_series(0,2400,37) s) t`)).rows;
  for(const row of rows){assert.equal(Number(row.grown),300);assert.ok(Number(row.almost)<300);}
 });

 await t.test('gifts, songs and wishes reach the partner',async()=>{
  await as(gardener);await db.query("select public.hide_gift($1,0,'teddy','A note',null,null,'')",[gift]);
  await as(caretaker);await db.query('select public.open_memory($1,$2)',[gift,'gift']);
  await db.exec('reset role');
  await db.exec("insert into private.boombox_history(title,queued_at,path,waiting) values('Our song title',now(),'song.mp3',true)");
  await db.exec("update private.boombox_history set played_at=now() where path='song.mp3'");
  await db.exec("update private.boombox_history set played_at=now() where path='song.mp3'");
  await as(gardener);await db.query('select public.make_wish($1)',['From Labib']);
  await as(caretaker);await db.query('select public.make_wish($1)',['From Mehezad']);
  const rows=await outbox();
  // Leaving a song sends Mehezad nothing; only the play reaches Labib.
  assert.deepEqual(rows.map(r=>[r.role,r.kind]),[['CARETAKER','gift_hidden'],['GARDENER','gift_found'],
   ['GARDENER','song_played'],['CARETAKER','wish'],['GARDENER','wish']]);
  assert.deepEqual(rows[0].payload,{gift_id:gift});
  assert.equal(rows[1].payload.gift,'Teddy bear');
  assert.deepEqual(rows.slice(3).map(r=>r.payload.by),['GARDENER','CARETAKER']);
  for(const text of ['Our song title','From Labib','A note'])assert.ok(!JSON.stringify(rows).includes(text));
  await clearOutbox();
 });

 await t.test('purchases start off and each person picks their own kinds',async()=>{
  await db.exec('reset role');await db.query('insert into public.wallets values($1,1000) on conflict(user_id) do update set balance=1000',[caretaker]);
  await as(caretaker);await db.query('select public.purchase($1,$2)',['lantern',purchase]);
  assert.deepEqual(await outbox(),[]);
  await as(gardener);
  assert.ok(!(await one('select public.push_settings() s')).s.enabled_kinds.includes('purchase'));
  await assert.rejects(()=>db.query("select public.set_push_preferences(array['purchase','fireworks'])"),/Unknown notification kind/);
  const saved=(await one("select public.set_push_preferences(array['purchase','purchase','watered']) s")).s;
  assert.deepEqual(saved.enabled_kinds,['purchase','watered']);
  await as(caretaker);await db.query('select public.purchase($1,$2)',['bench',crypto.randomUUID()]);
  await db.query('select public.make_wish($1)',['Not this time']);
  assert.deepEqual((await outbox()).map(r=>[r.kind,r.payload]),[['purchase',{item:'Garden bench'}]]);
  await as(stranger);await assert.rejects(()=>db.query('select public.push_settings()'),/Only Labib and Mehezad/);
  await clearOutbox();
  await as(gardener);await db.query("select public.set_push_preferences(array['planted','watered','bloom_ready','bloom_opened','gift_hidden','gift_found','song_waiting','song_played','wish'])");
 });

 await t.test('the sender claims due notices, reports results and forgets dead devices',async()=>{
  await as(caretaker);await save(device(4));
  await assert.rejects(()=>db.query('select public.claim_push_batch()'),/permission denied/);
  await assert.rejects(()=>db.query(`select public.finish_push_batch('[]')`),/permission denied/);
  assert.equal((await one('select public.send_test_push() q')).q,true);
  assert.equal((await one('select public.send_test_push() q')).q,false);
  await as(gardener);
  await db.query('select public.plant_seed($1,1,$2,$3,null,null,$4)',[crypto.randomUUID(),'daisy','Hello','']);
  await as(null,'service_role');
  const batch=(await one('select public.claim_push_batch() b')).b;
  assert.deepEqual(batch.map(n=>n.kind),['test','planted']);
  assert.deepEqual(batch[0].subscriptions.map(s=>s.endpoint).sort(),[device(1).endpoint,device(4).endpoint]);
  const kept=batch[0].subscriptions.find(s=>s.endpoint===device(1).endpoint).id,dead=batch[1].subscriptions.find(s=>s.endpoint===device(4).endpoint).id;
  assert.deepEqual((await one('select public.claim_push_batch() b')).b,[],'claimed notices are not handed out twice');
  await db.query('select public.finish_push_batch($1)',[JSON.stringify([
   {id:batch[0].id,sent:true,delivered:[kept],gone:[]},
   {id:batch[1].id,sent:false,error:'Push service busy',gone:[dead]}])]);
  await db.exec('reset role');
  const states=(await db.query('select kind,sent_at is not null sent,error,attempts from private.push_outbox order by id')).rows;
  assert.deepEqual(states,[{kind:'test',sent:true,error:null,attempts:1},{kind:'planted',sent:false,error:'Push service busy',attempts:1}]);
  assert.equal((await one('select count(*)::int n from private.push_subscriptions where last_success_at is not null')).n,1);
  assert.equal((await one('select count(*)::int n from private.push_subscriptions')).n,2);
  // The failed notice is retried, up to five tries.
  await as(null,'service_role');
  for(let attempt=2;attempt<=5;attempt++){
   const retry=(await one('select public.claim_push_batch() b')).b;
   assert.deepEqual(retry.map(n=>n.kind),['planted']);
   await db.query('select public.finish_push_batch($1)',[JSON.stringify([{id:retry[0].id,sent:false,error:'Still busy'}])]);
  }
  assert.deepEqual((await one('select public.claim_push_batch() b')).b,[]);
  await clearOutbox();
 });

 await t.test('a reminder for a bloom that was opened or switched off is dropped',async()=>{
  const seed=crypto.randomUUID();
  await as(gardener);await db.query('select public.plant_seed($1,2,$2,$3,null,null,$4)',[seed,'tulip','Hello','']);
  await as(caretaker);await db.query('select public.water_seed($1)',[seed]);
  await as(null,'service_role');
  assert.deepEqual((await one('select public.claim_push_batch() b')).b.map(n=>n.kind),['planted','watered']);
  await db.exec('reset role');
  await db.query("update public.seeds set watered_at=now()-interval '1 day' where id=$1",[seed]);
  await db.exec("update private.push_outbox set deliver_after=now()-interval '1 second' where kind='bloom_ready'");
  await as(caretaker);await db.query('select public.open_memory($1,$2)',[seed,'flower']);
  await as(null,'service_role');
  assert.deepEqual((await one('select public.claim_push_batch() b')).b.map(n=>n.kind),['bloom_opened']);
  await db.exec('reset role');
  assert.equal((await one("select error from private.push_outbox where kind='bloom_ready'")).error,'The bloom was already opened or removed');
  await clearOutbox();
  await as(caretaker);await db.query('select public.make_wish($1)',['Turned off later']);
  await as(gardener);await db.query("select public.set_push_preferences(array['watered'])");
  await as(null,'service_role');
  assert.deepEqual((await one('select public.claim_push_batch() b')).b,[]);
 });

 await t.test('signing a device out stops its notices',async()=>{
  await as(gardener);await db.query('select public.delete_push_subscription($1)',[device(1).endpoint]);
  await as(caretaker);await db.query('select public.delete_push_subscription($1)',[device(1).endpoint]);
  await assert.rejects(()=>db.query('select public.send_test_push()'),/Turn on notifications/);
  await db.exec('reset role');
  assert.equal((await one('select count(*)::int n from private.push_subscriptions where user_id=$1',[caretaker])).n,0);
 });
});
