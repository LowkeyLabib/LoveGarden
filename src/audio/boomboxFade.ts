/**
 * Songs are tuned into a radio version at upload, loudness-normalised to radioLoudness (-16 LUFS).
 * The garden soundtrack is about -22 LUFS at a default volume of .25 (about -34 LUFS heard), so .35
 * (about -25.5 LUFS heard) puts a song roughly 8 dB above the garden music it replaces.
 */
export const level=.35;
const fadeIn=.8;
const fadeOut=1.2;

export function dedicationVolume(position:number,duration:number){
 const half=Number.isFinite(duration)&&duration>0?duration/2:Infinity;
 const attack=position/Math.min(fadeIn,half);
 const release=half===Infinity?1:(duration-position)/Math.min(fadeOut,half);
 return level*Math.max(0,Math.min(1,attack,release));
}

/** Bind the envelope to media time so seeks, buffering and retries don't restart it. */
export function attachBoomboxFade(player:HTMLAudioElement,onInterrupted?:()=>void){
 player.volume=0;
 // Devices with hardware-only media volume can still ramp a Web Audio gain.
 const needsGain=player.volume!==0;
 if(needsGain)player.crossOrigin='anonymous';
 let context:AudioContext|undefined,gain:GainNode|undefined;
 let timer:ReturnType<typeof setTimeout>|undefined;
 let disposed=false;
 function update(){
  clearTimeout(timer);
  if(disposed)return;
  const time=player.currentTime,length=player.duration;
  const volume=dedicationVolume(time,length);
  if(gain)gain.gain.value=volume;
  else player.volume=volume;
  if(player.paused||player.ended||player.seeking||player.readyState<3||player.playbackRate<=0)return;
  // Sleep through the level section. Media events reschedule after duration or rate changes.
  const toTail=(length-Math.min(fadeOut,length/2)-time)/player.playbackRate;
  if(volume<level||toTail<=0)timer=setTimeout(update,32);
  else if(Number.isFinite(toTail))timer=setTimeout(update,Math.max(32,toTail*1000));
 }
 const events=['playing','pause','ended','timeupdate','durationchange','ratechange','seeked','waiting'];
 for(const event of events)player.addEventListener(event,update);
 return {
  play(){
   if(needsGain){
    if(!context){
     context=new AudioContext();
     context.onstatechange=()=>{
      const state:string|undefined=context?.state;
      if(!disposed&&!player.paused&&(state==='suspended'||state==='interrupted'))onInterrupted?.();
     };
     gain=context.createGain();
     context.createMediaElementSource(player).connect(gain);gain.connect(context.destination);
    }
    update();
    if(context.state!=='running')return context.resume().then(()=>{if(!disposed)return player.play();});
   }
   update();return player.play();
  },
  dispose(){
   disposed=true;clearTimeout(timer);
   for(const event of events)player.removeEventListener(event,update);
   gain?.disconnect();
   if(context){context.onstatechange=null;void context.close().catch(()=>{});}
  }
 };
}
