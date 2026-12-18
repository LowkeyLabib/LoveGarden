import {useCallback,useEffect,useRef,useState} from 'react';
import Modal from './Modal';
import BoomboxHistory from './BoomboxHistory';
import {rpc,supabase} from '../lib/api';
import {attachBoomboxFade} from '../audio/boomboxFade';

type Song={id:string;path:string;title:string};
type Receipt={id:string;token:string;action:'confirm'|'finish'};
const receiptPrefix='lovegarden.dedication-receipt.';
const oldReceiptKey='lovegarden.dedication-started';
const receiptKey=({id,action}:Receipt)=>receiptPrefix+id+'.'+action;

export function useDedication(enabled:boolean){
 const [song,setSong]=useState<Song|null>(null),[attempt,retry]=useState(0);
 const receipts=useRef(new Map<string,Receipt>()),sending=useRef(false);
 const flush=useCallback(async()=>{
  if(sending.current||!navigator.onLine)return;
  sending.current=true;
  try{
   let legacy:string|null=null;
   try{
    legacy=localStorage.getItem(oldReceiptKey);
    for(let i=0;i<localStorage.length;i++){
     const key=localStorage.key(i);
     if(!key?.startsWith(receiptPrefix))continue;
     try{
      const receipt=JSON.parse(localStorage.getItem(key)??'null') as Receipt|null;
      if(receipt&&receipt.id&&receipt.token&&['confirm','finish'].includes(receipt.action))receipts.current.set(key,receipt);
     }catch{/* Ignore a damaged local entry. */}
    }
   }catch{/* In-memory entries still work when local storage is unavailable. */}
   if(legacy){
    try{
     const [token,path]=JSON.parse(legacy);
     await rpc('ack_mp3',{p_token:token,p_path:path});
     if(localStorage.getItem(oldReceiptKey)===legacy)localStorage.removeItem(oldReceiptKey);
    }catch{/* Try again on the next flush. */}
   }
   for(const [key,receipt] of receipts.current){
    try{
     await rpc('dedication_receipt',{p_id:receipt.id,p_token:receipt.token,p_action:receipt.action});
     receipts.current.delete(key);
     try{localStorage.removeItem(key);}catch{/* Already delivered. */}
    }catch{/* Leave this receipt queued for another attempt. */}
   }
  }finally{sending.current=false;}
 },[]);
 const receive=useCallback((receipt:Receipt)=>{
  const key=receiptKey(receipt);
  receipts.current.set(key,receipt);
  try{localStorage.setItem(key,JSON.stringify(receipt));}catch{/* Try delivery from memory. */}
  void flush();
 },[flush]);
 const closeSong=useCallback(()=>{setSong(null);retry(n=>n+1);},[]);
 useEffect(()=>{
  if(!enabled){setSong(null);return;}
  let active=true,timer=0;
  async function offer(){
   try{
    const next:Song|null=await rpc('dedication_offer',{});
    if(active)setSong(next);
   }catch{if(active)timer=window.setTimeout(offer,15000);}
  }
  timer=window.setTimeout(offer,0);
  return ()=>{active=false;clearTimeout(timer);};
 },[enabled,attempt]);
 useEffect(()=>{
  if(!enabled)return;
  const deliver=()=>void flush();
  deliver();
  const timer=window.setInterval(deliver,5000);
  window.addEventListener('online',deliver);
  return ()=>{clearInterval(timer);window.removeEventListener('online',deliver);};
 },[enabled,flush]);
 return {song,closeSong,receive};
}

type Tuned={blob:Blob;url:string};
const mb=(bytes:number)=>(bytes/1048576).toFixed(1)+' MB';
const isMp3=(file:File)=>(/\.mp3$/i.test(file.name)||/^audio\/(mpeg|mp3|x-mp3)$/i.test(file.type))&&file.size>0&&file.size<=25*1024*1024;

