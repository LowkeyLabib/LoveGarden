// The masthead portrait: head and shoulders from the garden's own character art, in the outfit
// that person is wearing now.
import labibSheet from '../garden-preview/art/labib.png?url';
import mehezadSheet from '../garden-preview/art/mehezad.png?url';
import layout from '../garden-preview/art/layout.json';
import type {GardenState} from '../lib/types';
import {wardrobeLayers} from '../garden/wardrobe';
import {previewSheet,wornOutfit} from '../migration/outfits';

type Person='labib'|'mehezad';
const {w,h}=layout.people.frame;
const sheets:Record<Person,string>={labib:labibSheet,mehezad:mehezadSheet};
// The sheets are 16 frames across; the approved art is 8 rows tall, an outfit sheet doubles that with its depth below.
const columns=16,rows=8;
const crop:Record<Person,{x:number;y:number}>={labib:{x:10,y:5},mehezad:{x:10,y:11}};
const size=28;

export function Avatar({person,fashion}:{person:Person;fashion?:GardenState['fashion']}){
 const worn=fashion?wornOutfit(person,wardrobeLayers(fashion)[person][0]):undefined;
 const outfit=worn?previewSheet(worn):null;
 const frame=layout.people[person].anims['idle-se'][0];
 const x=(frame%columns)*w+crop[person].x,y=Math.floor(frame/columns)*h+crop[person].y;
 return <svg className="avatar-art" viewBox={`${x} ${y} ${size} ${size}`} aria-hidden="true" data-character={person}>
  <image href={outfit??sheets[person]} width={columns*w} height={rows*h*(outfit?2:1)} preserveAspectRatio="none" style={{imageRendering:'pixelated'}}/>
 </svg>;
}
