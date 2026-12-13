import {useEffect,useRef,useState} from 'react';

type PlaybackUpdate={isPaused:boolean;isBuffering:boolean;duration:number;position:number};
type Controller={
 addListener(event:'playback_started'|'ready',callback:()=>void):void;
 addListener(event:'playback_update',callback:(event:{data:PlaybackUpdate})=>void):void;
 pause():void;
 destroy():void;
};
type IFrameApi={createController:(element:HTMLElement,options:{url:string;width:string;height:number},created:(controller:Controller)=>void)=>void};
type SpotifyWindow=Window&{onSpotifyIframeApiReady?:(api:IFrameApi)=>void};
let pendingApi:Promise<IFrameApi>|undefined;

function spotifyApi(){
 if(pendingApi)return pendingApi;
 pendingApi=new Promise<IFrameApi>((resolve,reject)=>{
  const target=window as SpotifyWindow;
  const script=document.createElement('script');
  script.src='https://open.spotify.com/embed/iframe-api/v1';
  script.async=true;
  const failed=()=>{
   clearTimeout(timer);delete target.onSpotifyIframeApiReady;script.remove();
   pendingApi=undefined;reject(Error('Spotify player unavailable'));
  };
  const timer=window.setTimeout(failed,12000);
  target.onSpotifyIframeApiReady=api=>{clearTimeout(timer);delete target.onSpotifyIframeApiReady;resolve(api);};
  script.onerror=failed;
  document.head.appendChild(script);
 });
 return pendingApi;
}

export function spotifyIsPlaying(update:PlaybackUpdate,wasPlaying:boolean){
 if(update.isPaused||update.duration>0&&update.position>=update.duration)return false;
 return wasPlaying||(!update.isBuffering&&update.position>0);
}

export default function SpotifyMemoryPlayer({url,blocked,onPlaying}:{url:string;blocked:boolean;onPlaying:(playing:boolean)=>void}){
 const host=useRef<HTMLDivElement>(null),controller=useRef<Controller|null>(null),priority=useRef(blocked);
 const [unavailable,setUnavailable]=useState(false);
 priority.current=blocked;
 useEffect(()=>{
  if(!blocked)return;
  controller.current?.pause();
  onPlaying(false);
 },[blocked,onPlaying]);
 useEffect(()=>{
  const wrapper=host.current!;
  let active=true,playing=false;
  const slot=document.createElement('div');
  wrapper.appendChild(slot);
  setUnavailable(false);
  const update=(isPlaying:boolean)=>{
   if(!active)return;
   if(isPlaying&&priority.current){controller.current?.pause();isPlaying=false;}
   playing=isPlaying;onPlaying(isPlaying);
  };
  void spotifyApi().then(api=>{
   if(!active)return;
   api.createController(slot,{url,width:'100%',height:152},embed=>{
    if(!active){embed.destroy();return;}
    controller.current=embed;
    embed.addListener('playback_started',()=>update(true));
    embed.addListener('playback_update',({data})=>update(spotifyIsPlaying(data,playing)));
    embed.addListener('ready',()=>wrapper.querySelector('iframe')?.setAttribute('title','Our song on Spotify'));
   });
  }).catch(()=>{if(active)setUnavailable(true);});
  return ()=>{
   active=false;controller.current?.destroy();controller.current=null;wrapper.replaceChildren();onPlaying(false);
  };
 },[url,onPlaying]);
 return <div className="spotify">
  <div ref={host} inert={blocked}/>
  {blocked&&<p role="status">Spotify is paused while the boombox plays.</p>}
  {unavailable&&<p role="status">The Spotify player is unavailable here.</p>}
  <a href={url} target="_blank" rel="noreferrer">Open in Spotify ↗</a>
 </div>;
}
