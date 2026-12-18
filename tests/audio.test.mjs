import test from 'node:test';
import assert from 'node:assert/strict';
import {GardenAudio,parsePreferences,pauseFade,resumeFade} from '../src/audio/GardenAudio.ts';
import {dedicationVolume,level} from '../src/audio/boomboxFade.ts';

test('dedications ease in and out to full volume, including short clips and late metadata',()=>{
 for(const [time,length,want] of [[0,10,0],[.4,10,.5],[5,10,1],[9.4,10,.5],[10,10,0],
  [0,1,0],[.5,1,1],[.75,1,.5],[1,1,0],[.4,NaN,.5],[4,Infinity,1]]){
  assert.equal(level,1);
  assert.ok(Math.abs(dedicationVolume(time,length)-want*level)<1e-8);
 }
});

const options={volume:.25,muted:false,sfx:false,night:false,visible:true,paused:false};
const settle=()=>new Promise(resolve=>setImmediate(resolve));
class Context{
 state='suspended';currentTime=0;destination={};sources=[];gains=[];
 resume(){this.state='running';return Promise.resolve();}
 suspend(){this.state='suspended';return Promise.resolve();}
 close(){this.state='closed';return Promise.resolve();}
 decodeAudioData(){return Promise.resolve({duration:48});}
 createGain(){const node={gain:{value:0,ramps:[],anchors:[],cancelAndHoldAtTime(){},setValueAtTime(value,time){this.anchors.push({value,time});},linearRampToValueAtTime(value,time){this.ramps.push({value,time});}},connect(){},disconnect(){}};this.gains.push(node);return node;}
 createBufferSource(){const node={stopped:false,connect(){},disconnect(){},start(time,offset){this.offset=offset;},stop(){this.stopped=true;}};this.sources.push(node);return node;}
}
const response=()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(8)});

test('audio preferences survive malformed storage and clamp volume',()=>{
 assert.deepEqual(parsePreferences('broken'),{volume:.25,muted:false,sfx:false});
 assert.deepEqual(parsePreferences('{"volume":4,"muted":true,"sfx":true}'),{volume:1,muted:true,sfx:true});
 assert.equal(parsePreferences('{"volume":-1}').volume,0);
});

test('one graph shares loading, crossfades for four seconds and reuses reversing tracks',async t=>{
 let fetches=0,graphs=0;const ctx=new Context();
 t.mock.method(globalThis,'fetch',async()=>{fetches++;return response();});
 const audio=new GardenAudio(options,()=>{},()=>{graphs++;return ctx;});t.after(()=>audio.dispose());
 audio.unlock();audio.unlock();await settle();
 assert.equal(graphs,1);assert.equal(fetches,1);assert.equal(ctx.sources.length,1);
 assert.equal(ctx.sources[0].loop,false);assert.equal(ctx.gains[0].gain.value,.25);
 audio.setOptions({...options,night:true});await settle();
 assert.equal(ctx.sources.length,2);
 assert.deepEqual(ctx.gains[1].gain.ramps.at(-1),{value:0,time:4});
 assert.deepEqual(ctx.gains[2].gain.ramps.at(-1),{value:1,time:4});
 audio.setOptions(options);await settle();
 assert.equal(ctx.sources.length,2);assert.deepEqual(ctx.gains[1].gain.ramps.at(-1),{value:1,time:4});
 audio.dispose();assert.equal(ctx.state,'closed');assert.ok(ctx.sources.every(s=>s.stopped));
});

test('hidden, muted and embedded-song states stop playback and resume saved position',async t=>{
 const ctx=new Context();const statuses=[];t.mock.method(globalThis,'fetch',async()=>response());
 const audio=new GardenAudio(options,status=>statuses.push(status),()=>ctx);t.after(()=>audio.dispose());
 audio.unlock();await settle();ctx.currentTime=12;
 audio.setOptions({...options,visible:false});await settle();
 assert.equal(ctx.state,'suspended');assert.equal(statuses.at(-1),'paused');assert.ok(ctx.sources[0].stopped);
 audio.setOptions(options);await settle();assert.equal(ctx.sources.at(-1).offset,12);
 audio.setOptions({...options,muted:true});await settle();assert.equal(statuses.at(-1),'muted');assert.ok(ctx.sources.every(s=>s.stopped));
 audio.setOptions({...options,paused:true});await settle();assert.equal(statuses.at(-1),'paused');
});

