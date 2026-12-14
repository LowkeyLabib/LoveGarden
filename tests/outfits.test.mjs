import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';

const root='public/art/garden/outfits/';
const index=JSON.parse(await readFile(root+'outfits.json','utf8'));
const fashion=JSON.parse(await readFile('src/garden/fashion.json','utf8'));
const defaults={labib:'fashion/labib/default-black',mehezad:'fashion/mehezad/default-pink'};

// A baked layer: colour on top, depth below as grey (0 empty, 1 nearest .. 255 farthest).
async function layer(path){
 const {data,info}=await sharp(path).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const height=info.height/2,size=info.width*height;
 const color=data.subarray(0,size*4),depth=new Uint8Array(size);
 for(let p=0;p<size;p++)depth[p]=data[(size+p)*4+3]?data[(size+p)*4]:0;
 return {width:info.width,height,color,depth};
}
function combine(layers){
 const {width,height}=layers[0],out=new Uint8Array(width*height*4),best=new Uint8Array(width*height).fill(255);
 for(const {color,depth} of layers)for(let p=0;p<best.length;p++){
  const d=depth[p];
  if(!d||out[p*4+3]&&d>=best[p])continue;
  best[p]=d;out.set(color.subarray(p*4,p*4+3),p*4);out[p*4+3]=255;
 }
 return {width,height,data:out};
}

test('every boutique outfit has its own baked art for every live sheet',()=>{
 const sprites=new Set(fashion.styles);
 assert.ok(sprites.size>=31);
 for(const sprite of sprites){
  const entry=index.outfits[sprite],person=sprite.split('/')[1];
  assert.ok(entry,sprite+' has no baked art');
  assert.equal(entry.person,person);
  assert.deepEqual(entry.sheets,index.outfits[defaults[person]].sheets,sprite+' is missing sheets');
 }
});

test('the default layers put back together give the approved cast sheets',async()=>{
 for(const sheet of ['contact-live-walk','contact-live-bench']){
  const dirs=[...index.props.includes(sheet)?['props']:[],...Object.values(defaults).map(sprite=>index.outfits[sprite].slug)];
  const layers=await Promise.all(dirs.map(dir=>layer(root+dir+'/'+sheet+'.png')));
  const ours=combine(layers);
  const {data,info}=await sharp('public/art/garden/cast/'+sheet+'.png').ensureAlpha().raw().toBuffer({resolveWithObject:true});
  assert.equal(info.width,ours.width);assert.equal(info.height,ours.height);
  let shape=0,colour=0,filled=0;
  for(let p=0;p<info.width*info.height;p++){
   const a=data[p*4+3]>0,b=ours.data[p*4+3]>0;
   if(a)filled++;
   if(a!==b)shape++;
   else if(a&&Math.abs(data[p*4]-ours.data[p*4])+Math.abs(data[p*4+1]-ours.data[p*4+1])+Math.abs(data[p*4+2]-ours.data[p*4+2])>30)colour++;
  }
  // Only the shade each of them casts on the other is lost when they are baked apart.
  assert.ok(shape<=filled*.001,sheet+': '+shape+' pixels change shape');
  assert.ok(colour<=filled*.1,sheet+': '+colour+' pixels change colour');
 }
});

test('outfits are new garments, not the default clothes recoloured',async()=>{
 for(const person of ['labib','mehezad']){
  const base=await layer(root+index.outfits[defaults[person]].slug+'/'+person+'.png');
  const filled=base.depth.reduce((sum,d)=>sum+(d>0),0);
  for(const [sprite,entry] of Object.entries(index.outfits)){
   if(entry.person!==person||sprite===defaults[person])continue;
   const own=await layer(root+entry.slug+'/'+person+'.png');
   let changed=0;
   for(let p=0;p<own.depth.length;p++)if((own.depth[p]>0)!==(base.depth[p]>0))changed++;
   assert.ok(changed>filled*.01,sprite+' keeps the default silhouette ('+changed+' of '+filled+' pixels change)');
  }
 }
});
