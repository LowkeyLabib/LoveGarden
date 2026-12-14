// Combines outfit layers off the main thread, so dressing a sheet never stalls the garden.
import {mergeLayers} from './mergeLayers';

self.onmessage=(event:MessageEvent<{id:number;layers:ImageBitmap[];width:number;height:number}>)=>{
 const {id,layers,width,height}=event.data;
 try{
  const canvas=new OffscreenCanvas(width,height*2);
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  if(!ctx)throw new Error('No 2D context');
  const image=mergeLayers(ctx,layers,width,height);
  for(const layer of layers)layer.close();
  (self as unknown as Worker).postMessage({id,image},[image.data.buffer]);
 }catch(error){
  (self as unknown as Worker).postMessage({id,error:String(error)});
 }
};
