import test from 'node:test';
import assert from 'node:assert/strict';
import {CharacterDirector,WalkingMap} from '../src/garden/characters.ts';
import {CharacterTimeline,characterStepMs} from '../src/garden/characterTimeline.ts';
import {decorSlots} from '../src/garden/world.ts';
const epoch=Date.parse('2026-01-01T00:00:00Z');
const garden=()=>({seeds:[],gifts:[],decorations:[],catalog:[],inventory:[],transactions:[],fashion:{variants:[],equipped:[]},balance:0,role:'GUEST',epoch,serverTime:epoch,angryMode:false,rainbowMode:false,noDataMode:false});
const run=(director,state,start,seconds)=>{const history=[];for(let t=0;t<=seconds;t+=.1)history.push(director.update(state,start+t*1000,.1));return history;};
test('walking routes avoid plots, water, scenery and placed decorations',()=>{
 const map=new WalkingMap([{inventory_id:'test',catalog_id:'cottage',slot:0}]);
 const path=map.path({u:5.5,v:6.5},{u:17,v:12.5});assert.ok(path?.length);
 assert.ok(path.every(p=>map.canWalk(p)));assert.equal(map.canWalk({u:3,v:11}),false);assert.equal(map.canWalk({u:7,v:6}),false);assert.equal(map.canWalk({u:7,v:14}),false);
 for(let i=1;i<path.length;i++)assert.ok(Math.abs(path[i].u-path[i-1].u)+Math.abs(path[i].v-path[i-1].v)<=.5001);
});
test('Labib follows Mehezad and both can still sit together',()=>{
 const state=garden(),before=JSON.stringify(state),history=run(new CharacterDirector(),state,epoch,120);
 const separation=([a,b])=>Math.hypot(a.x-b.x,a.y-b.y);
 assert.ok(history.some(pair=>pair.every(p=>p.pose==='walk')&&separation(pair)<35));
 const following=history.slice(280,750);
 assert.ok(following.filter(pair=>separation(pair)<38).length>following.length*.8);
 assert.ok(following.every(pair=>separation(pair)>=16));
 assert.ok(history.some(pair=>pair.every(p=>p.pose==='sit')));
 assert.ok(history.every(pair=>pair.every(p=>!p.gesture)));
 assert.equal(JSON.stringify(state),before);
});
test('successful plant and water transitions animate the right person without replaying old records',()=>{
 const state=garden(),director=new CharacterDirector();director.update(state,epoch,0);
 const seed={id:'seed',spot:6,flower_type:'rose',planted_at:new Date(epoch+1000).toISOString(),watered_at:null,opened_at:null};
 state.seeds=[seed];const planting=run(director,state,epoch+1000,20);assert.ok(planting.some(pair=>pair.some(p=>p.person==='labib'&&p.pose==='plant')));
 state.seeds=[{...seed,watered_at:new Date(epoch+22000).toISOString()}];const watering=run(director,state,epoch+22000,20);assert.ok(watering.some(pair=>pair.some(p=>p.person==='mehezad'&&p.pose==='water')));
 assert.ok(run(new CharacterDirector(),state,epoch+240000,10).every(pair=>pair.every(p=>p.pose!=='plant'&&p.pose!=='water')));
});
test('Rain Mode seats the couple apart; Rainbow Mode restores both with hearts',()=>{
 const state=garden(),director=new CharacterDirector();state.angryMode=true;const storm=run(director,state,epoch,100);
 assert.ok(storm.every(pair=>pair.length===2&&pair.every(p=>!p.hearts&&!p.moment)));assert.equal(storm.at(-1)[1].pose,'sit');assert.ok(storm.some(([a])=>a.pose==='smoke'));assert.ok(Math.abs(storm.at(-1)[0].x-storm.at(-1)[1].x)>20);
 state.angryMode=false;state.rainbowMode=true;const pair=director.update(state,epoch+101000,.1);assert.equal(pair.length,2);assert.ok(pair.every(p=>p.hearts));
});
test('reduced motion uses stable poses and never smokes or runs walking animation',()=>{
 const state=garden(),director=new CharacterDirector();const first=director.update(state,epoch,0,true),later=director.update(state,epoch+110000,110,true);
 assert.deepEqual(first,later);assert.ok(later.every(p=>p.pose==='idle'&&p.frame===0));
});
test('a shared swing visit walks both characters to their seats without jumps',()=>{
 const state=garden();
 state.decorations=[{inventory_id:'swing',catalog_id:'garden-swing',slot:10}];
 const history=run(new CharacterDirector(),state,epoch+196_000,40);
 const seated=history.find(pair=>pair.every(p=>p.pose==='sit'));
 assert.ok(seated);
 // On the swing itself: its seat hangs a little in front of the frame's anchor.
 assert.ok(seated.every(p=>p.swing?.key==='decor-swing'&&Math.abs(p.x-decorSlots[10].x)<14&&Math.abs(p.y-decorSlots[10].y)<8));
 for(let i=1;i<history.length;i++)for(let n=0;n<2;n++){
  const a=history[i-1][n],b=history[i][n];
  assert.ok(Math.hypot(b.x-a.x,b.y-a.y)<3.5);
 }
});
test('characters use saved bench placement and cancel actions for removed flowers',()=>{
 const state=garden();state.decorations=[{inventory_id:'bench',catalog_id:'bench',slot:1}];
 const director=new CharacterDirector(),history=run(director,state,epoch+80000,30);
 const seated=history.find(pair=>pair.every(p=>p.pose==='sit'));assert.ok(seated);
 assert.equal(seated[0].x,decorSlots[1].x-14);assert.equal(seated[1].y,decorSlots[1].y+5);assert.equal(state.decorations[0].slot,1);
 const time=epoch+111000;state.seeds=[{id:'removed',spot:6,flower_type:'rose',planted_at:new Date(time).toISOString(),watered_at:null,opened_at:null}];director.update(state,time,.1);
 state.seeds=[{...state.seeds[0],removed_at:new Date(time+1000).toISOString()}];
 assert.ok(run(director,state,time+1000,10).every(pair=>pair.every(p=>p.pose!=='plant')));
});
test('viewers share rare smoking opportunities, both outcomes, and a close follow after the catch',()=>{
 const state=garden(),caretaker={...state,role:'CARETAKER'},before=JSON.stringify(state);
 const guest=new CharacterDirector(),member=new CharacterDirector();
 const starts=[],caught=[],closeAfterCatch=[];
 let previous,finishTime,afterThrow;
 for(let elapsed=0;elapsed<=920_000;elapsed+=80){
  const now=epoch+elapsed,pair=guest.update(state,now,.08);
  if(elapsed===254_000)caretaker.decorations=[];
  const local=member.update(caretaker,now,.08);
  const [labib,mehezad]=pair;
  assert.deepEqual(local,pair);
  const gap=Math.hypot(labib.x-mehezad.x,labib.y-mehezad.y);
  if(labib.gesture==='lookout'&&previous!=='lookout'){
   assert.ok(gap>=85);
   starts.push(elapsed);
  }
  if(previous==='smoking'&&!labib.gesture)finishTime=elapsed-starts.at(-1);
  if(mehezad.gesture&&mehezad.gesture!==caught.at(-1))caught.push(mehezad.gesture);
  if(previous==='smoking'&&labib.gesture==='surprised')assert.ok(gap<84);
  if(mehezad.gesture==='throw')afterThrow=elapsed;
  if(afterThrow&&elapsed>afterThrow+1500&&elapsed<afterThrow+30_000)closeAfterCatch.push(gap);
  previous=labib.gesture;
 }
 assert.equal(starts.length,2);
 assert.ok(starts[1]-starts[0]>=9*60_000&&starts[1]-starts[0]<=15*60_000);
 assert.ok(finishTime>=15_000&&finishTime<=20_000);
 assert.deepEqual(caught,['hurry','scold','bonk','snatch','throw']);
 assert.ok(closeAfterCatch.filter(gap=>gap>=16&&gap<27).length>closeAfterCatch.length*.7);
 assert.equal(JSON.stringify(state),before);
 const resumed=guest.update(state,epoch+2_000_000,0);
 assert.ok(resumed.every(p=>!p.gesture));
 const fresh=new CharacterDirector().update(state,epoch+starts[1]+3000,0);
 assert.ok(fresh.every(p=>!p.gesture));
});

