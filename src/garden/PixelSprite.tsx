import {DecorationSprite} from './DecorationSprite';

export function PixelSprite({name,x=0,y=0,scale=1}:{name:string;x?:number;y?:number;scale?:number}){
 return <g transform={`translate(${x} ${y}) scale(${scale})`} pointerEvents="none"><DecorationSprite kind={name}/></g>;
}
