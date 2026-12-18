import {downmix,radioRate} from './radioEffect.ts';
import type {RadioReply,RadioRequest} from './radio.worker.ts';

type Offline=typeof OfflineAudioContext;

/** Decodes a song at the radio's sample rate, using the browser's own MP3 decoder. */
async function decode(file:Blob){
 const Context:Offline|undefined=window.OfflineAudioContext??(window as unknown as {webkitOfflineAudioContext?:Offline}).webkitOfflineAudioContext;
 if(!Context)throw Error('This browser can’t tune songs. Try another browser.');
 const data=await file.arrayBuffer();
 const context=new Context(1,1,radioRate);
 // Older Safari only has the callback form.
 return new Promise<AudioBuffer>((resolve,reject)=>{
  const result=context.decodeAudioData(data,resolve,reject);
  if(result&&typeof result.then==='function')result.then(resolve,reject);
 });
}

/**
 * Makes the radio version of a song: decode here, then process and encode in a worker so the page
 * stays responsive. `onProgress` gets 0..1. Resolves with the MP3 to upload.
 */
export async function tuneSong(file:Blob,onProgress:(fraction:number)=>void,signal?:AbortSignal):Promise<Blob>{
 const stop=()=>new DOMException('Stopped','AbortError');
 onProgress(0);
 let decoded:AudioBuffer;
 try{decoded=await decode(file);}catch{throw Error('This song couldn’t be read. Try another MP3.');}
 if(signal?.aborted)throw stop();
 if(!decoded.length)throw Error('This song is empty. Try another MP3.');
 const channels=Array.from({length:Math.min(2,decoded.numberOfChannels)},(_,i)=>decoded.getChannelData(i));
 const samples=channels.length===1?channels[0].slice():downmix(channels);
 onProgress(.1);
 const worker=new Worker(new URL('./radio.worker.ts',import.meta.url),{type:'module'});
 try{
  return await new Promise<Blob>((resolve,reject)=>{
   signal?.addEventListener('abort',()=>reject(stop()),{once:true});
   worker.onerror=()=>reject(Error('Tuning stopped unexpectedly. Try again, or try a shorter song.'));
   worker.onmessage=({data}:MessageEvent<RadioReply>)=>{
    if(data.type==='progress')onProgress(.1+.9*data.value);
    else if(data.type==='done')resolve(new Blob([data.mp3 as Uint8Array<ArrayBuffer>],{type:'audio/mpeg'}));
    else reject(Error('Tuning failed: '+data.message));
   };
   const request:RadioRequest={samples,rate:radioRate,seed:Math.floor(Math.random()*2**32)};
   worker.postMessage(request,[samples.buffer]);
  });
 }finally{worker.terminate();}
}
