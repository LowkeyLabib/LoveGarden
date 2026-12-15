/**
 * The shooting star and the wish written in the night sky, painted onto a 2D canvas over the
 * garden. Every frame is a pure function of time, so the same frame can be drawn again (and
 * previewed) exactly: the star crosses the sky; after a wish it streaks to the middle, collapses
 * and bursts, and its shards fly back together as the wish in pixel letters, cracked and glowing
 * like the pieces of a broken star, until they crumble away as stardust.
 */
import {characters,glyph,measure,GLYPH_ROWS} from './pixelFont';

type Ctx=CanvasRenderingContext2D;
type Point={x:number;y:number};
type RGB=[number,number,number];

export const STAR_SECONDS=6.5;
const frac=(n:number)=>n-Math.floor(n);
const hash=(n:number)=>frac(Math.sin(n*127.1+311.7)*43758.5453);
const clamp=(n:number,a=0,b=1)=>Math.min(b,Math.max(a,n));
const ease=(k:number)=>k<.5?4*k*k*k:1-Math.pow(-2*k+2,3)/2;
const hex=(c:string):RGB=>[parseInt(c.slice(1,3),16),parseInt(c.slice(3,5),16),parseInt(c.slice(5,7),16)];
const mix=(a:RGB,b:RGB,k:number):RGB=>[a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k,a[2]+(b[2]-a[2])*k];
const css=(c:RGB)=>`rgb(${c[0]|0},${c[1]|0},${c[2]|0})`;
function ramp(stops:RGB[],k:number){
 const f=clamp(k)*(stops.length-1),i=Math.min(stops.length-2,Math.floor(f));
 return mix(stops[i],stops[i+1],f-i);
}
const trailColours=['#fffef6','#fff1b8','#ffd27a','#ffa3c4','#c9a6ff','#8fd8e8'].map(hex);
const letterColours=['#ffe7a3','#ffc9a3','#ffb3d1','#e3bcff','#b9c8ff'].map(hex);
const dustColours=['#fff6d6','#ffd27a','#ffb3d1','#cfb4ff','#a8e6f0'].map(hex);
const white=hex('#ffffff');

/** One pixel of the sky's grid, centred on (x,y). */
function dot(ctx:Ctx,x:number,y:number,size:number,colour:RGB,alpha:number){
 if(alpha<=.01)return;
 ctx.globalAlpha=Math.min(1,alpha);
 ctx.fillStyle=css(colour);
 ctx.fillRect(Math.round(x-size/2),Math.round(y-size/2),Math.round(size),Math.round(size));
}

/** The pixel size of the sky's art for a garden this big. */
export function skyUnit(w:number,h:number){return Math.max(2,Math.min(3,Math.round(Math.min(w,h)/260)));}

/** The star's head: a soft bloom, a twinkling cross of light and a white-hot core. */
function starHead(ctx:Ctx,at:Point,u:number,t:number,alpha:number,power=1,diagonal=false){
 const x=Math.round(at.x/u)*u,y=Math.round(at.y/u)*u;
 const r=u*9*power;
 const bloom=ctx.createRadialGradient(x,y,0,x,y,r);
 bloom.addColorStop(0,`rgba(255,246,214,${.55*alpha})`);
 bloom.addColorStop(.35,`rgba(255,214,160,${.2*alpha})`);
 bloom.addColorStop(1,'rgba(200,160,255,0)');
 ctx.globalAlpha=1;ctx.fillStyle=bloom;ctx.fillRect(x-r,y-r,r*2,r*2);
 const twinkle=.5+.5*Math.sin(t*11),reach=Math.round((3+2*twinkle)*power);
 const arms:[number,number][]=diagonal?[[1,1],[1,-1],[-1,1],[-1,-1]]:[[1,0],[-1,0],[0,1],[0,-1]];
 for(const [dx,dy] of arms)for(let i=1;i<=reach;i++)
  dot(ctx,x+dx*i*u,y+dy*i*u,u,mix(white,trailColours[2],i/(reach+1)),alpha*(1-i/(reach+1))*.95);
 for(const [dx,dy] of diagonal?[[1,0],[-1,0],[0,1],[0,-1]]:[[1,1],[1,-1],[-1,1],[-1,-1]])
  dot(ctx,x+dx*u,y+dy*u,u,trailColours[1],alpha*.7);
 dot(ctx,x,y,u*2,white,alpha);
}

