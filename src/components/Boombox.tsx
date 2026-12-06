import {useEffect,useRef,useState} from 'react';
import Modal from './Modal';
import {rpc} from '../lib/api';

export function BoomboxForm({close,notify}:{close:()=>void;notify:(s:string)=>void}){
 const [link,setLink]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function save(){
  setError('');setBusy(true);
  try{
   const url=new URL(link.trim());
   const host=url.hostname.replace(/^(www\.|m\.)/,'');
   const id=host==='youtu.be'?url.pathname.slice(1):host==='youtube.com'?(url.searchParams.get('v')||url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)$/)?.[1]):null;
   if(!id||!/^[-\w]{11}$/.test(id))throw Error('Enter a YouTube video link.');
   await rpc('queue_boombox',{p_video:id});notify('Your song is ready for Mehezad’s next sign-in.');close();
  }catch(e){setError(e instanceof Error?e.message:'Could not save the song. Please try again.');}finally{setBusy(false);}
 }
 return <Modal title="A song for Mehezad" subtitle="Choose one song for her next sign-in. A new choice replaces the waiting song." onClose={close}><form onSubmit={e=>{e.preventDefault();void save();}}><label>YouTube link<input type="url" required value={link} onChange={e=>setLink(e.target.value)}/></label>{error&&<p role="alert">{error}</p>}<button className="primary" disabled={busy}>Leave a song</button></form></Modal>;
}

type Player={setVolume:(volume:number)=>void;playVideo:()=>void;destroy:()=>void};
type Options={videoId:string;playerVars:Record<string,string|number>;events:{onReady:(e:{target:Player})=>void;onStateChange:(e:{data:number})=>void;onError:()=>void}};
type Youtube={Player:new(el:HTMLElement,options:Options)=>Player};
const yt=window as Window&{YT?:Youtube;onYouTubeIframeAPIReady?:()=>void};
let api:Promise<Youtube>|undefined;
function loadPlayer(){
 if(yt.YT?.Player)return Promise.resolve(yt.YT);
 return api??=new Promise<Youtube>((resolve,reject)=>{
  const script=document.createElement('script');
  script.src='https://www.youtube.com/iframe_api';
  yt.onYouTubeIframeAPIReady=()=>{if(yt.YT)resolve(yt.YT);};
  script.onerror=()=>{api=undefined;script.remove();reject(Error());};
  document.head.appendChild(script);
 });
}
export function BoomboxPlayer({video,close}:{video:string;close:()=>void}){
 const [seated,setSeated]=useState(false),[error,setError]=useState(false);
 const host=useRef<HTMLDivElement>(null),finish=useRef(close);
 finish.current=close;
 useEffect(()=>{
  const arrive=()=>setSeated(true);
  window.addEventListener('boombox-seated',arrive);
  const fallback=setTimeout(arrive,45000);
  return ()=>{clearTimeout(fallback);window.removeEventListener('boombox-seated',arrive);};
 },[]);
 useEffect(()=>{
  if(!seated||!host.current)return;
  let active=true,player:Player|undefined;
  const element=document.createElement('iframe');
  element.title='Labib’s boombox dedication';
  element.referrerPolicy='strict-origin-when-cross-origin';
  element.allow='autoplay; encrypted-media';
  element.src='https://www.youtube.com/embed/'+encodeURIComponent(video)+'?enablejsapi=1&playsinline=1&origin='+encodeURIComponent(location.origin);
  host.current.appendChild(element);
  void loadPlayer().then(YT=>{
   if(!active)return;
   player=new YT.Player(element,{videoId:video,playerVars:{playsinline:1,origin:location.origin,rel:0},events:{
    onReady:({target})=>{if(active){target.setVolume(30);target.playVideo();}},
    onStateChange:({data})=>{if(active&&data===0)finish.current();},
    onError:()=>{if(active)setError(true);}
   }});
  }).catch(()=>{if(active)setError(true);});
  return ()=>{active=false;player?.destroy();element.remove();};
 },[seated,video]);
 return seated?<aside aria-label="Labib’s boombox" style={{position:'fixed',bottom:12,right:12,zIndex:8,background:'#fff4df',padding:8,borderRadius:10,maxWidth:'94vw'}}><div>Labib’s song for you <button aria-label="Close boombox" onClick={close}>×</button></div>{error&&<p>Playback unavailable. <button onClick={close}>Return to garden music</button></p>}<div className="boombox-video" ref={host}/></aside>:null;
}
