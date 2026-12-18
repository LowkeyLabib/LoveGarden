import wasmUrl from 'wasm-media-encoders/wasm/mp3?url';
import {makeRadio} from './radioEffect.ts';
import {encodeMp3} from './encodeMp3.ts';

export type RadioRequest={samples:Float32Array;rate:number;seed:number};
export type RadioReply={type:'progress';value:number}|{type:'done';mp3:Uint8Array}|{type:'error';message:string};

const scope=self as unknown as {onmessage:((event:MessageEvent<RadioRequest>)=>void)|null;postMessage(message:RadioReply,transfer?:Transferable[]):void};
const post=(message:RadioReply,transfer?:Transferable[])=>scope.postMessage(message,transfer);

// Processing takes about two thirds of the time and encoding the rest.
scope.onmessage=async({data:{samples,rate,seed}})=>{
 try{
  const radio=makeRadio([samples],rate,{seed,onProgress:p=>post({type:'progress',value:.65*p})});
  const mp3=await encodeMp3(radio,rate,new URL(wasmUrl,self.location.href).href,p=>post({type:'progress',value:.65+.35*p}));
  post({type:'done',mp3},[mp3.buffer]);
 }catch(error){
  post({type:'error',message:error instanceof Error?error.message:String(error)});
 }
};