/** A comet: the head at path(t) and a tapering, colour-shifting trail along where it has been. */
function comet(ctx:Ctx,path:(t:number)=>Point,t:number,u:number,alpha:number,still:boolean,from=0){
 if(!still){
  const steps=34,dt=.028;
  // Walk the trail one pixel at a time, so a fast star leaves an unbroken streak.
  for(let k=steps;k>=1;k--){
   const tk=t-k*dt;
   if(tk<from)continue;
   const a=path(tk),b=path(Math.min(t,tk+dt)),n=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/u));
   for(let j=0;j<n;j++){
    const f=(k-j/n)/steps,fade=Math.pow(1-f,1.3)*alpha;
    const size=Math.max(u,Math.round(2.6-f*2)*u);
    dot(ctx,Math.round((a.x+(b.x-a.x)*j/n)/u)*u,Math.round((a.y+(b.y-a.y)*j/n)/u)*u,size,ramp(trailColours,f),fade*.85);
   }
  }
  // Stardust shed along the trail: each mote is born at a fixed moment, so any frame can be redrawn.
  const every=.035;
  for(let k=Math.max(Math.ceil(from/every),Math.floor((t-1.4)/every));k<=Math.floor(t/every);k++){
   const born=k*every,age=t-born;
   if(age<0||age>1.4)continue;
   const p=path(born),vx=(hash(k)-.5)*16,vy=(hash(k+.5)-.25)*10;
   const twinkle=.55+.45*Math.sin(age*22+k);
   dot(ctx,Math.round((p.x+vx*age)/u)*u,Math.round((p.y+vy*age+20*age*age)/u)*u,u,
    dustColours[Math.floor(hash(k+.25)*dustColours.length)],(1-age/1.4)*twinkle*alpha);
  }
 }
 starHead(ctx,path(t),u,t,alpha);
}

/** Where the star flies on this visit: a gentle arc across the top of the sky. */
function starRoute(w:number,h:number,seed:number){
 const a={x:w*(.08+.1*hash(seed)),y:h*(.1+.06*hash(seed+1))};
 const b={x:w*(.86-.06*hash(seed+2)),y:h*(.24+.06*hash(seed+3))};
 const c={x:(a.x+b.x)/2,y:Math.min(a.y,b.y)-h*.05};
 return (t:number):Point=>{
  const k=clamp(t/STAR_SECONDS);
  return {x:(1-k)*(1-k)*a.x+2*k*(1-k)*c.x+k*k*b.x,y:(1-k)*(1-k)*a.y+2*k*(1-k)*c.y+k*k*b.y};
 };
}

/** Where to tap the star at time t. */
export function starPoint(w:number,h:number,t:number,seed:number,still:boolean):Point{
 return starRoute(w,h,seed)(still?STAR_SECONDS*.45:t);
}

/** The star crossing the sky, waiting for a wish. */
export function paintStar(ctx:Ctx,w:number,h:number,t:number,seed:number,still:boolean){
 const u=skyUnit(w,h),route=starRoute(w,h,seed);
 const alpha=clamp(t/.35)*clamp((STAR_SECONDS-t)/.6);
 ctx.save();ctx.globalCompositeOperation='lighter';
 if(still)starHead(ctx,route(STAR_SECONDS*.45),u,t,alpha);
 else comet(ctx,route,t,u,alpha,false);
 ctx.restore();
}

type Letter={x:number;y:number;tone:number;row:number;cracked:boolean;lost:boolean};
export type WishLayout={u:number;pixels:Letter[];left:number;top:number;width:number;height:number;centre:Point};

