/**
 * Turns a song into an old-radio version before it is uploaded, so every device plays the same
 * thing and nothing depends on the listener's browser applying effects live.
 *
 * Plain TypeScript rather than Web Audio nodes: it runs the same in every browser, inside a
 * worker, and in the Node tests. The song is processed as one mono track at a low sample rate,
 * which is all a radio voice needs.
 */

/** Rate of the radio version. Radio stops near 3.5 kHz, so 24 kHz leaves plenty of room. */
export const radioRate=24000;
/** MP3 bitrate of the radio version (kbit/s, mono): about 3 MB for a 5-minute song. */
export const radioBitrate=80;
/** Loudness of the radio version, in LUFS (BS.1770 style, gated). */
export const radioLoudness=-16;
/** The radio version's peaks stay under this (about -1 dBFS). */
export const radioCeiling=.89;

export type Progress=(fraction:number)=>void;
type Coefficients={b0:number;b1:number;b2:number;a1:number;a2:number};

/** Small fast seeded random numbers in [0,1), so the crackle can be repeated in tests. */
export function random(seed:number){
 let a=seed>>>0;
 return ()=>{
  a=(a+0x6D2B79F5)>>>0;
  let t=Math.imul(a^(a>>>15),1|a);
  t=(t+Math.imul(t^(t>>>7),61|t))^t;
  return ((t^(t>>>14))>>>0)/4294967296;
 };
}

/** Audio EQ Cookbook (R. Bristow-Johnson) biquad coefficients. */
export function biquad(kind:'lowpass'|'highpass'|'peaking'|'highshelf',frequency:number,q:number,gainDb:number,rate:number):Coefficients{
 const w=2*Math.PI*frequency/rate,cos=Math.cos(w),alpha=Math.sin(w)/(2*q),A=10**(gainDb/40);
 let b0:number,b1:number,b2:number,a0:number,a1:number,a2:number;
 if(kind==='lowpass'){b0=(1-cos)/2;b1=1-cos;b2=b0;a0=1+alpha;a1=-2*cos;a2=1-alpha;}
 else if(kind==='highpass'){b0=(1+cos)/2;b1=-(1+cos);b2=b0;a0=1+alpha;a1=-2*cos;a2=1-alpha;}
 else if(kind==='peaking'){b0=1+alpha*A;b1=-2*cos;b2=1-alpha*A;a0=1+alpha/A;a1=-2*cos;a2=1-alpha/A;}
 else{
  const s=2*Math.sqrt(A)*alpha;
  b0=A*((A+1)+(A-1)*cos+s);b1=-2*A*((A-1)+(A+1)*cos);b2=A*((A+1)+(A-1)*cos-s);
  a0=(A+1)-(A-1)*cos+s;a1=2*((A-1)-(A+1)*cos);a2=(A+1)-(A-1)*cos-s;
 }
 return {b0:b0/a0,b1:b1/a0,b2:b2/a0,a1:a1/a0,a2:a2/a0};
}

/** Runs a biquad over the samples in place. */
export function filter(samples:Float32Array,{b0,b1,b2,a1,a2}:Coefficients){
 let x1=0,x2=0,y1=0,y2=0;
 for(let i=0;i<samples.length;i++){
  const x=samples[i],y=b0*x+b1*x1+b2*x2-a1*y1-a2*y2;
  x2=x1;x1=x;y2=y1;y1=y;samples[i]=y;
 }
}

/** Fourth-order Butterworth: two biquads with these Q values. */
const butterworth=[.5412,1.3066];

export function downmix(channels:readonly Float32Array[]){
 const length=Math.max(0,...channels.map(c=>c.length)),mono=new Float32Array(length);
 if(!channels.length)return mono;
 const share=1/channels.length;
 for(const channel of channels)for(let i=0;i<channel.length;i++)mono[i]+=channel[i]*share;
 return mono;
}

/**
 * Integrated loudness in LUFS following BS.1770: K-weighting, 400 ms blocks with 75% overlap,
 * an absolute gate at -70 and a relative gate 10 LU below. -Infinity for silence.
 */
export function loudness(samples:Float32Array,rate:number){
 const shelf=biquad('highshelf',1681,.7071,4,rate),low=biquad('highpass',38,.5,0,rate);
 const step=Math.round(rate/10),powers:number[]=[];
 let sum=0,count=0;
 const state=[0,0,0,0,0,0,0,0];
 for(let i=0;i<samples.length;i++){
  let x=samples[i];
  let y=shelf.b0*x+shelf.b1*state[0]+shelf.b2*state[1]-shelf.a1*state[2]-shelf.a2*state[3];
  state[1]=state[0];state[0]=x;state[3]=state[2];state[2]=y;x=y;
  y=low.b0*x+low.b1*state[4]+low.b2*state[5]-low.a1*state[6]-low.a2*state[7];
  state[5]=state[4];state[4]=x;state[7]=state[6];state[6]=y;
  sum+=y*y;
  if(++count===step){powers.push(sum/step);sum=0;count=0;}
 }
 const blocks:number[]=[];
 for(let i=0;i+4<=powers.length;i++)blocks.push((powers[i]+powers[i+1]+powers[i+2]+powers[i+3])/4);
 if(!blocks.length&&powers.length)blocks.push(powers.reduce((a,b)=>a+b,0)/powers.length);
 const lufs=(power:number)=>-.691+10*Math.log10(power);
 const loud=blocks.filter(p=>p>0&&lufs(p)>-70);
 if(!loud.length)return -Infinity;
 const gate=lufs(loud.reduce((a,b)=>a+b,0)/loud.length)-10;
 const kept=loud.filter(p=>lufs(p)>gate);
 return lufs(kept.reduce((a,b)=>a+b,0)/kept.length);
}

