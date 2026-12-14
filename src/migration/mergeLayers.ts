// The pixel work of combining outfit layers, shared by the background worker and the fallback.
// Each layer image holds its colour on top and its depth below as grey (1 nearest .. 255
// farthest, 0 empty); the nearest pixel of all the layers wins, so colours stay exact.
type Ctx=CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D;
export function mergeLayers(ctx:Ctx,layers:CanvasImageSource[],width:number,height:number){
 const out=new ImageData(width,height),best=new Uint8Array(width*height).fill(255),target=out.data;
 for(const layer of layers){
  ctx.clearRect(0,0,width,height*2);
  ctx.drawImage(layer,0,0);
  const color=ctx.getImageData(0,0,width,height).data,depth=ctx.getImageData(0,height,width,height).data;
  for(let p=0,i=0;p<best.length;p++,i+=4){
   if(!depth[i+3])continue;
   const d=depth[i];
   if(target[i+3]&&d>=best[p])continue;
   best[p]=d;
   target[i]=color[i];target[i+1]=color[i+1];target[i+2]=color[i+2];target[i+3]=255;
  }
 }
 return out;
}
