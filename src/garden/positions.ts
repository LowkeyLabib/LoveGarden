import {groundPoint,iso,scenery,decorationPoint} from './world.ts';
import type {Decoration} from '../lib/types';
import type {Direction,Person} from './characters.ts';

type XY={x:number;y:number};
export const facings=['se','sw','nw','ne'] as const;
type Ground={u:number;v:number};
const facingAngles:Record<Direction,number>={se:0,sw:90,nw:180,ne:270};
const screenFacing=(from:Ground,to:Ground):Direction=>{
 const a=iso(from.u,from.v),b=iso(to.u,to.v);
 return `${b.y<a.y?'n':'s'}${b.x<a.x?'w':'e'}`;
};
/** Nearest of the four iso facings, keeping the current one until the heading is clearly past the diagonal. */
export function walkFacing(current:Direction,from:Ground,to:Ground):Direction{
 const heading=Math.atan2(to.v-from.v,to.u-from.u)*180/Math.PI;
 const off=Math.abs(((heading-facingAngles[current])%360+540)%360-180);
 return off<=58?current:screenFacing(from,to);
}
export const humanScale=.82;
/** A seat for the two of them: a bench, or the garden swing (swing: true), keyed like its placed art. */
export type BenchSite=XY&{key:string;facing:number;swing?:boolean};

export function benchSites(decorations:readonly Decoration[]):BenchSite[]{
 const placed=decorations.flatMap(d=>{
  const p=decorationPoint(d);
  return d.catalog_id==='bench'&&p?[{x:p.x,y:p.y,facing:d.facing??0,key:'decor-'+d.inventory_id}]:[];
 }).sort((a,b)=>a.key.localeCompare(b.key));
 return [...placed,...scenery.flatMap((p,i)=>p.name==='bench'?[{x:p.x,y:p.y,key:'scenery-'+i,facing:0}]:[])];
}

// Same projection and scale as the sprite baker. Local +y points out of the seat.
export function bodyOffset(side:number,forward:number,angle:number):XY{
 const sin=Math.sin(angle*Math.PI/180),cos=Math.cos(angle*Math.PI/180);
 const u=forward*cos-side*sin,v=forward*sin+side*cos;
 return {x:.8165*(u-v)*humanScale,y:.4082*(u+v)*humanScale};
}
export const atOffset=(point:XY,offset:XY)=>({x:point.x+offset.x,y:point.y+offset.y});
export const toGround=(p:XY)=>groundPoint(p.x,p.y);
export const facingAngle=(direction:Direction)=>facings.indexOf(direction)*90;
export function benchLane(bench:BenchSite,person:Person,forward=1.5){
 const p=atOffset(bench,bodyOffset(person==='labib'?9.5:-9.5,forward,bench.facing*90));
 return toGround(p);
}
export const benchDirection=(bench:BenchSite)=>facings[bench.facing]??'se';

const standingGaps={hug:23,kiss:24,flower:23,hair:23,dance:23} as const;
export function contactOffsets(kind:string,direction:Direction='se'){
 if(kind==='hands'){
  const angle=facingAngle(direction);
  return [bodyOffset(7.9,0,angle),bodyOffset(-7.9,0,angle)] as const;
 }
 if(kind in standingGaps){
  const gap=standingGaps[kind as keyof typeof standingGaps]/2;
  return [bodyOffset(0,-gap,-38),bodyOffset(0,gap,-38)] as const;
 }
 const span=kind==='shoulder'?10:9.5;
 return [bodyOffset(span,0,0),bodyOffset(-span,0,0)] as const;
}