/** Changes the level so the loudness is `target` LUFS. Silence stays silent. */
function setLoudness(samples:Float32Array,rate:number,target:number){
 const now=loudness(samples,rate);
 if(!Number.isFinite(now))return;
 const gain=10**((target-now)/20);
 for(let i=0;i<samples.length;i++)samples[i]*=gain;
}

/** Gentle warmth: soft saturation that leaves quiet parts alone and rounds off the peaks. */
function warm(samples:Float32Array,drive=1.5){
 for(let i=0;i<samples.length;i++)samples[i]=Math.tanh(drive*samples[i])/drive;
}

/** A slow, soft compressor, the way broadcast radio evens out a song. */
function compress(samples:Float32Array,rate:number,{threshold=-26,ratio=3,knee=6,attack=.008,release=.25}={}){
 const up=1-Math.exp(-1/(attack*rate)),down=1-Math.exp(-1/(release*rate));
 let envelope=0;
 for(let i=0;i<samples.length;i++){
  const level=Math.abs(samples[i]);
  envelope+=(level-envelope)*(level>envelope?up:down);
  const db=20*Math.log10(envelope+1e-9),over=db-threshold;
  let reduction=0;
  if(over>=knee/2)reduction=over*(1-1/ratio);
  else if(over>-knee/2)reduction=(1-1/ratio)*(over+knee/2)**2/(2*knee);
  if(reduction>0)samples[i]*=10**(-reduction/20);
 }
}

/**
 * The faint radio bed: a little hiss and an occasional soft crackle, at a fixed level that sits
 * far under a song at radioLoudness (hiss about -54 dBFS, most crackles about -44 dBFS).
 */
export function crackle(length:number,rate:number,seed:number){
 const next=random(seed),bed=new Float32Array(length);
 const hiss=10**(-54/20)*Math.sqrt(3);
 for(let i=0;i<length;i++)bed[i]=(next()*2-1)*hiss;
 filter(bed,biquad('highpass',400,.7071,0,rate));
 filter(bed,biquad('lowpass',4000,.7071,0,rate));
 const perSecond=4,chance=perSecond/rate;
 for(let i=0;i<length;i++){
  if(next()>=chance)continue;
  // Mostly tiny ticks, now and then a louder pop (up to about -26 dBFS).
  const size=10**((-44+18*next()**4)/20),decay=rate*(.0003+.0012*next());
  const sign=next()<.5?-1:1,span=Math.min(length-i,Math.ceil(decay*5));
  for(let n=0;n<span;n++)bed[i+n]+=sign*size*Math.exp(-n/decay)*(.6+.4*next());
 }
 // Softens the clicks so they read as dust, not digital ticks.
 const soft=1-Math.exp(-2*Math.PI*5000/rate);
 let y=0;
 for(let i=0;i<length;i++){y+=(bed[i]-y)*soft;bed[i]=y;}
 return bed;
}

/** Look-ahead peak limiter: keeps every sample under `ceiling` with smooth gain changes. */
export function limit(samples:Float32Array,rate:number,ceiling=radioCeiling,{lookahead=.003,release=.08}={}){
 const n=samples.length,reach=Math.max(1,Math.round(lookahead*rate)),half=Math.max(1,reach>>1);
 const need=(i:number)=>{const peak=Math.abs(samples[i]);return peak>ceiling?ceiling/peak:1;};
 // Smallest gain needed anywhere within `reach` samples either side.
 const lowest=new Float32Array(n),queue=new Int32Array(n);
 let head=0,tail=0;
 for(let j=0;j<n+reach;j++){
  if(j<n){
   const g=need(j);
   while(tail>head&&need(queue[tail-1])>=g)tail--;
   queue[tail++]=j;
  }
  const i=j-reach;
  if(i<0)continue;
  while(queue[head]<i-reach)head++;
  lowest[i]=need(queue[head]);
 }
 // Average those over a short window (still never above what any sample needs), then let the
 // gain come back up slowly.
 const back=1-Math.exp(-1/(release*rate));
 let sum=0;
 for(let j=0;j<Math.min(n,half+1);j++)sum+=lowest[j];
 let gain=1;
 for(let i=0;i<n;i++){
  const from=Math.max(0,i-half),to=Math.min(n-1,i+half);
  const smooth=sum/(to-from+1);
  gain=Math.min(smooth,gain+(1-gain)*back);
  samples[i]=Math.max(-ceiling,Math.min(ceiling,samples[i]*gain));
  if(i+half+1<n)sum+=lowest[i+half+1];
  if(i-half>=0)sum-=lowest[i-half];
 }
}

/**
 * The whole radio sound. `channels` are the song at radioRate (or `rate`); the result is one
 * mono track at the same rate, ready to encode.
 */
export function makeRadio(channels:readonly Float32Array[],rate=radioRate,{seed=1,onProgress}:{seed?:number;onProgress?:Progress}={}){
 const steps=8;let done=0;
 const tick=()=>onProgress?.(++done/steps);
 const song=channels.length===1?channels[0].slice():downmix(channels);tick();
 for(const q of butterworth)filter(song,biquad('highpass',300,q,0,rate));tick();
 // Drive the warmth by the same amount whatever the song's own level.
 setLoudness(song,rate,-20);warm(song);tick();
 for(const q of butterworth)filter(song,biquad('lowpass',3500,q,0,rate));
 filter(song,biquad('peaking',1500,1,3,rate));tick();
 compress(song,rate);tick();
 setLoudness(song,rate,radioLoudness);tick();
 const bed=crackle(song.length,rate,seed);
 for(let i=0;i<song.length;i++)song[i]+=bed[i];tick();
 limit(song,rate);tick();
 return song;
}