export function BoomboxForm({close,notify}:{close:()=>void;notify:(s:string)=>void}){
 const [history,setHistory]=useState(false);
 const [file,setFile]=useState<File|null>(null),[title,setTitle]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 // The song is turned into its radio version on this device before anything is uploaded.
 const [tuning,setTuning]=useState<number|null>(null),[tuned,setTuned]=useState<Tuned|null>(null),[previewing,setPreviewing]=useState(false);
 const uploadRef=useRef<{path:string;stored:boolean}|null>(null);
 const tuneRef=useRef<AbortController|null>(null),previewRef=useRef<{player:HTMLAudioElement;fade:ReturnType<typeof attachBoomboxFade>}|null>(null);
 const stopPreview=useCallback(()=>{
  const preview=previewRef.current;previewRef.current=null;
  if(preview){preview.player.pause();preview.fade.dispose();preview.player.removeAttribute('src');preview.player.load();}
  setPreviewing(false);
 },[]);
 useEffect(()=>()=>{tuneRef.current?.abort();stopPreview();},[stopPreview]);
 useEffect(()=>()=>{if(tuned)URL.revokeObjectURL(tuned.url);},[tuned]);
 async function choose(next:File|null){
  tuneRef.current?.abort();stopPreview();
  uploadRef.current=null;setError('');setTuned(null);setTuning(null);
  setFile(next);setTitle(next?.name.replace(/\.mp3$/i,'').slice(0,120)??'');
  if(!next)return;
  if(!isMp3(next)){setError('Choose an MP3 up to 25 MB.');return;}
  const controller=new AbortController();tuneRef.current=controller;
  setTuning(0);
  try{
   const {tuneSong}=await import('../audio/radio/tuneSong');
   const blob=await tuneSong(next,fraction=>{if(!controller.signal.aborted)setTuning(fraction);},controller.signal);
   if(controller.signal.aborted)return;
   if(blob.size>25*1024*1024)throw Error('The radio version is over 25 MB. Try a shorter song.');
   setTuned({blob,url:URL.createObjectURL(blob)});
  }catch(e){
   if(controller.signal.aborted)return;
   setError((e as {message?:string})?.message??'This song couldn’t be tuned. Try another MP3.');
  }finally{
   if(tuneRef.current===controller){tuneRef.current=null;setTuning(null);}
  }
 }
 function preview(){
  if(previewing||!tuned){stopPreview();return;}
  // Plays at the same level and with the same fades Mehezad will hear.
  const player=new Audio(tuned.url),fade=attachBoomboxFade(player);
  previewRef.current={player,fade};
  player.addEventListener('ended',stopPreview,{once:true});
  setPreviewing(true);
  void fade.play()?.catch(()=>stopPreview());
 }
 async function save(){
  if(!file||!tuned||!supabase||busy)return;
  stopPreview();setError('');setBusy(true);
  try{
   const upload=uploadRef.current??={path:crypto.randomUUID()+'.mp3',stored:false};
   if(!upload.stored){
    const {error}=await supabase.storage.from('dedications').upload(upload.path,await tuned.blob.arrayBuffer(),{contentType:'audio/mpeg',upsert:false});
    if(error){
     // A prior upload may have succeeded even though its response was lost.
     const existing=await supabase.storage.from('dedications').exists(upload.path);
     if(!existing.data)throw error;
    }
    upload.stored=true;
   }
   await rpc('queue_mp3',{p_path:upload.path,p_title:title.trim()});
   notify('Your song is ready for Mehezad’s next sign-in.');close();
  }catch(e){
   const message=(e as {message?:string})?.message??'Upload failed. Please try again.';
   if(message==='Upload missing')uploadRef.current=null;
   setError(message);
  }finally{setBusy(false);}
 }
 const working=busy||tuning!==null;
 return <Modal title="A song for Mehezad" subtitle={history?"See when Mehezad’s boombox started each song.":"Leave an MP3 for her next sign-in. It’s tuned into an old radio sound first. A new song replaces the waiting one."} onClose={()=>{if(!busy)close();}}>
 <div className="collection-tabs" role="group" aria-label="Boombox"><button aria-pressed={!history} className={!history?'selected':''} disabled={working} onClick={()=>{stopPreview();setHistory(false);}}>Leave a song</button><button aria-pressed={history} className={history?'selected':''} disabled={working} onClick={()=>{stopPreview();setHistory(true);}}>History</button></div>
 {history&&<BoomboxHistory/>}
 <div hidden={history}><form onSubmit={e=>{e.preventDefault();void save();}}><label>MP3 file · up to 25 MB<input type="file" accept="audio/*,.mp3" required disabled={busy} onChange={e=>void choose(e.target.files?.[0]??null)}/></label>
 {tuning!==null&&<p role="status">Tuning the radio… {Math.round(tuning*100)}%</p>}
 {tuned&&<p role="status">Radio version ready · {mb(tuned.blob.size)} <button type="button" className="secondary" disabled={busy} aria-pressed={previewing} onClick={preview}>{previewing?'Stop preview':'Preview'}</button></p>}
 <label>Song name<input required maxLength={120} value={title} disabled={busy} onChange={e=>setTitle(e.target.value)}/></label>{error&&<p role="alert">{error}</p>}<button className="primary" disabled={working||!file||!tuned||!title.trim()}>{busy?'Uploading…':tuning!==null?'Tuning the radio…':'Leave a song'}</button></form></div></Modal>;
}

