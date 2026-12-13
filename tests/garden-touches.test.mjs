import test from 'node:test';
import assert from 'node:assert/strict';
import {CharacterTimeline,characterStepMs} from '../src/garden/characterTimeline.ts';
import {WalkingMap} from '../src/garden/characters.ts';
import {Kitten} from '../src/garden/kitten.ts';
import {Shontu} from '../src/garden/shontu.ts';
import {benchScoot,DedicationMoves,PassingWave,rainUmbrella} from '../src/garden/gardenTouches.ts';

const epoch=Date.UTC(2026,0,1);
const garden={epoch,seeds:[],decorations:[],angryMode:false,rainbowMode:false,noDataMode:false};
const pair=(gap=30,pose='walk')=>['labib','mehezad'].map((person,i)=>({person,x:i*gap,y:0,pose,direction:'se',frame:0,depth:0,hearts:false}));

test('a tap peeks without extending the nap or changing another viewer',()=>{
 const local=new CharacterTimeline(),other=new CharacterTimeline();
 for(const viewer of [local,other])viewer.sample(garden,epoch,false);
 const sleeping=local.cat(epoch,false);
 local.peekAtShontu(epoch,false);
 for(const [offset,index] of [[80,0],[400,1],[880,2],[1360,3]]){
  const now=epoch+offset;
  for(const viewer of [local,other])viewer.sample(garden,now,false);
  const frame=local.cat(now,false);
  assert.equal(frame.art,sleeping.art+'-peek');assert.equal(frame.frame,index);
  assert.equal(frame.x,sleeping.x);assert.equal(frame.y,sleeping.y);
  assert.equal(other.cat(now,false).art,sleeping.art);
 }
 local.peekAtShontu(epoch+1400,false);
 assert.equal(local.cat(epoch+1560,false).art,sleeping.art);
 local.sample({...garden,angryMode:true},epoch+1600,false);
 assert.equal(local.shontuIsSleeping(epoch+1600,false),false);
});

test('the kitten crouches, pounces behind a moving petal, and looks both ways',()=>{
 const kitten=new Kitten(),map=new WalkingMap([]),cat=new Shontu();
 kitten.begin('play',epoch,'labib',.1);
 const stages=new Set(),glances=new Set();
 for(let offset=0;offset<3200;offset+=characterStepMs){
  const now=epoch+offset;
  kitten.step(now,.08,map,pair(),cat,true);
  stages.add(kitten.art);
  const frame=kitten.frame(now);
  if(kitten.art==='flick')glances.add(frame.flip);
  assert.ok(map.canWalk(kitten.point));
  if(kitten.art==='pounce')assert.ok(Math.abs(frame.petal.x-frame.x)>10);
 }
 assert.deepEqual([...stages],['crouch','pounce','sit','flick']);
 assert.equal(glances.size,2);
 assert.equal(kitten.frame(epoch+3000).petal,undefined);
 kitten.begin('play',epoch+5000,'labib',.1);
 kitten.step(epoch+5000,.08,map,pair(),cat,false);
 assert.equal(kitten.frame(epoch+5000).petal,undefined);
});

test('dedication movement follows actual playback and the head tilt happens once',()=>{
 const moves=new DedicationMoves();
 const read=(time,playing)=>{const seated=pair(18,'sit');moves.step(time,playing,seated);return seated.map(person=>person.touch);};
 assert.deepEqual(read(0,false),[undefined,undefined]);
 assert.deepEqual(read(100,true),[undefined,undefined]);
 const heard=Array.from({length:40},(_,i)=>read(180+i*80,true));
 assert.ok(heard.some(([shoe])=>shoe?.pose==='shoe-tap'&&shoe.frame===2));
 assert.ok(heard.some(([,tilt])=>tilt?.pose==='speaker-tilt'&&tilt.frame===2));
 assert.equal(heard.slice(0,12).some(([,tilt])=>tilt),false);
 assert.deepEqual(read(3450,false),[undefined,undefined]);
 assert.equal(read(3500,true)[1],undefined);
 assert.equal(read(5000,true)[1],undefined);
});

test('either seated partner makes space as the other reaches their seat',()=>{
 for(const person of ['labib','mehezad']){
  const first={person,x:0,y:0,seated:true,approaching:false,seat:{x:0,y:0}};
  const second={person:person==='labib'?'mehezad':'labib',x:30,y:0,seated:false,approaching:true,seat:{x:8,y:0}};
  const sign=person==='labib'?1:-1;
  assert.equal(benchScoot(first,second),5*sign);
  second.x=18;
  assert.ok(benchScoot(first,second)*sign>0&&benchScoot(first,second)*sign<5);
  second.x=8;second.seated=true;
  assert.equal(benchScoot(first,second),0);
 }
});

test('only one partner waves on a crossing after time apart, with a cooldown',()=>{
 const waves=new PassingWave(()=>0);
 const read=(time,gap,free=true)=>{const snapshot=pair(gap);waves.step(time,snapshot,free);return snapshot.filter(a=>a.touch);};
 assert.equal(read(100,30).length,0);
 read(200,110);read(6400,100);
 assert.equal(read(6500,32).length,1);
 assert.equal(read(6730,26)[0].touch.frame,1);
 assert.equal(read(6800,20,false).length,0);
 read(7000,100);read(13400,95);
 assert.equal(read(13600,25).length,0);
});

test('umbrella embroidery forms a heart inside the corner of the canopy',()=>{
 const stitches=rainUmbrella.filter(pixel=>pixel[4]===0xe99eb8||pixel[4]===0xf4b6cb);
 assert.deepEqual(stitches.map(([x,y,w,h])=>[x,y,w,h]),[[15,-36,1,1],[17,-36,1,1],[15,-35,3,1],[16,-34,1,1]]);
 assert.ok(stitches.every(([x,y])=>rainUmbrella.some(([left,top,w,h,color])=>color===0x564863&&x>=left&&x<left+w&&y>=top&&y<top+h)));
});
