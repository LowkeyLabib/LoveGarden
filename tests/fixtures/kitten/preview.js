import atlas from '../../../src/garden/characters.json';
const load=src=>new Promise((yes,no)=>{const i=new Image();i.onload=()=>yes(i);i.onerror=no;i.src=src;});
const [kit,people,cat,grass]=await Promise.all([new URL('./kitten.png',import.meta.url).href,'/art/characters.png','/art/shontu.png','/art/phaser-meadow.png'].map(load));
const variants=[
 ['Field sketch','Long-legged profile, fine whiskers and narrow amber eyes.'],
 ['Button cheeks','Round cheeks and broad eyes over a short, light body.'],
 ['Pocket sprite','The smallest silhouette, with clean blocks of black and ivory.'],
 ['On tiptoe','Tall ears and long legs give the crouch a spring-loaded look.'],
 ['Ink and silk','Fine back highlights and pale whiskers pick out the coat texture.'],
 ['Garden companion','Small amber eyes, a shorter tapered tail and a clear white blaze.']
];
const poses=['Stand','Sit','Loaf','Play crouch','Walk','Front','Side','Rear'];
const drawings=[];
function canvas(parent,w,h){const c=document.createElement('canvas');c.width=w;c.height=h;parent.append(c);const g=c.getContext('2d');g.imageSmoothingEnabled=false;return g;}
function kitten(g,i,j,f,x,y,w,h){g.drawImage(kit,(j*4+f)*40,i*36,40,36,x,y,w,h);}
function person(g,name,dir,x,y){const p=atlas.frames[name+'-idle-'+dir+'-0'];g.drawImage(people,p.x,p.y,48,56,x-24,y-49,48,56);}
variants.forEach(([name,note],i)=>{
 const card=document.createElement('article');document.querySelector('.grid').append(card);
 card.id='design-'+String.fromCharCode(97+i);
 card.innerHTML='<section><h2>'+String.fromCharCode(65+i)+' · '+name+'</h2><p>'+note+'</p></section><aside></aside><div class="scene"></div><footer>Garden scale · Labib, kitten, Shontu &amp; Mehezad</footer>';
 poses.forEach((label,j)=>{
  const fig=document.createElement('figure');card.querySelector('aside').append(fig);
  const g=canvas(fig,40,36);const cap=document.createElement('figcaption');cap.textContent=label;fig.append(cap);
  const draw=f=>{g.clearRect(0,0,40,36);kitten(g,i,j,f,0,0,40,36);};draw(0);if(j===4)drawings.push(frame=>draw(frame%4));
 });
 const g=canvas(card.querySelector('.scene'),196,64);
 drawings.push(frame=>{
  g.drawImage(grass,570,320,196,64,0,0,196,64);
  person(g,'labib','se',46,49);person(g,'mehezad','sw',153,49);
  g.drawImage(cat,4*48,0,48,56,94,8,41,48);
  const near=Math.min(frame,15,31-frame);
  kitten(g,i,near>=14?3:4,frame%4,58+near*2,37,20,18);
 });
});
if(location.hash)document.getElementById(location.hash.slice(1))?.scrollIntoView();
let f=0;const still=matchMedia('(prefers-reduced-motion: reduce)');
function paint(){drawings.forEach(draw=>draw(still.matches?0:f));f=(f+1)%32;}
paint();let timer=setInterval(()=>{if(!document.hidden&&!still.matches)paint();},170);
window.addEventListener('pagehide',()=>clearInterval(timer),{once:true});
