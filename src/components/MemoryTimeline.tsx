import {useState} from 'react';
import {Flower,Icon,ItemPicture} from './Art';
import {Empty,giftNames,titleCase} from './Forms';
import type {Seed,Gift} from '../lib/types';

const collectedDate=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});
type Filter='All'|'Flowers'|'Gifts';
type Props={blooms:Seed[];gifts:Gift[];member:boolean;onOpen:(id:string,kind:'flower'|'gift',name:string,created:string,watered?:string|null,opened?:string|null)=>void};
export default function MemoryTimeline({blooms,gifts,member,onOpen}:Props){
 const [filter,setFilter]=useState<Filter>('All');
 const timeline=[
  ...blooms.map(s=>({id:s.id,kind:'flower' as const,type:s.flower_type,name:titleCase(s.flower_type)+', with love',created:s.planted_at,watered:s.watered_at,opened:s.opened_at})),
  ...gifts.map(g=>({id:g.id,kind:'gift' as const,type:g.kind,name:giftNames[g.kind],created:g.created_at,watered:null,opened:g.claimed_at}))
 ].sort((a,b)=>Number(!b.opened)-Number(!a.opened)||Date.parse(b.opened??b.created)-Date.parse(a.opened??a.created)||a.id.localeCompare(b.id));
 const visible=timeline.filter(m=>filter==='All'||(filter==='Flowers'?m.kind==='flower':m.kind==='gift'));
 return <><div className="collection-tabs" role="group" aria-label="Filter memories">{(['All','Flowers','Gifts'] as const).map(f=><button key={f} aria-pressed={filter===f} className={filter===f?'selected':''} onClick={()=>setFilter(f)}>{f}</button>)}</div>
 {visible.length?<div className="memory-grid">{visible.map(m=><button className="collection-card" key={m.kind+m.id} onClick={()=>onOpen(m.id,m.kind,m.name,m.created,m.watered,m.opened)}>
 {m.kind==='flower'?<svg viewBox="-60 -110 120 140" aria-hidden="true"><Flower type={m.type}/></svg>:<ItemPicture kind={m.type} gift/>}
 <h3>{m.name}</h3><span>{m.opened?'Collected '+collectedDate.format(new Date(m.opened)):'Ready to open'}</span><small>{member?'Open this memory':'A private memory'}</small></button>)}</div>:
 <Empty icon="book" title={timeline.length?'No '+filter.toLowerCase()+' collected yet':'The first page is still waiting'} text="Bloomed flowers and discovered surprises will find a forever home here."/>}
 {!member&&<p className="privacy-note"><Icon name="lock" size={15}/>Private memories are only available to Labib and Mehezad.</p>}</>;
}
