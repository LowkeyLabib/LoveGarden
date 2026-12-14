import type {GardenState} from '../lib/types';

/** The sprite refs each person wears, in layer order, from what is equipped. */
export function wardrobeLayers(fashion:GardenState['fashion']){
  const variants=new Map((fashion?.variants??[]).map(item=>[`${item.catalog_id}:${item.character}:${item.slot}`,item.sprite_ref]));
  const equipped=new Map((fashion?.equipped??[]).map(item=>[`${item.character}:${item.slot}`,item.catalog_id]));
  const layers=(character:'LABIB'|'MEHEZAD')=>['outfit','headwear','accessory'].flatMap(slot=>{
   const catalogId=equipped.get(`${character}:${slot}`);
   const sprite=catalogId&&variants.get(`${catalogId}:${character}:${slot}`);
   return sprite?[sprite]:[];
  });
  const result={labib:layers('LABIB'),mehezad:layers('MEHEZAD')};
  return result;
}