test('the server clock reconstructs shared walking, affectionate scenes and bench poses for late joins and resumes',()=>{
 const state=garden(),rolling=new CharacterTimeline(),resumed=new CharacterTimeline(),seen=new Set();
 for(let elapsed=0;elapsed<=720_000;elapsed+=characterStepMs){
  const now=epoch+elapsed,pair=rolling.sample(state,now,false);
  const mode=pair.some(p=>p.moment)?pair[0].moment.kind:pair.every(p=>p.pose==='sit')?'bench':pair.some(p=>p.pose==='walk')?'walk':'';
  if(!mode||seen.has(mode))continue;
  seen.add(mode);
  const late=new CharacterTimeline().sample({...state,role:'CARETAKER'},now,false);
  assert.deepEqual(late,pair);
  resumed.pause();
  assert.deepEqual(resumed.sample(state,now,false),pair);
  if(seen.has('walk')&&seen.has('bench')&&seen.has('hug'))break;
 }
 assert.ok(seen.has('walk')&&seen.has('bench')&&[...seen].some(kind=>kind!=='walk'&&kind!=='bench'));
});
test('reduced-motion rain and boombox pose the characters immediately and recover to ambient',()=>{
 const state=garden(),timeline=new CharacterTimeline();
 const rain=timeline.sample({...state,angryMode:true},epoch+1000,true);
 assert.ok(rain.every(p=>p.pose==='sit'&&p.frame===0));
 assert.ok(Math.abs(rain[0].x-rain[1].x)>20);
 const boombox=timeline.sample({...state,boombox:true},epoch+1080,true);
 assert.ok(boombox.every(p=>p.pose==='sit'&&p.frame===0));
 assert.equal(boombox[0].boombox,true);
 assert.ok(timeline.sample(state,epoch+1200,true).every(p=>!p.boombox&&p.pose==='idle'));
});
test('Labib fetches the boombox through the cottage door and takes it back after the song',()=>{
 const director=new CharacterDirector(false,true),state=garden(),frames=[];
 const play=(s,from,to)=>{for(let t=from;t<to;t+=.05){const l=director.update(s,epoch+t*1000,.05).find(p=>p.person==='labib');frames.push({t,song:!!s.boombox,...l});}};
 play(state,0,20);play({...state,boombox:true},20,70);play(state,70,130);
 const trip=song=>frames.filter(f=>f.song===song&&f.t>=(song?20:70));
 for(const song of [true,false]){
  const part=trip(song),inside=part.findIndex(f=>f.away),outside=part.findIndex((f,i)=>i>inside&&!f.away);
  assert.ok(inside>0&&outside>inside,'he goes into the cottage and comes back out');
  assert.equal(part.slice(0,inside).findLast(f=>f.door!==undefined)?.door,1,'the door is open as he steps in');
  assert.ok(part.slice(inside,outside).some(f=>f.door===undefined),'the door shuts while he is inside');
  assert.equal(part[outside].boombox,song,'he comes out with the boombox only when fetching it');
  assert.ok(part.slice(outside).some(f=>f.door===undefined),'the door shuts behind him');
  assert.equal(part.slice(0,inside).every(f=>f.boombox===!song),true,'he carries it in only on the way back');
 }
 assert.ok(trip(true).some(f=>f.pose==='sit'&&f.bench&&f.boombox),'he sits with it during the song');
 assert.ok(trip(false).every(f=>f.pose!=='sit'||f.bench),'he never sits on bare ground beside the bench');
 for(let i=1;i<frames.length;i++)if(!frames[i].away&&!frames[i-1].away)
  assert.ok(Math.hypot(frames[i].x-frames[i-1].x,frames[i].y-frames[i-1].y)<8,`no jump at ${frames[i].t.toFixed(2)}s`);
});
test('nobody jumps when the shared garden starts a new block or a decoration moves',()=>{
 const timeline=new CharacterTimeline(true),base={...garden(),decorations:[{inventory_id:'b',catalog_id:'bench',slot:1}]};
 let state=base,last={},largest=0,where='';
 const start=epoch+3_600_000;
 for(let t=start;t<start+9*60_000;t+=40){
  const moved=t>=start+300_000;
  if(moved!==(state.decorations.length>1))state={...state,decorations:moved?[...base.decorations,{inventory_id:'c',catalog_id:'cat-house',slot:3}]:base.decorations};
  const all=[...timeline.sample(state,t,false),{...timeline.cat(t,false),person:'shontu'},{...timeline.kitten(t,false),person:'kitten'}];
  for(const p of all){
   const l=last[p.person];
   if(l&&!p.away&&!l.away){const d=Math.hypot(p.x-l.x,p.y-l.y);if(d>largest){largest=d;where=`${p.person} at ${((t-start)/1000).toFixed(1)}s`;}}
   last[p.person]=p;
  }
 }
 assert.ok(largest<15,`largest single-frame move was ${largest.toFixed(1)}px (${where})`);
});
