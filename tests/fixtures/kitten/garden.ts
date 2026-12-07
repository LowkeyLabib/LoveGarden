import {Kitten} from '../../../src/garden/kitten';
import {Shontu} from '../../../src/garden/shontu';
import {CatHouse} from '../../../src/garden/catHouse';
import {WalkingMap,type CharacterPose} from '../../../src/garden/characters';
import {decorSlots,groundPoint,iso,gardenBounds} from '../../../src/garden/world';
import frames from '../../../src/garden/characters.json';
import catRows from '../../../src/garden/shontuFrames.json';
import {contactCell} from '../../../src/garden/momentArt';
const designs=['Moss cottage','Rose awning','Moon nook'];
const paths=['./house-0.png','./house-1.png','/art/cat-house.png'];
const scenes=['A shared nap','Labib carries the kitten','Playing with Shontu','Garden zoomies','Mehezad pets the kitten','Sitting with everyone','Grooming and resting'];
const caption=document.querySelector('#caption')!,select=document.querySelector('select')!;
const canvas=document.querySelector('canvas')!,g=canvas.getContext('2d')!;
const load=(url:string)=>new Promise<HTMLImageElement>((ok,fail)=>{const img=new Image();img.onload=()=>ok(img);img.onerror=fail;img.src=url;});
const [grass,small,big,people,labib,mehezad,...houses]=await Promise.all(['/art/phaser-meadow.png','/art/kitten.png','/art/shontu.png','/art/characters.png','/art/moments/labib.png','/art/moments/mehezad.png',...paths].map(load));
const site=decorSlots[11],map=new WalkingMap([{slot:11,catalog_id:'cat-house',inventory_id:'preview'}]);
const xy=(x:number,y:number)=>groundPoint(site.x+x,site.y+y);
let roof=2,scene=0,now=1000,elapsed=0,kitty:Kitten,cat:Shontu,home:CatHouse;
function reset(index:number){
 scene=index;select.selectedIndex=index;elapsed=0;now=1000;
 kitty=new Kitten();cat=new Shontu();home=new CatHouse();
 kitty.point=xy(25,23);cat.point=xy(-10,24);cat.art='loaf';
 const kind=(['rest','friend','shontu','play','friend','group','rest'] as const)[index];
 kitty.begin(kind,now,index===4?'mehezad':'labib',index===4?.48:.85);
 if(index===0){
  home.reset([site]);home.step(now,0,map,cat,kitty);
  // Start the showcase at the first visit and let the real controller walk them in.
  now+=8600;
 }else if(index===2){cat.activity='groom';cat.art='groom';}
 caption.textContent=scenes[scene]+' · '+designs[roof];
}
for(const [i,name] of designs.entries()){
 const b=document.createElement('button'),label=document.createElement('strong');
 const im=houses[i];im.alt='';label.textContent=String.fromCharCode(65+i)+' · '+name;b.append(im,label);
 document.querySelector('#houses')!.append(b);b.setAttribute('aria-pressed',String(i===roof));
 b.onclick=()=>{roof=i;document.querySelectorAll('button').forEach((el,n)=>el.setAttribute('aria-pressed',String(n===i)));reset(0);paint(0);};
}
for(const name of scenes)select.add(new Option(name));
select.onchange=()=>{reset(select.selectedIndex);paint(0);};
reset(0);g.imageSmoothingEnabled=false;
function paint(dt:number){
 now+=dt;elapsed+=dt;
 const pair:CharacterPose[]=(['labib','mehezad'] as const).map((person,i)=>{
  const stride=scene===1&&elapsed>5000&&elapsed<7400&&i===0;
  const x=i?49:-47+(scene===1?Math.min(2400,Math.max(0,elapsed-5000))*.009:0),y=i?28:24;
  return {person,x:site.x+x,y:site.y+y,depth:site.y+y,direction:i?'sw':'se',frame:stride?Math.floor(now/160)%4:0,pose:stride?'walk':'idle',hearts:false};
 });
 if(scene===0)home.step(now,dt/1000,map,cat,kitty);
 else kitty.step(now,dt/1000,map,pair,cat,true);
 const ox=144-site.x,oy=65-site.y;
 g.setTransform(1,0,0,1,0,0);g.drawImage(grass,gardenBounds.x+ox,gardenBounds.y+oy);
 g.drawImage(houses[roof],104,14);
 const draws:{depth:number;draw:()=>void}[]=[];
 for(const p of pair)draws.push({depth:p.depth,draw:()=>{
  const x=Math.round(p.x+ox)-24,y=Math.round(p.y+oy)-49;
  if(p.catPose){const c=contactCell(p);g.drawImage(p.person==='labib'?labib:mehezad,c.column*48,c.row*56,48,56,x,y,48,56);}
  else {const c=frames.frames[(p.person+'-'+p.pose+'-'+p.direction+'-'+p.frame) as keyof typeof frames.frames];g.drawImage(people,c.x,c.y,48,56,x,y,48,56);}
 }});
 const a=cat.frame(now),k=kitty.frame(now);
 draws.push({depth:a.depth,draw:()=>g.drawImage(big,(['se','sw','ne','nw'].indexOf(a.direction)*4+a.frame)*48,catRows.indexOf(kitty.reaction??a.art)*56,48,56,Math.round(ox+a.x)-20,Math.round(oy+a.y)-42,41,48)});
 draws.push({depth:k.depth,draw:()=>{g.save();g.translate(Math.round(ox+k.x),Math.round(oy+k.y));g.scale(k.flip?-1:1,1);g.drawImage(small,k.cell%8*40,Math.floor(k.cell/8)*36,40,36,-10,-15,20,18);g.restore();}});
 draws.sort((a,b)=>a.depth-b.depth).forEach(o=>o.draw());
}
paint(0);
const still=matchMedia('(prefers-reduced-motion: reduce)');
const timer=setInterval(()=>{if(document.hidden||still.matches)return;if(elapsed>10000)reset((scene+1)%scenes.length);paint(80);},80);
window.addEventListener('pagehide',()=>clearInterval(timer),{once:true});
