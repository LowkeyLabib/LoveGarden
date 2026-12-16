import assert from 'node:assert/strict';
import test from 'node:test';
import {CharacterDirector,WalkingMap} from '../src/garden/characters.ts';
import {CharacterTimeline} from '../src/garden/characterTimeline.ts';
import {benchLane} from '../src/garden/positions.ts';
import {groundPoint,iso} from '../src/garden/world.ts';

const layout=[
 ['lantern',1],['heart',2],['heart',5],['tree',6],['heart',7],['arch',3],
 ['seasonal',10],['garden-birdhouse',27],['fairy-cottage',19],['fountain',4],['cat-house',28],
].map(([catalog_id,slot])=>({catalog_id,slot,inventory_id:'fixture-'+slot}));
const scene=(decorations=layout)=>({
 decorations,seeds:[],gifts:[],fashion:{variants:[],equipped:[]},epoch:0,
 angryMode:false,rainbowMode:false,noDataMode:false,
});

test('the natural garden moves both people and both cats around its placed objects',()=>{
 const state=scene(), director=new CharacterDirector(true,true);
 const map=new WalkingMap(state.decorations,false,0,{state,now:0});
 const walked=new Set(),catSpots=new Set(),kittenSpots=new Set(),activities=new Set();
 let benchVisited=false;
 for(let t=0;t<=210_000;t+=80){
  const pair=director.update(state,t,.08);
  for(const p of pair){
   if(p.bench)benchVisited=true;
   if(p.moment)activities.add(p.moment.kind);
   if(p.pose!=='walk')continue;
   walked.add(p.person);
   assert.equal(map.canWalk(groundPoint(p.x,p.y)),true,JSON.stringify(p));
  }
  const adult=director.cat.frame(t);
  const kitten=director.kitten.frame(t);
  catSpots.add(Math.round(adult.x)+':'+Math.round(adult.y));
  kittenSpots.add(Math.round(kitten.x)+':'+Math.round(kitten.y));
 }
 assert.deepEqual([...walked].sort(),['labib','mehezad']);
 assert.ok(catSpots.size>20&&kittenSpots.size>20);
 assert.ok(activities.size>0);
 assert.ok(benchVisited);
 assert.equal(state.decorations.length,11);
});

test('the live cast uses the saved orientation for either bench seat',()=>{
 const bench={catalog_id:'bench',inventory_id:'turned-bench',slot:9,placement_u:12,placement_v:15,facing:3};
 const state={...scene([bench]),sharedBoombox:true,boombox:true};
 const timeline=new CharacterTimeline(true);
 const pair=timeline.sample(state,0,true);
 for(const p of pair){
  assert.equal(p.bench?.key,'decor-turned-bench');
  assert.equal(p.direction,'ne');
  assert.deepEqual({x:p.x,y:p.y},iso(benchLane(p.bench,p.person).u,benchLane(p.bench,p.person).v));
 }
});

test('Routes still block fence rails and their posts when it rains',()=>{
 const state={...scene(),angryMode:true};
 const map=new WalkingMap(state.decorations,true,0,{state,now:0});
 assert.equal(map.canTravel({u:11,v:17},{u:11,v:18}),false);
 assert.equal(map.canWalk({u:19.5,v:10}),false);
});

test('Walking keeps a steady facing: no one-step reversals and long straight stretches',()=>{
 const state=scene(), director=new CharacterDirector(true,true);
 const opposite={ne:'sw',sw:'ne',nw:'se',se:'nw'};
 const counts={labib:{reversals:0,blips:0,legs:[]},mehezad:{reversals:0,blips:0,legs:[]}};
 const history={labib:[],mehezad:[]},leg={labib:0,mehezad:0};
 for(let t=0;t<=150_000;t+=80){
  for(const p of director.update(state,t,.08)){
   const h=history[p.person],c=counts[p.person];
   h.push(p);if(h.length>3)h.shift();
   const [r,q]=[h[h.length-3],h[h.length-2]];
   if(p.pose!=='walk'){if(leg[p.person])c.legs.push(leg[p.person]);leg[p.person]=0;continue;}
   if(!q||q.pose!=='walk'||q.direction===p.direction){leg[p.person]++;continue;}
   c.legs.push(leg[p.person]);leg[p.person]=1;
   if(opposite[q.direction]===p.direction)c.reversals++;
   if(r?.pose==='walk'&&r.direction===p.direction)c.blips++;
  }
 }
 for(const [person,c] of Object.entries(counts)){
  const legs=c.legs.sort((a,b)=>a-b),median=legs[legs.length>>1]*80;
  assert.equal(c.blips,0,`${person} flicked to another facing for a single step`);
  assert.ok(c.reversals<=2,`${person} turned straight back ${c.reversals} times`);
  assert.ok(median>=800,`${person} turned every ${median} ms`);
 }
});

test('whoever reaches the bench second sits down beside the first instead of standing stuck',()=>{
 const state=scene(), director=new CharacterDirector(true,true);
 const longest={labib:0,mehezad:0},stuck={labib:0,mehezad:0};
 let joined=0;
 for(let t=0;t<=1_800_000;t+=80){
  const poses=director.update(state,t,.08);
  for(const p of poses){
   const other=poses.find(q=>q.person!==p.person);
   const waiting=other.bench&&!p.bench&&p.pose!=='walk'&&Math.hypot(p.x-other.bench.x,p.y-other.bench.y)<36;
   stuck[p.person]=waiting?stuck[p.person]+80:0;
   longest[p.person]=Math.max(longest[p.person],stuck[p.person]);
   if(p.bench&&other.bench)joined++;
  }
 }
 assert.ok(joined>0,'they never shared the bench');
 assert.ok(longest.labib<2000&&longest.mehezad<2000,`stood beside the seated partner for ${JSON.stringify(longest)} ms`);
});

test('nobody twitches left and right on the spot while getting round the other',()=>{
 // Labib used to rock between the two sides of Mehezad every step when his spot for a little
 // moment lay straight behind her, and replay her small hesitations while following her.
 // Both gardens below caught that within their first minutes.
 for(const [decorations,minutes] of [[[],6],[layout,25]]){
  const state=scene(decorations), director=new CharacterDirector(true,true);
  const recent={labib:[],mehezad:[]};
  for(let t=0;t<=minutes*60_000;t+=80){
   for(const p of director.update(state,t,.08)){
    const r=recent[p.person];
    r.push(p);if(r.length>25)r.shift();
    const xs=r.map(q=>q.x),ys=r.map(q=>q.y);
    const onTheSpot=Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys))<12;
    const turns=r.filter((q,i)=>i&&q.direction!==r[i-1].direction).length;
    assert.ok(!onTheSpot||turns<=6,`${p.person} turned ${turns} times in 2 s on the spot at ${t} ms (${r.map(q=>q.direction).join(' ')})`);
   }
  }
 }
});
