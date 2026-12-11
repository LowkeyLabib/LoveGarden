import {useEffect,useRef,useState} from 'react';
import {GardenAudio,parsePreferences,type AudioPreferences,type AudioStatus} from './GardenAudio';
import type {MusicMode} from './playlists';
const storageKey='lovegarden.audio.v1';
export function useGardenAudio(mode:MusicMode,paused:boolean,hidden=false){
 const night=mode==='night'||mode==='angry';
 const [preferences,setPreferences]=useState<AudioPreferences>(()=>{try{return parsePreferences(localStorage.getItem(storageKey));}catch{return parsePreferences(null);}});
 const [status,setStatus]=useState<AudioStatus>('idle');
 const controller=useRef<GardenAudio|null>(null);
 const latest=useRef({mode,night,paused,hidden,...preferences});latest.current={mode,night,paused,hidden,...preferences};
 const wantsPlayback=!hidden&&(paused||(!preferences.muted&&preferences.volume>0));
 useEffect(()=>{
  const session=(navigator as Navigator & {audioSession?:{type:string}}).audioSession;
  if(!session||!wantsPlayback||session.type!=='auto')return;
  try{session.type='playback';}catch{return;}
  return ()=>{if(session.type==='playback')session.type='auto';};
 },[wantsPlayback]);
 useEffect(()=>{
  const audio=new GardenAudio({...latest.current,visible:!latest.current.hidden&&document.visibilityState==='visible'},setStatus);controller.current=audio;
  const gesture=()=>audio.unlock();
  const visibility=()=>audio.setOptions({...latest.current,visible:!latest.current.hidden&&document.visibilityState==='visible'});
  const hide=()=>audio.setOptions({...latest.current,visible:false});
  // A touch becomes an activation on release. Capture it before garden gestures consume it.
  const gestures=['pointerdown','pointerup','touchend','keydown','click'];
  for(const event of gestures)document.addEventListener(event,gesture,{capture:true,passive:true});
  document.addEventListener('visibilitychange',visibility);window.addEventListener('pagehide',hide);window.addEventListener('pageshow',visibility);
  audio.start();
  return()=>{controller.current=null;for(const event of gestures)document.removeEventListener(event,gesture,true);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',hide);window.removeEventListener('pageshow',visibility);audio.dispose();};
 },[]);
 useEffect(()=>{controller.current?.setOptions({...preferences,mode,night,paused,visible:!hidden&&document.visibilityState==='visible'});try{localStorage.setItem(storageKey,JSON.stringify(preferences));}catch{/* Storage can be unavailable in private browsing. */}},[preferences,mode,night,paused,hidden]);
 return {preferences,status,mode,night,paused,setPreferences,chime:()=>controller.current?.chime(),retry:()=>controller.current?.retry()};
}
export type GardenAudioControls=ReturnType<typeof useGardenAudio>;
