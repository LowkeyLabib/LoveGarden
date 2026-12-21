import test from 'node:test';
import assert from 'node:assert/strict';
import {Kitten} from '../src/garden/kitten.ts';
import {CatHouse,beds} from '../src/garden/catHouse.ts';
import {Shontu} from '../src/garden/shontu.ts';
import {WalkingMap} from '../src/garden/characters.ts';
import {decorSlots,iso,groundPoint} from '../src/garden/world.ts';

const map=new WalkingMap([]),cat=new Shontu();
const pair=()=>['labib','mehezad'].map((person,i)=>({person,...iso(5.5,6.5+i*2),pose:'idle',direction:'se'}));
test('both people can pet and carry; competing human actions preempt contact',()=>{
 for(const who of ['labib','mehezad'])for(const variant of [.5,.9]){
  const k=new Kitten(),p=pair().find(a=>a.person===who);
  k.point=groundPoint(p.x+10,p.y+3);k.begin('friend',1000,who,variant);
  for(let now=1000;now<3000;now+=80)k.step(now,.08,map,pair(),cat,true);
  assert.equal(k.art,variant>.65?'held':'petted');
  const stopped=pair();k.step(3080,.08,map,stopped,cat,false);
  assert.ok(stopped.every(a=>!a.catPose));
  for(let now=3160;now<4200;now+=80)k.step(now,.08,map,pair(),cat,false);
  assert.equal(k.lift,0);
 }
});
test('spontaneous kitten play, social choices and recovery stay on walkable ground',()=>{
 const k=new Kitten(),visits={labib:0,mehezad:0},kinds=new Set(),art=new Set();
 let previous='';
 for(let now=1000;now<2000000;now+=160){
  k.step(now,.16,map,pair(),cat,true);kinds.add(k.activity);art.add(k.art);
  if(k.activity==='friend'&&previous!=='friend')visits[k.host]++;
  previous=k.activity;assert.ok(map.canWalk(k.point));
 }
 assert.equal(kinds.size,6);assert.ok(visits.labib>visits.mehezad);
 for(const a of ['run','pounce','crouch','curl','groom','stretch','loaf','paw'])assert.ok(art.has(a),a);
 const still=k.frame(3000,true);assert.deepEqual(still,k.frame(6700,true));
});
test('shared, adult-only and kitten-only house naps use separate reachable beds',()=>{
 const slot=11,site=decorSlots[slot],m=new WalkingMap([{slot,catalog_id:'cat-house'}]);
 const house=new CatHouse(),a=new Shontu(),k=new Kitten();house.reset([site]);
 const seen=new Set();
 for(let t=1000;t<500000;t+=160){
  house.step(t,.16,m,a,k);
  const asleep=(who,pet)=>house.has(who)&&Math.hypot(iso(pet.point.u,pet.point.v).x-site.x-beds[who].x,
   iso(pet.point.u,pet.point.v).y-site.y-beds[who].y)<.05;// a walk ends within .05 px of its goal
  const adult=asleep('adult',a),little=asleep('kitten',k);
  if(adult&&little)seen.add('both');
  if(adult&&!house.has('kitten'))seen.add('adult');
  if(little&&!house.has('adult'))seen.add('kitten');
  assert.ok(m.canWalk(a.point)&&m.canWalk(k.point));
 }
 assert.equal(seen.size,3);house.reset([]);
 assert.ok(!house.has('adult')&&!house.has('kitten'));
});
