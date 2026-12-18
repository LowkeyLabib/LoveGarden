import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {crackle,limit,loudness,makeRadio,radioBitrate,radioCeiling,radioLoudness,radioRate} from '../src/audio/radio/radioEffect.ts';
import {encodeMp3} from '../src/audio/radio/encodeMp3.ts';

const wasm=readFileSync(createRequire(import.meta.url).resolve('wasm-media-encoders/wasm/mp3'));
const rate=radioRate;
const tone=(seconds,parts)=>{
 const out=new Float32Array(Math.round(seconds*rate));
 for(let i=0;i<out.length;i++)for(const [hz,amp] of parts)out[i]+=amp*Math.sin(2*Math.PI*hz*i/rate);
 return out;
};
/** Power of one frequency (Goertzel), in dB. */
const power=(samples,hz)=>{
 const k=2*Math.cos(2*Math.PI*hz/rate);let s1=0,s2=0;
 for(const x of samples){const s=x+k*s1-s2;s2=s1;s1=s;}
 return 10*Math.log10((s1*s1+s2*s2-k*s1*s2)/samples.length**2+1e-30);
};
const peak=s=>s.reduce((m,x)=>Math.max(m,Math.abs(x)),0);
const rmsDb=s=>10*Math.log10(s.reduce((a,x)=>a+x*x,0)/s.length);

test('the radio keeps the voice band and drops the deep bass and the highs',()=>{
 const song=tone(10,[[100,.3],[1000,.3],[8000,.3]]);
 const radio=makeRadio([song],rate,{seed:7});
 const voice=power(radio,1000);
 assert.ok(voice-power(radio,100)>20,'bass is cut');
 assert.ok(voice-power(radio,8000)>30,'highs are cut');
});

test('every song comes out at the same loudness, under the peak ceiling',()=>{
 for(const level of [.02,.3,1]){
  const song=tone(20,[[440,level],[660,level/2],[1250,level/3]]);
  for(let i=0;i<song.length;i++)song[i]*=.6+.4*Math.sin(2*Math.PI*.5*i/rate);
  const radio=makeRadio([song,song],rate,{seed:3});
  assert.ok(Math.abs(loudness(radio,rate)-radioLoudness)<1.5,`loudness at input level ${level}: ${loudness(radio,rate)}`);
  assert.ok(peak(radio)<=radioCeiling+1e-6);
 }
});

test('the crackle is faint, always there, and repeatable from its seed',()=>{
 const silence=new Float32Array(rate*10);
 const radio=makeRadio([silence],rate,{seed:11});
 assert.ok(peak(radio)>0,'some crackle is heard');
 assert.ok(rmsDb(radio)<-45,`bed level ${rmsDb(radio)} dBFS`);
 assert.ok(peak(radio)<.1,`loudest crackle ${peak(radio)}`);
 assert.deepEqual(crackle(5000,rate,4),crackle(5000,rate,4));
 assert.notDeepEqual(crackle(5000,rate,4),crackle(5000,rate,5));
});

test('the limiter catches single-sample peaks without touching quiet audio',()=>{
 const s=tone(1,[[500,.2]]);s[rate/2]=3;
 const before=s.slice(0,rate/4);
 limit(s,rate);
 assert.ok(peak(s)<=radioCeiling+1e-6);
 assert.deepEqual(s.slice(0,rate/4),before);
});

test('a 5-minute song becomes a small mono MP3 quickly',async()=>{
 const seconds=300,left=new Float32Array(seconds*rate),right=new Float32Array(seconds*rate);
 let noise=1;
 for(let i=0;i<left.length;i++){
  noise=(noise*16807)%2147483647;
  const t=i/rate,beat=.5+.5*Math.sin(2*Math.PI*2*t);
  left[i]=.25*Math.sin(2*Math.PI*220*t)*beat+.1*Math.sin(2*Math.PI*1760*t)+.05*(noise/2147483647-.5);
  right[i]=.25*Math.sin(2*Math.PI*330*t)*beat+.08*Math.sin(2*Math.PI*60*t);
 }
 const started=performance.now();
 const radio=makeRadio([left,right],rate,{seed:1});
 const processed=performance.now();
 const mp3=await encodeMp3(radio,rate,wasm);
 const encoded=performance.now();
 console.log(`5 min: processing ${Math.round(processed-started)} ms, encoding ${Math.round(encoded-processed)} ms, ${(mp3.length/1048576).toFixed(2)} MB`);
 const expected=seconds*radioBitrate*1000/8;
 assert.ok(mp3.length<25*1024*1024);
 assert.ok(Math.abs(mp3.length-expected)/expected<.05,`size ${mp3.length} near ${expected}`);
 // An MPEG-2 Layer III mono frame at 24 kHz.
 const at=mp3.findIndex((b,i)=>b===0xff&&(mp3[i+1]&0xe0)===0xe0);
 assert.equal(at,0);
 assert.equal((mp3[1]>>3)&3,2,'MPEG-2');
 assert.equal((mp3[1]>>1)&3,1,'Layer III');
 assert.equal((mp3[2]>>2)&3,1,'24 kHz');
 assert.equal(mp3[3]>>6,3,'mono');
});
