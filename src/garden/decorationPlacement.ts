import type {GardenState} from '../lib/types';
import {isActiveFlower} from '../lib/flowers.ts';
import {decorationPoint,giftPoint,giftRadius,grid,groundPoint,placementRadius,pondRadius,retiredSpots,scenery,spots} from './world.ts';

export type PlacementPoint={u:number;v:number};
/** Something being put on the ground: a decoration from the collection, or a gift being hidden. */
export type Placeable={id:string;catalog_id:string}|{gift:true};
const sceneryRadius:Partial<Record<string,number>>={
 oak:.85,pine:.7,willow:.85,cherry:.85,bush:.6,hydrangea:.6,cottage:1.65,
 sign:.75,bench:.82,lantern:.25,rock:.45,birdhouse:.3,'fence-x':1,'fence-y':1,
};

export const placementScenery=scenery.flatMap(({name,x,y})=>{
 const radius=sceneryRadius[name];
 return radius?[{...groundPoint(x,y),radius}]:[];
});

/** Mirrors private.placement_blocker() in the database. */
export function placementBlocker(point:PlacementPoint,item:Placeable,state:GardenState,now:number){
 const self='gift' in item?null:item.id;
 const {u,v}=point,radius='gift' in item?giftRadius:placementRadius(item.catalog_id);
 if(!Number.isFinite(u)||!Number.isFinite(v)||
  u-radius<grid.minU||u+radius>grid.maxU||v-radius<grid.minV||v+radius>grid.maxV)return 'Choose a spot inside the garden.';
 if(pondRadius(u,v,radius)<1)return 'The pond is in the way.';
 const overlaps=(p:PlacementPoint,r:number)=>Math.hypot(u-p.u,v-p.v)<radius+r;
 if(placementScenery.some(p=>overlaps(p,p.radius)))return 'Scenery is in the way.';
 const activeRetired=new Set(state.seeds.filter(s=>s.spot>=spots.length&&s.spot<spots.length+retiredSpots.length&&isActiveFlower(s,now)).map(s=>s.spot));
 if(spots.some(p=>overlaps(p,.82))||retiredSpots.some(p=>activeRetired.has(p.id)&&overlaps(p,.58)))return 'A flower bed is in the way.';
 if(state.gifts.some(g=>{const p=!g.claimed_at&&giftPoint(g);return !!p&&overlaps(p,giftRadius);}))return 'A gift is in the way.';
 for(const decoration of state.decorations){
  if(decoration.inventory_id===self)continue;
  const p=decorationPoint(decoration);
  if(p&&overlaps(p,placementRadius(decoration.catalog_id)))return 'Another decoration is in the way.';
 }
 return null;
}