export function BoomboxPlayer({song,close,onPlaying,receive,notify}:{song:Song;close:()=>void;onPlaying:(v:boolean)=>void;receive:(receipt:Receipt)=>void;notify:(message:string)=>void}){
 const [status,setStatus]=useState<'waiting'|'playing'|'interrupted'>('waiting');
 const actions=useRef({resume:()=>{},dismiss:()=>{}});
 useEffect(()=>{
  const token=crypto.randomUUID(),player=new Audio();
  let active=true,preparing=false,authorized=false,heard=false,attempting=false,needsSource=false,request=0,position=0;
  let attemptTimer=0,bannerTimer=0,keepTimer=0,sceneTimer=0,sequence=0;
  let scenePlaying=false;
  const publish=(playing:boolean)=>{
   scenePlaying=playing;
   if(!active||!heard||!Number.isFinite(player.duration)||player.duration<=0)return;
   const duration=Math.round(player.duration*1000);
   const position=Math.max(0,Math.min(duration,Math.round(player.currentTime*1000)));
   void rpc('publish_boombox_scene',{p_id:song.id,p_token:token,p_sequence:++sequence,p_playing:playing,
    p_position_ms:position,p_duration_ms:duration}).catch(()=>{/* The next sample retries with its current position. */});
  };
  const refreshScene=()=>publish(scenePlaying);
  window.addEventListener('online',refreshScene);
  document.addEventListener('visibilitychange',refreshScene);
  const clearAttempt=()=>clearTimeout(attemptTimer);
  const finish=(message?:string)=>{
   if(!active)return;
   if(heard)publish(false);
   active=false;clearAttempt();clearTimeout(bannerTimer);
   player.pause();onPlaying(false);
   if(authorized)receive({id:song.id,token,action:'finish'});
   if(message)notify(message);
   close();
  };
  const interrupt=()=>{
   if(!active||player.ended)return;
   attempting=false;request++;clearAttempt();clearTimeout(bannerTimer);
   position=Math.max(position,player.currentTime);
   player.pause();onPlaying(false);publish(false);setStatus('interrupted');
  };
  const fade=attachBoomboxFade(player,interrupt);
  const watch=()=>{
   clearAttempt();attemptTimer=window.setTimeout(interrupt,10000);
  };
  const keep=()=>void rpc('dedication_receipt',{p_id:song.id,p_token:token,p_action:'keep'}).catch(()=>{});
  const showTitle=()=>{
   if(!active||!scenePlaying||player.paused||player.ended||document.visibilityState!=='visible')return;
   setStatus('playing');
   clearTimeout(bannerTimer);
   bannerTimer=window.setTimeout(()=>setStatus(s=>s==='playing'?'waiting':s),5000);
  };
  player.onplaying=()=>{
   if(!active||!attempting){player.pause();return;}
   const wasPlaying=scenePlaying,first=!heard;
   clearAttempt();onPlaying(true);
   if(first){
    heard=true;
    receive({id:song.id,token,action:'confirm'});
    keepTimer=window.setInterval(keep,30*60*1000);
    sceneTimer=window.setInterval(refreshScene,10000);
   }
   publish(true);
   if(first)showTitle();
   else if(!wasPlaying)setStatus('waiting');
  };
  player.ontimeupdate=()=>{if(!player.paused)position=player.currentTime;};
  player.onended=()=>finish();
  player.onerror=()=>{
   if(player.error?.code===MediaError.MEDIA_ERR_NETWORK||!navigator.onLine){needsSource=true;interrupt();}
   else finish('This dedication couldn’t be played.');
  };
  player.onpause=()=>{if(attempting&&player.paused&&!player.ended)interrupt();};
  player.onwaiting=()=>{if(authorized&&!player.paused){watch();if(scenePlaying)publish(false);}};
  function play(){
   attempting=true;
   const current=++request;
   watch();
   try{
    if(player.currentTime<position)player.currentTime=position;
    void fade.play().catch(()=>{if(active&&request===current)interrupt();});
   }catch{finish('This dedication couldn’t be played.');}
  }
  async function prepare(){
   if(!supabase||preparing||!active||(authorized&&!needsSource))return;
   preparing=true;
   try{
    const url=await supabase.storage.from('dedications').createSignedUrl(song.path,7200);
    if(!active)return;
    if(url.error||!url.data)throw Error('Audio unavailable');
    if(!authorized){
     const granted=await rpc('authorize_dedication',{p_id:song.id,p_token:token});
     if(!active)return;
     if(!granted){finish();return;}
     authorized=true;
    }
    needsSource=false;player.src=url.data.signedUrl;play();
   }catch{if(active)setStatus('interrupted');}finally{preparing=false;}
  }
  actions.current={resume:()=>{if(authorized&&!needsSource)play();else void prepare();},dismiss:()=>finish()};
  window.addEventListener('boombox-seated',prepare,{once:true});
  window.addEventListener('boombox-show-title',showTitle);
  const timer=window.setTimeout(prepare,45000);
  return ()=>{
   active=false;clearTimeout(timer);clearAttempt();clearTimeout(bannerTimer);clearInterval(keepTimer);clearInterval(sceneTimer);
   window.removeEventListener('online',refreshScene);document.removeEventListener('visibilitychange',refreshScene);
   window.removeEventListener('boombox-seated',prepare);
   window.removeEventListener('boombox-show-title',showTitle);
   player.onended=player.onerror=player.onplaying=player.onpause=player.ontimeupdate=player.onwaiting=null;
   player.pause();fade.dispose();player.removeAttribute('src');player.load();onPlaying(false);
  };
 },[song,close,onPlaying,receive,notify]);
 if(status==='interrupted')return <div className="toast dedication-recovery" role="group" aria-label={song.title+' playback interrupted'}>
  <span role="status">{song.title} · Playback interrupted</span>
  <button type="button" onClick={()=>actions.current.resume()}>Resume</button>
  <button type="button" onClick={()=>actions.current.dismiss()}>Dismiss</button>
 </div>;
 return status==='playing'?<div className="toast" role="status">{song.title}</div>:null;
}
