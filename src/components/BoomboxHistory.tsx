import {useCallback,useEffect,useRef,useState} from 'react';
import {rpc} from '../lib/api';

type Entry={id:number|null;title:string;queued_at:string;played_at:string|null;status:'queued'|'played'|'replaced'|'unconfirmed'};
const labels={queued:'Queued',played:'Playback started',replaced:'Replaced',unconfirmed:'Playback unconfirmed'};
const date=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});
const pageSize=25;

export default function BoomboxHistory(){
 const [entries,setEntries]=useState<Entry[]>([]),[busy,setBusy]=useState(true),[error,setError]=useState(false),[more,setMore]=useState(false);
 const request=useRef(0);
 const load=useCallback(async(before:number|null)=>{
  const current=++request.current;
  setBusy(true);setError(false);
  try{
   const rows:Entry[]=await rpc('boombox_history_page',{p_before:before});
   if(current!==request.current)return;
   setMore(rows.length>pageSize);
   setEntries(previous=>[...(before===null?[]:previous),...rows.slice(0,pageSize)]);
  }catch{if(current===request.current)setError(true);}
  finally{if(current===request.current)setBusy(false);}
 },[]);
 useEffect(()=>{void load(null);return()=>{request.current++;};},[load]);
 return <section aria-label="Boombox history" aria-busy={busy}>
  <div className="history-heading"><h3>Song history</h3><button className="text-button" disabled={busy} onClick={()=>void load(null)}>Refresh</button></div>
  {error&&<p role="alert">Song history couldn’t load. Refresh to try again.</p>}
  {busy&&<p role="status">Loading songs…</p>}
  {!busy&&!error&&!entries.length&&<p>Your queued songs will appear here.</p>}
  <ul className="dedication-list">{entries.map(e=><li key={e.id??'queued'}>
   <div><strong>{e.title}</strong><span>{labels[e.status]}</span></div>
   <small>Queued {date.format(new Date(e.queued_at))}</small>
   {e.played_at&&<small>Playback confirmed {date.format(new Date(e.played_at))}</small>}
  </li>)}</ul>
  {more&&<button className="secondary full" disabled={busy} onClick={()=>void load(entries[entries.length-1].id)}>Show older songs</button>}
 </section>;
}