/** Break the wish into lines that fit, choosing the largest pixel size that keeps it in the sky. */
export function layoutWish(text:string,w:number,h:number):WishLayout{
 const words=text.trim().split(/\s+/).filter(Boolean).map(characters);
 const lineHeight=GLYPH_ROWS+3;
 let u=4,lines:string[][]=[];
 for(u of [4,3,2]){
  const columns=Math.floor(w*.84/u);
  lines=[];let line:string[]=[];
  for(let word of words){
   while(measure(word)>columns){
    let n=word.length;
    while(n>1&&measure(word.slice(0,n))>columns)n--;
    if(line.length){lines.push(line);line=[];}
    lines.push(word.slice(0,n));word=word.slice(n);
   }
   const next=line.length?[...line,' ',...word]:word;
   if(measure(next)>columns&&line.length){lines.push(line);line=word;}
   else line=next;
  }
  if(line.length)lines.push(line);
  if((lines.length*lineHeight-3)*u<=h*.42)break;
 }
 const maxLines=Math.max(1,Math.floor((h*.5/u+3)/lineHeight));
 if(lines.length>maxLines)lines=[...lines.slice(0,maxLines-1),[...lines[maxLines-1],'.','.','.']];
 const height=(lines.length*lineHeight-3)*u;
 const width=Math.max(...lines.map(l=>measure(l)))*u;
 const top=Math.round(Math.max(h*.08,h*.3-height/2)/u)*u;
 const left=Math.round((w-width)/2/u)*u;
 const pixels:Letter[]=[];
 lines.forEach((line,row)=>{
  let x=Math.round((w-measure(line)*u)/2/u)*u;
  for(const c of line){
   const g=glyph(c);
   for(const [gx,gy] of g.pixels){
    const px=x+gx*u,py=top+row*lineHeight*u+gy*u,i=pixels.length;
    pixels.push({x:px+u/2,y:py+u/2,tone:width?(px-left)/width:0,row:gy,cracked:hash(i*3.1)<.07,lost:hash(i*5.7)<.025});
   }
   x+=(g.width+1)*u;
  }
 });
 return {u,pixels,left,top,width,height,centre:{x:w/2,y:top+height/2}};
}

const ARRIVE=1.1,BURST=1.45,HOLD_END=10.5;
export function wishSeconds(still:boolean){return still?11:14;}

