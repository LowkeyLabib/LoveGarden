import {decorationArt} from './gardenArt';

export function DecorationSprite({kind,facing=0,thumbnail=false}:{kind:string;facing?:number;thumbnail?:boolean}){
 const art=decorationArt(kind,facing);
 if(!art)return null;
 const {url,sheetWidth,sheetHeight,x,y,w,h,anchorX,anchorY,scale}=art;
 const viewBox=`${x} ${y} ${w} ${h}`;
 const image=<image href={url} width={sheetWidth} height={sheetHeight} style={{imageRendering:'pixelated'}}/>;
 if(thumbnail){
  const inset=Math.max(w,h)*.12;
  return <svg className="item-picture" viewBox={`0 0 ${w+inset*2} ${h+inset*2}`} aria-hidden="true">
   <svg x={inset} y={inset} width={w} height={h} viewBox={viewBox} overflow="hidden">{image}</svg>
  </svg>;
 }
 return <svg x={-anchorX*scale} y={-anchorY*scale} width={w*scale} height={h*scale}
  viewBox={viewBox} overflow="hidden" pointerEvents="none" aria-hidden="true">{image}</svg>;
}
