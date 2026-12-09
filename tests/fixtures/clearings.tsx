import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import Garden from '../../src/components/Garden';
import type {GardenState} from '../../src/lib/types';
import '../../src/styles.css';
import '../../src/game.css';

const now=Date.now();
const catalog=[
 {id:'cat-house',name:'Moon Nook Cat House',placement_size:2,price:180},
 {id:'flower-cart',name:'Flower Cart',placement_size:1,price:80}
].map(item=>({...item,category:'DECORATION' as const,description:''}));
const inventory=catalog.map(c=>({id:c.id,catalog_id:c.id,purchased_at:new Date(now).toISOString()}));
const garden:GardenState={role:'CARETAKER',catalog,inventory,epoch:now-240000,serverTime:now,
 balance:0,transactions:[],gifts:[],fashion:{variants:[],equipped:[]},angryMode:false,rainbowMode:false,noDataMode:false,
 seeds:[2,7,11].map((spot,i)=>({id:String(spot),spot,flower_type:['sunflower','lavender','rose'][i],planted_at:new Date(now-960000).toISOString(),watered_at:new Date(now-720000).toISOString(),opened_at:null})),
 decorations:inventory.map((item,i)=>({inventory_id:item.id,catalog_id:item.catalog_id,slot:[28,30][i]}))};

function Preview(){
 const [state,setState]=useState(garden),[placing,setPlacing]=useState<string|null>(null);
 const [notice,setNotice]=useState('Tap Moon Nook or the flower cart to move it.');
 function place(slot:number){
  if(!placing)return;
  setState(s=>({...s,decorations:s.decorations.map(d=>d.inventory_id===placing?{...d,slot}:d)}));
  setPlacing(null);setNotice('Decoration moved. Tap it to move it again.');
 }
 return <main style={{padding:'12px',maxWidth:1380,margin:'auto'}}>
  <header style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,marginBottom:8}}>
   <div><h1 style={{margin:0,fontSize:'clamp(20px,3vw,32px)'}}>Garden clearings</h1>
   <p role="status" style={{margin:'4px 0'}}>{placing?'Choose a numbered diamond.':notice}</p></div>
   {placing&&<button className="secondary" onClick={()=>setPlacing(null)}>Cancel move</button>}
  </header>
  <div className="garden-frame" style={{position:'relative',height:'calc(100svh - 110px)',minHeight:300}}>
   <Garden phaser state={state} now={now} chime={()=>{}} onCancelPlacement={()=>setPlacing(null)} onMove={setPlacing} placing={placing} onPlace={place}
     onSpot={()=>setNotice('Only the central land plots accept new seeds.')} onSeed={()=>setNotice('A flower in the central garden.')} onGift={()=>{}}/>
  </div></main>;
}
createRoot(document.getElementById('root')!).render(<Preview/>);
