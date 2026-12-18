// Dev-only page script for radio-preview.html: tune a local MP3 and listen, no sign-in needed.
import {tuneSong} from '../audio/radio/tuneSong';
import {attachBoomboxFade} from '../audio/boomboxFade';

const $=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const input=$<HTMLInputElement>('file'),status=$('status'),play=$<HTMLButtonElement>('play'),original=$<HTMLButtonElement>('original'),download=$<HTMLAnchorElement>('download');
let stop=()=>{};
function listen(url:string,button:HTMLButtonElement,label:string){
 stop();
 const player=new Audio(url),fade=attachBoomboxFade(player);
 button.textContent='Stop';
 stop=()=>{player.pause();fade.dispose();button.textContent=label;stop=()=>{};};
 player.addEventListener('ended',()=>stop(),{once:true});
 void fade.play();
}
input.addEventListener('change',async()=>{
 const file=input.files?.[0];stop();play.hidden=original.hidden=download.hidden=true;
 if(!file)return;
 const started=performance.now();
 try{
  const blob=await tuneSong(file,f=>{status.textContent=`Tuning the radio… ${Math.round(f*100)}%`;});
  const seconds=((performance.now()-started)/1000).toFixed(1);
  status.textContent=`Radio version ready in ${seconds} s · ${(blob.size/1048576).toFixed(1)} MB (original ${(file.size/1048576).toFixed(1)} MB)`;
  const url=URL.createObjectURL(blob),source=URL.createObjectURL(file);
  download.href=url;download.download=file.name.replace(/\.mp3$/i,'')+' (radio).mp3';
  play.hidden=original.hidden=download.hidden=false;
  play.onclick=()=>play.textContent==='Stop'?stop():listen(url,play,'Play like Mehezad hears it');
  original.onclick=()=>original.textContent==='Stop'?stop():listen(source,original,'Play the original');
 }catch(error){status.textContent=String(error instanceof Error?error.message:error);}
});