test('a boombox song fades the soundtrack out, and the soundtrack resumes where it paused',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const ctx=new Context();const statuses=[];t.mock.method(globalThis,'fetch',async()=>response());
 const audio=new GardenAudio(options,status=>statuses.push(status),()=>ctx);t.after(()=>audio.dispose());
 audio.unlock();await settle();const master=ctx.gains[0].gain;ctx.currentTime=10;
 audio.setOptions({...options,paused:true});await settle();
 assert.deepEqual(master.ramps.at(-1),{value:0,time:10+pauseFade});
 // The fade starts from the current level, not from the last automation event.
 assert.deepEqual(master.anchors.at(-1),{value:master.value,time:10});
 assert.equal(statuses.at(-1),'paused');assert.equal(ctx.state,'running');assert.equal(ctx.sources[0].stopped,false);
 // Other updates during the fade neither restart nor cut it.
 const ramps=master.ramps.length;audio.setOptions({...options,paused:true,night:true});await settle();
 assert.equal(master.ramps.length,ramps);assert.equal(ctx.sources[0].stopped,false);
 // The song failing to start mid-fade brings the same track back up without a restart.
 audio.setOptions(options);await settle();
 assert.deepEqual(master.ramps.at(-1),{value:.25,time:10+resumeFade});
 t.mock.timers.tick(5000);assert.equal(ctx.sources.length,1);assert.equal(ctx.sources[0].stopped,false);
 // A song that keeps playing stops the soundtrack once the fade completes.
 ctx.currentTime=20;audio.setOptions({...options,paused:true});await settle();
 t.mock.timers.tick(pauseFade*1000-1);assert.equal(ctx.sources[0].stopped,false);
 t.mock.timers.tick(51);assert.equal(ctx.sources[0].stopped,true);assert.equal(ctx.state,'suspended');
 audio.setOptions(options);await settle();
 assert.equal(ctx.sources.length,2);assert.equal(ctx.sources[1].offset,20);assert.equal(statuses.at(-1),'playing');
 // Muting or hiding during a fade still stops at once.
 audio.setOptions({...options,paused:true});await settle();audio.setOptions({...options,paused:true,visible:false});await settle();
 assert.equal(ctx.sources[1].stopped,true);
});

test('disposing during a pending download cannot start late audio',async t=>{
 const ctx=new Context();const pending=[];const signals=[];
 t.mock.method(globalThis,'fetch',(url,init)=>{signals.push(init.signal);return new Promise(resolve=>pending.push(resolve));});
 const audio=new GardenAudio(options,()=>{},()=>ctx);audio.unlock();await settle();
 assert.equal(pending.length,1);audio.dispose();pending.forEach(resolve=>resolve(response()));await settle();
 assert.equal(ctx.sources.length,0);assert.equal(ctx.state,'closed');assert.ok(signals.every(signal=>signal.aborted));
});

test('autoplay starts when allowed, respects saved mute, and recovers on a gesture',async t=>{
 t.mock.method(globalThis,'fetch',async()=>response());
 const allowed=new Context();const music=new GardenAudio(options,()=>{},()=>allowed);t.after(()=>music.dispose());
 music.start();await settle();assert.equal(allowed.sources.length,1);
 music.unlock();await settle();assert.equal(allowed.sources.length,1);
 const muted=new Context();const quiet=new GardenAudio({...options,muted:true},()=>{},()=>muted);t.after(()=>quiet.dispose());
 quiet.start();await settle();assert.equal(muted.sources.length,0);
 const blocked=new Context();const statuses=[];let gesture=false;
 blocked.resume=()=>{if(!gesture)return Promise.reject(new DOMException('Gesture required','NotAllowedError'));blocked.state='running';return Promise.resolve();};
 const waiting=new GardenAudio(options,status=>statuses.push(status),()=>blocked);t.after(()=>waiting.dispose());
 waiting.start();await settle();assert.equal(statuses.at(-1),'blocked');assert.equal(blocked.sources.length,0);
 gesture=true;waiting.unlock();await settle();assert.equal(statuses.at(-1),'playing');assert.equal(blocked.sources.length,1);
});

test('a pending autoplay request yields to the first tap, and foreground interruption recovers',async t=>{
 t.mock.method(globalThis,'fetch',async()=>response());
 const ctx=new Context(),statuses=[];
 const audio=new GardenAudio(options,s=>statuses.push(s),()=>ctx);t.after(()=>audio.dispose());
 let finishAutoplay;
 ctx.resume=()=>new Promise(resolve=>{finishAutoplay=resolve;});
 audio.start();assert.equal(statuses.at(-1),'blocked');
 ctx.resume=Context.prototype.resume;
 audio.unlock();await settle();assert.equal(statuses.at(-1),'playing');
 finishAutoplay();await settle();assert.equal(ctx.sources.length,1);
 ctx.state='interrupted';ctx.onstatechange();await settle();
 assert.equal(ctx.state,'running');assert.equal(statuses.at(-1),'playing');assert.equal(ctx.sources.length,1);
 audio.setOptions({...options,visible:false});ctx.onstatechange();audio.unlock();
 assert.equal(ctx.state,'suspended');assert.equal(statuses.at(-1),'paused');
 audio.setOptions(options);await settle();assert.equal(statuses.at(-1),'playing');
});

test('selected collections advance in order, wrap around, and loop the Angry recording',async t=>{
 const paths=[],ctx=new Context();
 t.mock.method(globalThis,'fetch',async url=>{paths.push(url);return response();});
 const audio=new GardenAudio(options,()=>{},()=>ctx);t.after(()=>audio.dispose());
 audio.start();await settle();
 for(const [mode,count,first] of [['day',6,'sun-on-the-sill'],['night',6,'window-at-one'],['rainbow',4,'ribbon-path']]){
  audio.setOptions({...options,mode});await settle();
  assert.ok(paths.at(-1).endsWith(first+'.mp3'));
  const titles=new Set();
  for(let i=0;i<count;i++){
   titles.add(paths.at(-1));ctx.sources.at(-1).onended();await settle();
  }
  assert.equal(titles.size,count);assert.ok(paths.at(-1).endsWith(first+'.mp3'));
 }
 audio.setOptions({...options,mode:'angry'});await settle();
 assert.ok(paths.at(-1).endsWith('long-grey-thread.mp3'));assert.equal(ctx.sources.at(-1).loop,true);
});
