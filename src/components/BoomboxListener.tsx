import {useEffect,useRef,useState} from 'react';
import {attachBoomboxFade} from '../audio/boomboxFade';
import {rpc,supabase} from '../lib/api';

type ListeningSnapshot={path:string;title:string;playing:boolean;position_ms:number;duration_ms:number};
type Target=ListeningSnapshot&{received:number;halfTrip:number};

function positionAt(snapshot:Target,now=performance.now()){
 const elapsed=snapshot.playing?Math.max(0,now-snapshot.received)+snapshot.halfTrip:0;
 return Math.min(snapshot.duration_ms, snapshot.position_ms+elapsed)/1000;
}

export default function BoomboxListener({dedicationId,pulse,onPlaying}:{
 dedicationId:string;pulse:string;onPlaying:(playing:boolean)=>void;
}){
 const [status,setStatus]=useState<'loading'|'ready'|'joined'|'unavailable'>('loading');
 const [title,setTitle]=useState(''),[paused,setPaused]=useState(false);
 const actions=useRef({toggle:()=>{},refresh:()=>{}});
 useEffect(()=>{
  const player=new Audio();
  player.preload='metadata';
  let alive=true,joined=false,starting=false,ready=false,playRequest=0,readRequest=0;
  let sourcePath='',target:Target|null=null;
  const stop=()=>{playRequest++;starting=false;player.pause();onPlaying(false);};
  const leave=()=>{joined=false;stop();setStatus(ready?'ready':'unavailable');};
  const fade=attachBoomboxFade(player,leave);
  function align(force=false){
   if(!target||!ready)return;
   const point=positionAt(target);
   if(force||Math.abs(player.currentTime-point)>.45)player.currentTime=point;
  }
  function follow(force=false){
   if(!alive||!joined||!target||!ready||!navigator.onLine)return;
   align(force);
   if(!target.playing||positionAt(target)>=target.duration_ms/1000){stop();return;}
   if(starting||!player.paused)return;
   const request=++playRequest;
   starting=true;
   void fade.play().then(()=>{
    if(request===playRequest)starting=false;
   }).catch(()=>{if(alive&&request===playRequest)leave();});
  }
  async function refresh(){
   if(!alive||!supabase)return;
   const request=++readRequest,started=performance.now();
   try{
    const snapshot:ListeningSnapshot|null=await rpc('listen_to_dedication',{p_id:dedicationId});
    if(!alive||request!==readRequest)return;
    if(!snapshot){target=null;stop();return;}
    const received=performance.now();
    target={...snapshot,received,halfTrip:(received-started)/2};
    setTitle(snapshot.title);setPaused(!snapshot.playing);
    follow();
    if(player.src&&sourcePath===snapshot.path)return;
    const {data,error}=await supabase.storage.from('dedications').createSignedUrl(snapshot.path,7200);
    if(!alive||request!==readRequest)return;
    if(error||!data)throw Error('Audio unavailable');
    sourcePath=snapshot.path;ready=false;player.src=data.signedUrl;
   }catch{
    if(alive&&request===readRequest&&!player.src)setStatus('unavailable');
   }
  }
  player.onloadedmetadata=()=>{ready=true;setStatus(joined?'joined':'ready');follow(true);};
  player.onplaying=()=>{
   if(!alive||!joined||!target?.playing){stop();return;}
   align();onPlaying(true);
  };
  player.onpause=()=>onPlaying(false);
  player.onended=()=>onPlaying(false);
  player.onerror=()=>{ready=false;player.removeAttribute('src');leave();};
  actions.current={toggle:()=>{
   if(joined){leave();return;}
   if(!ready){setStatus('loading');void refresh();return;}
   joined=true;setStatus('joined');follow(true);void refresh();
  },refresh:()=>void refresh()};
  const visibility=()=>{
   if(document.visibilityState==='visible'){void refresh();follow(true);}
  };
  const reconnect=()=>void refresh();
  document.addEventListener('visibilitychange',visibility);
  window.addEventListener('online',reconnect);
  window.addEventListener('offline',stop);
  return ()=>{
   alive=false;stop();fade.dispose();actions.current={toggle:()=>{},refresh:()=>{}};
   player.onloadedmetadata=player.onplaying=player.onpause=player.onended=player.onerror=null;
   player.removeAttribute('src');player.load();
   document.removeEventListener('visibilitychange',visibility);
   window.removeEventListener('online',reconnect);window.removeEventListener('offline',stop);
  };
 },[dedicationId,onPlaying]);
 useEffect(()=>actions.current.refresh(),[pulse]);
 return <div className="toast dedication-recovery" role="group" aria-label="Shared boombox">
  <span role="status">{status==='unavailable'?'The dedication is unavailable.':paused?'Mehezad paused the boombox.':title||'The boombox is playing.'}</span>
  <button type="button" disabled={status==='loading'} onClick={()=>actions.current.toggle()}>
   {status==='joined'?'Leave listening':status==='unavailable'?'Try again':'Join listening'}
  </button>
 </div>;
}