/** After a wish: the star streaks in, bursts, and its shards spell out the wish, then crumble. */
export function paintWish(ctx:Ctx,layout:WishLayout,w:number,h:number,t:number,seed:number,still:boolean){
 const {u,pixels,centre}=layout,sky=skyUnit(w,h);
 const end=wishSeconds(still);
 ctx.save();
 // A deeper night behind the words so they can be read over the garden.
 const veil=still?clamp(t/.8)*clamp((end-t)/1.5):clamp((t-1.2)/.8)*clamp((end-.5-t)/2);
 if(veil>0){
  const g=ctx.createLinearGradient(0,0,0,layout.top+layout.height+h*.18);
  g.addColorStop(0,`rgba(12,10,38,${.62*veil})`);g.addColorStop(.7,`rgba(16,14,48,${.38*veil})`);g.addColorStop(1,'rgba(16,14,48,0)');
  ctx.globalAlpha=1;ctx.fillStyle=g;ctx.fillRect(0,0,w,layout.top+layout.height+h*.18);
 }
 ctx.globalCompositeOperation='lighter';
 if(still){
  const a=clamp(t/1)*clamp((9.5-t)/1.5+1)*clamp((end-t)/1.5);
  for(const [i,p] of pixels.entries())if(!p.lost)letter(ctx,p,i,u,t,a);
  ctx.restore();return;
 }
 const from={x:w*.9,y:h*.05};
 const approach=(s:number):Point=>{const k=ease(clamp(s/ARRIVE));
  return {x:from.x+(centre.x-from.x)*k,y:from.y+(centre.y-from.y)*k-Math.sin(k*Math.PI)*h*.06};};
 if(t<ARRIVE)comet(ctx,approach,t,sky,clamp(t/.25),false);
 else if(t<BURST){
  // The star collapses: it swells, flickers between a cross and a saltire, and gives way.
  const k=(t-ARRIVE)/(BURST-ARRIVE);
  starHead(ctx,centre,sky,t*3,1,1+k*1.6,Math.floor(t*20)%2===1);
 }
 const since=t-BURST;
 if(since>=0){
  // The flash and the ring of the burst.
  const flash=Math.exp(-since*5);
  if(flash>.02){
   const r=Math.max(w,h)*.9,g=ctx.createRadialGradient(centre.x,centre.y,0,centre.x,centre.y,r);
   g.addColorStop(0,`rgba(255,240,210,${.5*flash})`);g.addColorStop(.25,`rgba(255,190,220,${.16*flash})`);g.addColorStop(1,'rgba(180,160,255,0)');
   ctx.globalAlpha=1;ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
  }
  const ring=1-Math.exp(-since*2.6),radius=ring*Math.min(w,h)*.55,ringAlpha=clamp(1-since/1.1);
  if(ringAlpha>0){
   const count=Math.max(24,Math.round(radius*2*Math.PI/(sky*3)));
   for(let i=0;i<count;i++){
    const a=i/count*Math.PI*2;
    dot(ctx,Math.round((centre.x+Math.cos(a)*radius)/sky)*sky,Math.round((centre.y+Math.sin(a)*radius*.62)/sky)*sky,sky,ramp(trailColours,i%3/3+.1),ringAlpha*.8);
   }
  }
  // Loose sparks that never come back.
  for(let i=0;i<70;i++){
   const a=hash(i+seed)*Math.PI*2,speed=(.3+hash(i*1.7)*.7)*Math.min(w,h)*.7,life=.8+hash(i*2.3)*.8;
   if(since>life)continue;
   const d=speed*(1-Math.exp(-since*3))/3;
   dot(ctx,centre.x+Math.cos(a)*d,centre.y+Math.sin(a)*d+30*since*since,sky,dustColours[i%dustColours.length],(1-since/life)*(.6+.4*Math.sin(since*25+i)));
  }
  // Every shard flies out, then curls back to its place in a letter.
  for(const [i,p] of pixels.entries()){
   if(p.lost&&t>5)continue;
   const a=hash(i*.913+seed)*Math.PI*2,reach=(.15+hash(i*1.31)*.5)*Math.min(w,h);
   const out=(1-Math.exp(-since*4));
   const ox=centre.x+Math.cos(a)*reach*out,oy=centre.y+Math.sin(a)*reach*out*.7;
   const gather=.45+hash(i*2.71)*.65,k=ease(clamp((since-gather)/1.05));
   const swirl=Math.sin(k*Math.PI)*(hash(i*4.4)-.5)*60;
   const x=ox+(p.x-ox)*k+swirl*Math.sin(a),y=oy+(p.y-oy)*k-swirl*Math.cos(a);
   if(k<1){
    // Hot white as they fly out, cooling into the letters' colours as they come home.
    dot(ctx,x,y,u,mix(mix(white,ramp(dustColours,hash(i*1.13)),.45),ramp(letterColours,p.tone),k),.95);
    continue;
   }
   // Placed: crumble away as stardust, left to right, at the end.
   const crumble=HOLD_END+(p.tone*1.3)+hash(i*6.1)*.35,c=clamp((t-crumble)/1.6);
   if(c>=1)continue;
   if(c>0){
    const drift=c*c;
    dot(ctx,p.x+Math.sin(i+t*3)*6*c+(hash(i*8.8)-.5)*40*drift,p.y-90*drift-12*c,Math.max(1,u*(1-c*.6)),
     mix(ramp(letterColours,p.tone),ramp(dustColours,hash(i)),c),(1-c)*(.7+.3*Math.sin(t*14+i)));
    continue;
   }
   letter(ctx,p,i,u,t,1);
  }
  // Embers dripping from the broken letters while the wish hangs in the sky.
  if(since>2&&t<HOLD_END+1.5&&pixels.length){
   const every=.07;
   for(let k=Math.floor((t-1.6)/every);k<=Math.floor(t/every);k++){
    const born=k*every,age=t-born;
    if(born<BURST+2||age<0||age>1.6)continue;
    const p=pixels[Math.floor(hash(k*1.9)*pixels.length)];
    dot(ctx,Math.round((p.x+(hash(k)-.5)*10*age)),Math.round(p.y+u+26*age+14*age*age),Math.max(1,Math.round(u/2)),
     dustColours[Math.floor(hash(k*.7)*dustColours.length)],(1-age/1.6)*(.5+.5*Math.sin(age*18+k))*.9);
   }
  }
 }
 ctx.restore();
}

/** One settled pixel of a letter: a halo, a twinkling core, and the odd crack where the star broke. */
function letter(ctx:Ctx,p:Letter,i:number,u:number,t:number,alpha:number){
 const colour=mix(ramp(letterColours,p.tone),white,p.row<2?.45:p.row<4?.2:0);
 const twinkle=.78+.22*Math.sin(t*3+hash(i)*20);
 let {x,y}=p,a=alpha*twinkle;
 if(p.cracked){
  // A shard that did not quite fit back: knocked a pixel aside, dimmer, flickering.
  const s=hash(i*9.3)<.5?-1:1;
  x+=s*u*.5;y+=(hash(i*3.3)<.5?-1:1)*u*.5;a*=.55+.35*Math.sin(t*9+i);
 }
 dot(ctx,x,y,u*3,colour,a*.07);
 dot(ctx,x,y,u,colour,a);
}

/** A kept wish, drawn still and gently twinkling, for the memory book. */
export function paintWishCard(ctx:Ctx,layout:WishLayout,t:number){
 ctx.save();ctx.globalCompositeOperation='lighter';
 for(const [i,p] of layout.pixels.entries())if(!p.lost)letter(ctx,p,i,layout.u,t,1);
 ctx.restore();
}
