import {useEffect,useRef,useState} from 'react';
import Modal from './Modal';
import {rpc,supabase} from '../lib/api';

export type Song={path:string;title:string};
export function BoomboxForm({close,notify}:{close:()=>void;notify:(s:string)=>void}){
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
 return <Modal title="A song for Mehezad" subtitle="Leave an MP3 for her next sign-in. A new song replaces the waiting one." onClose={()=>{if(!busy)close();}}><form onSubmit={e=>{e.preventDefault();void save();}}><label>MP3 file · up to 25 MB<input type="file" accept="audio/*,.mp3" required disabled={busy} onChange={e=>{const f=e.target.files?.[0]??null;setFile(f);setTitle(f?.name.replace(/\.mp3$/i,'').slice(0,120)??'');}}/></label><label>Song name<input required maxLength={120} value={title} disabled={busy} onChange={e=>setTitle(e.target.value)}/></label>{error&&<p role="alert">{error}</p>}<button className="primary" disabled={busy||!file||!title.trim()}>{busy?'Uploading…':'Leave a song'}</button></form></Modal>;
}

export function BoomboxPlayer({song,close,onPlaying}:{song:Song;close:()=>void;onPlaying:(v:boolean)=>void}){
 const [banner,setBanner]=useState(false),[blocked,setBlocked]=useState(false);
 const finish=useRef(close);finish.current=close;
 const audio=useRef<HTMLAudioElement|null>(null);
 useEffect(()=>{
  let active=true,started=false,bannerTimer=0;
  const player=new Audio();audio.current=player;player.volume=.3;
  player.onplaying=()=>{onPlaying(true);setBlocked(false);setBanner(true);clearTimeout(bannerTimer);bannerTimer=window.setTimeout(()=>setBanner(false),5000);};
  player.onended=player.onerror=()=>finish.current();
  player.onpause=()=>onPlaying(false);
  async function start(){
   if(started||!supabase)return;
   started=true;
   const {data,error}=await supabase.storage.from('dedications').createSignedUrl(song.path,7200);
   if(!active)return;
   if(error||!data){finish.current();return;}
   player.src=data.signedUrl;
   try{await player.play();}catch{if(active)setBlocked(true);}
  }
  window.addEventListener('boombox-seated',start);
  const timer=setTimeout(start,45000);
  return ()=>{active=false;clearTimeout(timer);clearTimeout(bannerTimer);window.removeEventListener('boombox-seated',start);player.onended=player.onerror=player.onplaying=player.onpause=null;player.pause();player.removeAttribute('src');player.load();audio.current=null;onPlaying(false);};
 },[song,onPlaying]);
 if(blocked)return <button className="toast" aria-label={'Play '+song.title} onClick={()=>void audio.current?.play().catch(()=>finish.current())}>{song.title} ▷</button>;
 return banner?<div className="toast" role="status">{song.title}</div>:null;
}
