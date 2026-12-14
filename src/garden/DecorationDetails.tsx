import {memo} from 'react';
import {PixelSprite} from './PixelSprite';

const lights:Record<string,readonly [number,number,number][]> = {
 'glowing-mushrooms': [[-11,-8,12],[0,-13,15],[10,-8,10]],
 'romantic-gazebo': [[-32,-29,21],[32,-29,21]],
 'moonlit-bridge': [[-36,-22,14],[30,-22,14],[-27,-14,16],[39,-14,16]],
 'fairy-cottage': [[-26,-20,20],[19,-18,22]],
};

export function DecorationLights({kind,x,y}:{kind:string;x:number;y:number}){
 return (lights[kind]??[]).map(([dx,dy,r],i)=><circle key={i} cx={x+dx} cy={y+dy} r={r} fill="url(#lamp-light)"/>);
}

export const PondLife=memo(function PondLife({main=false}:{main?:boolean}){
 return <g pointerEvents="none" aria-hidden="true">
  <g className="koi-drift">
   <PixelSprite name="koi" scale={.7}/>
   <path d="M-12-1h4m-5 3h6m-1 2h4" stroke="#94b8aa" opacity=".58"/>
  </g>
  {main&&<g className="koi-drift koi-drift-late" transform="translate(25 -5)"><PixelSprite name="koi" scale={.8}/></g>}
  <path className="pond-glimmer" d="M-19-2h5m15 6h6m5-9h5" stroke="#c1e0c9" fill="none"/>
 </g>;
});

export const SceneryLife=memo(function SceneryLife({kind,x,y}:{kind:string;x:number;y:number}){
 if(kind==='birdhouse'||kind==='garden-birdhouse')return <g transform={`translate(${x+3} ${y-(kind==='birdhouse'?28:22)})`} pointerEvents="none" aria-hidden="true">
  <g className="visiting-bird" shapeRendering="crispEdges">
   <path d="m-6 1 4-3h4l2-2h3v3l-2 1-2 3h-5l-3-1z" fill="#4f655d"/>
   <path d="M-1 0h4v2h-4z" fill="#a5aa7d"/><path d="M7-2h2v1H7z" fill="#c89965"/>
   <path d="M6-3h1v1H6z" fill="#252c2d"/>
  </g>
 </g>;
 if(kind==='cherry'||kind==='cherry-blossom-tree')return <g transform={`translate(${x} ${y-42})`} pointerEvents="none" aria-hidden="true">
  {[-11,10].map((dx,i)=><path key={dx} className="garden-petal" d={`M${dx} 0h3v1h-1v2h-2z`} fill="#f1b9c5" style={{animationDelay:`${-i*6-x%9}s`}}/>)}
 </g>;
 return null;
});

export function MushroomFireflies({x,y}:{x:number;y:number}){
 return <g transform={`translate(${x} ${y-14})`} pointerEvents="none" aria-hidden="true">
  {[-8,5,13].map((dx,i)=><rect key={dx} x={dx} y={-i*4} width="2" height="2" fill="#ffe4a7" className="pixel-firefly" style={{animationDelay:`${-i*2}s`}}/>)}
 </g>;
}
