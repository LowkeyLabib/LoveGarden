import {useCallback,useEffect,useRef,useState} from 'react';
import Modal from './Modal';
import BoomboxHistory from './BoomboxHistory';
import {rpc,supabase} from '../lib/api';
import {attachBoomboxFade} from '../audio/boomboxFade';

type Song={path:string;title:string;token:string};
type Reservation=Omit<Song,'token'>|{retry_ms:number}|null;
const receiptKey='lovegarden.dedication-started';
async function acknowledge(token:string,path:string){
 await rpc('ack_mp3',{p_token:token,p_path:path});
 try{if(localStorage.getItem(receiptKey)===JSON.stringify([token,path]))localStorage.removeItem(receiptKey);}catch{/* Storage is optional. */}
}
export function useDedication(enabled:boolean){
 const [song,setSong]=useState<Song|null>(null);
 const [attempt,retry]=useState(0);
 const closeSong=useCallback(()=>{setSong(null);retry(n=>n+1);},[]);
 useEffect(()=>{
  if(!enabled){setSong(null);return;}
  const token=crypto.randomUUID();
  let active=true,timer=0;
  async function reserve(){
   if(!active)return;
   try{
    let pending:string|null=null;
    try{pending=localStorage.getItem(receiptKey);}catch{/* Storage is optional. */}
    if(pending){const [id,path]=JSON.parse(pending);await acknowledge(id,path);}
    if(!active)return;
    const result:Reservation=await rpc('reserve_mp3',{p_token:token});
    if(!active||!result)return;
    if('retry_ms' in result){timer=window.setTimeout(reserve,Math.max(1000,result.retry_ms));return;}
    setSong({...result,token});
   }catch{if(active)timer=window.setTimeout(reserve,15000);}
  }
  timer=window.setTimeout(reserve,0);
  return ()=>{active=false;clearTimeout(timer);};
 },[enabled,attempt]);
 return {song,closeSong};
}
export function BoomboxForm({close,notify}:{close:()=>void;notify:(s:string)=>void}){
 const [history,setHistory]=useState(false);
 const [file,setFile]=useState<File|null>(null),[title,setTitle]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function save(){
  if(!file||!supabase||busy)return;
  setError('');setBusy(true);
  try{
   if((!/\.mp3$/i.test(file.name)&&!/^audio\/(mpeg|mp3|x-mp3)$/i.test(file.type))||file.size>25*1024*1024||!file.size)throw Error('Choose an MP3 up to 25 MB.');
   const path=crypto.randomUUID()+'.mp3';
   const upload=await supabase.storage.from('dedications').upload(path,await file.arrayBuffer(),{contentType:'audio/mpeg'});
   if(upload.error)throw upload.error;
   await rpc('queue_mp3',{p_path:path,p_title:title.trim()});
   notify('Your song is ready for Mehezad’s next sign-in.');close();
  }catch(e){setError(e instanceof Error?e.message:'Upload failed. Please try again.');}finally{setBusy(false);}
 }
 return <Modal title="A song for Mehezad" subtitle={history?"See when Mehezad’s boombox started each song.":"Leave an MP3 for her next sign-in. A new song replaces the waiting one."} onClose={()=>{if(!busy)close();}}>
 <div className="collection-tabs" role="group" aria-label="Boombox"><button aria-pressed={!history} className={!history?'selected':''} disabled={busy} onClick={()=>setHistory(false)}>Leave a song</button><button aria-pressed={history} className={history?'selected':''} disabled={busy} onClick={()=>setHistory(true)}>History</button></div>
 {history&&<BoomboxHistory/>}
 <div hidden={history}><form onSubmit={e=>{e.preventDefault();void save();}}><label>MP3 file · up to 25 MB<input type="file" accept="audio/*,.mp3" required disabled={busy} onChange={e=>{const f=e.target.files?.[0]??null;setFile(f);setTitle(f?.name.replace(/\.mp3$/i,'').slice(0,120)??'');}}/></label><label>Song name<input required maxLength={120} value={title} disabled={busy} onChange={e=>setTitle(e.target.value)}/></label>{error&&<p role="alert">{error}</p>}<button className="primary" disabled={busy||!file||!title.trim()}>{busy?'Uploading…':'Leave a song'}</button></form></div></Modal>;
}


export function BoomboxPlayer({song,close,onPlaying}:{song:Song;close:()=>void;onPlaying:(v:boolean)=>void}){
 const [banner,setBanner]=useState(false),[blocked,setBlocked]=useState(false);
 const retry=useRef<()=>void>(()=>{});
 useEffect(()=>{
  let active=true,preparing=false,played=false,validUntil=0,bannerTimer=0,attemptTimer=0,ackTimer=0;
  const player=new Audio(),fade=attachBoomboxFade(player);
  async function confirm(){
   try{await acknowledge(song.token,song.path);}
   catch{if(active)ackTimer=window.setTimeout(confirm,5000);}
  }
  player.onplaying=()=>{
   if(!active)return;
   clearTimeout(attemptTimer);
   if(!played&&performance.now()>validUntil){player.pause();setBlocked(true);return;}
   onPlaying(true);setBlocked(false);
   if(played)return;
   played=true;
   try{localStorage.setItem(receiptKey,JSON.stringify([song.token,song.path]));}catch{/* Retry in memory. */}
   void confirm();setBanner(true);bannerTimer=window.setTimeout(()=>setBanner(false),5000);
  };
  player.onended=close;
  player.onerror=()=>{onPlaying(false);if(played)close();else setBlocked(true);};
  player.onpause=()=>onPlaying(false);
  function play(){
   clearTimeout(attemptTimer);
   attemptTimer=window.setTimeout(()=>{if(!played){player.pause();setBlocked(true);}},10000);
   void fade.play().catch(()=>{if(active)setBlocked(true);});
  }
  async function prepare(){
   if(!supabase||preparing||played||!active)return;
   preparing=true;
   try{
    const url=await supabase.storage.from('dedications').createSignedUrl(song.path,7200);
    if(url.error||!url.data)throw Error('Audio unavailable');
    if(!active)return;
    const leaseStart=performance.now();
    const pick:Reservation=await rpc('reserve_mp3',{p_token:song.token});
    if(!active)return;
    if(!pick||!('path' in pick)||pick.path!==song.path){close();return;}
    validUntil=leaseStart+60000;
    player.src=url.data.signedUrl;play();
   }catch{if(active)setBlocked(true);}finally{preparing=false;}
  }
  retry.current=()=>{if(!player.error&&player.src&&performance.now()+10000<validUntil)play();else void prepare();};
  window.addEventListener('boombox-seated',prepare,{once:true});
  const timer=window.setTimeout(()=>{if(!player.src)void prepare();},45000);
  return ()=>{active=false;clearTimeout(timer);clearTimeout(attemptTimer);clearTimeout(bannerTimer);clearTimeout(ackTimer);
   window.removeEventListener('boombox-seated',prepare);player.onended=player.onerror=player.onplaying=player.onpause=null;
   player.pause();fade.dispose();player.removeAttribute('src');player.load();onPlaying(false);};
 },[song,close,onPlaying]);
 if(blocked)return <button className="toast" aria-label={'Play '+song.title} onClick={()=>retry.current()}>{song.title} ▷</button>;
 return banner?<div className="toast" role="status">{song.title}</div>:null;
}
