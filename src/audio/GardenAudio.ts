import {playlists,type MusicMode} from './playlists.ts';
export type AudioPreferences={volume:number;muted:boolean;sfx:boolean};
export type AudioStatus='idle'|'loading'|'playing'|'paused'|'muted'|'blocked'|'error';
type Options=AudioPreferences & {night:boolean;mode?:MusicMode;visible:boolean;paused:boolean};
type Track=string;
type Voice={source:AudioBufferSourceNode;gain:GainNode;started:number;offset:number;timer?:ReturnType<typeof setTimeout>};
export const defaultPreferences:AudioPreferences={volume:.25,muted:false,sfx:false};
/** Seconds. The boombox song fades in over 0.8 s, so the two overlap as a crossfade. */
export const pauseFade=1.2,resumeFade=.8;
export function parsePreferences(raw:string|null):AudioPreferences{
 try{const value=JSON.parse(raw||'null');return {volume:typeof value?.volume==='number'&&Number.isFinite(value.volume)?Math.max(0,Math.min(1,value.volume)):.25,muted:typeof value?.muted==='boolean'?value.muted:false,sfx:typeof value?.sfx==='boolean'?value.sfx:false};}catch{return {...defaultPreferences};}
}
/** One audio graph owned by the app, independent of panels and garden renders. */
export class GardenAudio{
 private context:AudioContext|null=null;
 private master:GainNode|null=null;
 private buffers:Partial<Record<Track,AudioBuffer>>={};
 private voices=new Map<Track,Voice>();
 private offsets:Record<Track,number>={};
 private indexes={day:0,night:0,angry:0,rainbow:0};
 private effects=new Set<OscillatorNode>();
 private loading=new Map<Track,Promise<void>>();
 private abort=new AbortController();
 private active=false;
 private disposed=false;
 private request=0;
 private phase:Track|null=null;
 private status:AudioStatus='idle';
 private pauseTimer:ReturnType<typeof setTimeout>|undefined;
 private options:Options;
 private notify:(status:AudioStatus)=>void;
 private createContext:()=>AudioContext;
 constructor(options:Options,notify:(status:AudioStatus)=>void,createContext=()=>new AudioContext()){
  this.options=options;this.notify=notify;this.createContext=createContext;
 }
 setOptions(options:Options){this.options=options;void this.synchronize();}
 start(){if(this.disposed)return;this.active=true;void this.synchronize();}
 unlock(){
  if(this.disposed||!this.options.visible)return;
  if(this.options.paused||this.options.muted||this.options.volume===0){
   if(this.options.sfx&&this.context&&this.context.state!=='running')void this.context.resume().catch(()=>{});
   return;
  }
  if(!this.active||this.status==='blocked'||this.context?.state!=='running')this.retry();
 }
 retry(){if(!this.disposed){this.active=true;void this.synchronize();}}
 private publish(status:AudioStatus){if(!this.disposed&&this.status!==status){this.status=status;this.notify(status);}}
 private graph(){
  if(!this.context){
   const ctx=this.context=this.createContext();this.master=ctx.createGain();this.master.gain.value=this.options.volume;this.master.connect(ctx.destination);
   ctx.onstatechange=()=>{
    if(this.disposed||!this.options.visible||this.options.paused||this.options.muted||this.options.volume===0)return;
    if((ctx.state!=='running'&&this.status==='playing')||(ctx.state==='running'&&this.status==='blocked'))void this.synchronize();
   };
  }
  return this.context;
 }
 // Anchor every ramp at the current level. Without the explicit anchor a linear ramp starts from the
 // previous automation event, which can be seconds old, so the level would jump before it fades.
 private ramp(param:AudioParam,value:number,seconds:number){const now=this.context!.currentTime,current=param.value;if(typeof param.cancelAndHoldAtTime==='function')param.cancelAndHoldAtTime(now);else param.cancelScheduledValues(now);param.setValueAtTime(current,now);param.linearRampToValueAtTime(value,now+seconds);}
 private async load(track:Track){
  if(this.buffers[track])return;
  let pending=this.loading.get(track);
  if(!pending){
   pending=(async()=>{
    const response=await fetch('/audio/soundtrack/'+track+'.mp3',{signal:this.abort.signal});
    if(!response.ok)throw new Error('Music file unavailable');
    const bytes=await response.arrayBuffer();if(this.disposed)return;
    const buffer=await this.context!.decodeAudioData(bytes);
    if(!this.disposed)this.buffers[track]=buffer;
   })().finally(()=>this.loading.delete(track));
   this.loading.set(track,pending);
  }
  await pending;
 }
 private mode(){return this.options.mode??(this.options.night?'night':'day');}
 private async synchronize(){
  const request=++this.request;if(!this.active||this.disposed)return;
  const current=()=>!this.disposed&&request===this.request;
  const wasFading=this.pauseTimer!==undefined;
  // Another song (the boombox) takes over: ease the soundtrack out instead of cutting it.
  if(this.options.visible&&this.options.paused&&!this.options.muted&&this.options.volume>0&&this.voices.size&&this.context?.state==='running'){
   if(!this.options.sfx)this.stopEffects();
   if(!wasFading){
    this.ramp(this.master!.gain,0,pauseFade);
    this.pauseTimer=setTimeout(()=>{
     this.pauseTimer=undefined;
     if(this.disposed||!this.options.paused)return;
     this.stopMusic();if(!this.options.sfx)void this.context?.suspend().catch(()=>{});
    },pauseFade*1000+50);
   }
   this.publish('paused');return;
  }
  clearTimeout(this.pauseTimer);this.pauseTimer=undefined;
  if(!this.options.visible){this.stopMusic();this.stopEffects();void this.context?.suspend().catch(()=>{});this.publish('paused');return;}
  try{
   const ctx=this.graph();this.ramp(this.master!.gain,this.options.volume,wasFading?resumeFade:.15);
   if(!this.options.sfx)this.stopEffects();
   if(this.options.muted||this.options.volume===0||this.options.paused){
    this.stopMusic();if(!this.options.sfx)void ctx.suspend().catch(()=>{});
    this.publish(this.options.paused?'paused':'muted');return;
   }
   // resume() happens inside the initiating gesture, before fetching or decoding any files.
   if(ctx.state!=='running'){
    // Safari can leave resume pending until the first tap instead of rejecting it.
    this.publish('blocked');await ctx.resume();
   }
   if(!current())return;
   if(ctx.state!=='running'){this.publish('blocked');return;}
   const mode=this.mode(),track=playlists[mode][this.indexes[mode]];
   if(!this.buffers[track])this.publish('loading');
   await this.load(track);
   if(!current()){
    if(!this.voices.has(track)&&track!==playlists[this.mode()][this.indexes[this.mode()]])delete this.buffers[track];
    return;
   }
   if(ctx.state!=='running'){this.publish('blocked');return;}
   this.transition(track);this.publish('playing');
  }catch(error){if(current())this.publish(error instanceof DOMException&&error.name==='NotAllowedError'?'blocked':'error');}
 }
 private transition(track:Track){
  const ctx=this.context!,buffer=this.buffers[track]!;
  if(this.phase===track&&this.voices.has(track))return;
  const fading=this.voices.size>0;
  let voice=this.voices.get(track);
  if(voice){clearTimeout(voice.timer);voice.timer=undefined;}
  else{
   const source=ctx.createBufferSource(),gain=ctx.createGain();source.buffer=buffer;source.loop=playlists[this.mode()].length===1;source.loopStart=0;source.loopEnd=buffer.duration;
   gain.gain.value=0;source.connect(gain);gain.connect(this.master!);const offset=(this.offsets[track]??0)%buffer.duration;
   voice={source,gain,offset,started:ctx.currentTime};this.voices.set(track,voice);const mode=this.mode();
   source.onended=()=>{
    if(this.voices.get(track)?.source!==source)return;
    clearTimeout(this.voices.get(track)?.timer);
    source.disconnect();gain.disconnect();this.voices.delete(track);delete this.buffers[track];delete this.offsets[track];
    this.indexes[mode]=(this.indexes[mode]+1)%playlists[mode].length;
    if(this.phase===track){this.phase=null;void this.synchronize();}
   };
   source.start(0,offset);
  }
  this.ramp(voice.gain.gain,1,fading?4:.8);
  for(const [other,old]of this.voices)if(other!==track){clearTimeout(old.timer);this.ramp(old.gain.gain,0,4);old.timer=setTimeout(()=>this.stopVoice(other),4050);}
  this.phase=track;
 }
 private stopVoice(track:Track){const voice=this.voices.get(track);if(!voice)return;clearTimeout(voice.timer);this.offsets[track]=(voice.offset+this.context!.currentTime-voice.started)%this.buffers[track]!.duration;voice.source.onended=null;voice.source.stop();voice.source.disconnect();voice.gain.disconnect();this.voices.delete(track);delete this.buffers[track];}
 private stopMusic(){for(const track of this.voices.keys())this.stopVoice(track);this.phase=null;}
 private stopEffects(){for(const node of this.effects){node.stop();node.disconnect();}this.effects.clear();}
 chime(){
  if(this.disposed||!this.options.sfx||!this.options.visible||!this.active)return;
  try{const ctx=this.graph();const play=()=>{
   if(this.disposed||!this.options.sfx||!this.options.visible||ctx.state!=='running')return;
   const gain=ctx.createGain();gain.connect(ctx.destination);gain.gain.setValueAtTime(.06,ctx.currentTime);gain.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.7);let remaining=3;
   [523.25,659.25,783.99].forEach((hz,i)=>{const osc=ctx.createOscillator();osc.frequency.value=hz;osc.connect(gain);this.effects.add(osc);osc.onended=()=>{this.effects.delete(osc);osc.disconnect();if(--remaining===0)gain.disconnect();};osc.start(ctx.currentTime+i*.09);osc.stop(ctx.currentTime+.8);});
  };if(ctx.state==='running')play();else void ctx.resume().then(play).catch(()=>{});}catch{/* Audio never blocks an action. */}
 }
 dispose(){this.disposed=true;this.request++;clearTimeout(this.pauseTimer);this.pauseTimer=undefined;this.abort.abort();this.stopMusic();this.stopEffects();this.master?.disconnect();if(this.context){this.context.onstatechange=null;void this.context.close().catch(()=>{});}this.buffers={};}
}
