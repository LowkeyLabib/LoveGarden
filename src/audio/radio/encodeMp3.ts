import {createEncoder} from 'wasm-media-encoders';
import {radioBitrate,type Progress} from './radioEffect.ts';

/**
 * Encodes one mono track as a constant-bitrate MP3 with LAME (compiled to WebAssembly by
 * wasm-media-encoders). `wasm` is the encoder binary: its URL in the app, its bytes in tests.
 */
export async function encodeMp3(samples:Float32Array,rate:number,wasm:string|Uint8Array,onProgress?:Progress){
 const encoder=await createEncoder('audio/mpeg',wasm);
 encoder.configure({channels:1,sampleRate:rate,bitrate:radioBitrate});
 const parts:Uint8Array[]=[];let size=0;
 // The encoder reuses its output buffer, so each piece is copied out before the next call.
 const keep=(bytes:Uint8Array)=>{if(bytes.length){parts.push(bytes.slice());size+=bytes.length;}};
 const chunk=1152*256;
 for(let i=0;i<samples.length;i+=chunk){
  keep(encoder.encode([samples.subarray(i,i+chunk)]));
  onProgress?.(Math.min(1,(i+chunk)/samples.length));
 }
 keep(encoder.finalize());
 const mp3=new Uint8Array(size);let at=0;
 for(const part of parts){mp3.set(part,at);at+=part.length;}
 return mp3;
}
