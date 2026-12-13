import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import Garden from '../../../src/components/Garden';
import {BoomboxPlayer,useDedication} from '../../../src/components/Boombox';
import {emptyGarden,supabase} from '../../../src/lib/api';
import {CharacterTimeline,characterStepMs} from '../../../src/garden/characterTimeline';
import {iso,scenery} from '../../../src/garden/world';
import '../../../src/styles.css';
import '../../../src/game.css';
import '../../../src/petal.css';
import './replay.css';

const epoch=Date.UTC(2026,0,1);
const bench=scenery.find(site=>site.name==='bench')!;
const nap=iso(5.5,7.5);
const labibOutfit={catalog_id:'fixture-formal',character:'LABIB',slot:'outfit',sprite_ref:'fashion/labib/romantic-formal-set'} as const;
const mehezadOutfit={catalog_id:'fixture-dress',character:'MEHEZAD',slot:'outfit',sprite_ref:'fashion/mehezad/pink-summer-dress'} as const;
const variants=[labibOutfit,mehezadOutfit];
const fashion={variants,equipped:variants.map(item=>({...item,equipped_at:new Date(epoch).toISOString()}))};
const base={...emptyGarden,role:'CARETAKER' as const,epoch,fashion};
const finder=new CharacterTimeline();
let petalStart=0,waveStart=0,scootStart=0;
let petalFrame={x:490,y:230},crossing={x:390,y:265};
for(let elapsed=0;elapsed<240_000&&!(petalStart&&waveStart&&scootStart);elapsed+=characterStepMs){
 const now=epoch+elapsed,pair=finder.sample(base,now,false),kitten=finder.kitten(now,false);
 if(!petalStart&&kitten.petal){petalStart=elapsed;petalFrame={x:kitten.x-10,y:kitten.y-9};}
 if(!waveStart&&pair.some(person=>person.touch?.pose==='passing-wave')){
  waveStart=elapsed;crossing={x:(pair[0].x+pair[1].x)/2,y:(pair[0].y+pair[1].y)/2-22};
 }
 if(!scootStart&&elapsed>80_000&&pair.filter(person=>person.pose==='sit').length===1&&
  pair.some(person=>person.pose==='sit'&&Math.abs(person.x-bench.x)<24&&!person.moment))scootStart=elapsed;
}
const cases=[
 {id:'shontu',name:'Sleeping Shontu',help:'Tap Shontu to see one eye open, then watch him drift back to sleep.',at:600,focus:{x:nap.x,y:nap.y-15}},
 {id:'kitten',name:'Kitten and petal',help:'Watch the kitten crouch, miss the drifting petal and look both ways.',at:petalStart-1100,focus:petalFrame},
 {id:'shoe',name:'Labib’s shoe tap',help:'Start the sample dedication and watch Labib’s black shoe once the couple is seated.',at:79_000,focus:{x:bench.x+2,y:bench.y-11}},
 {id:'tilt',name:'Mehezad’s head tilt',help:'Start the sample dedication. Mehezad leans toward the speaker just after the music starts.',at:79_000,focus:{x:bench.x+2,y:bench.y-14}},
 {id:'bench',name:'Making room on the bench',help:'Watch the first partner slide toward their end as the other sits down.',at:scootStart-1200,focus:{x:bench.x,y:bench.y-17}},
 {id:'wave',name:'A passing wave',help:'Watch for a small wave as their paths meet after time apart.',at:waveStart-1250,focus:crossing},
 {id:'umbrella',name:'Umbrella embroidery',help:'Look for a pink heart stitched into the right corner of Mehezad’s umbrella.',at:20_000,focus:{x:bench.x+18,y:bench.y-27}},
 {id:'title',name:'Show the song title again',help:'Start the sample dedication. After its title fades, tap the playing boombox to bring it back.',at:79_000,focus:{x:bench.x+2,y:bench.y-15}},
] as const;
const audioDemos=new Set(['shoe','tilt','title']);
const params=new URLSearchParams(location.search);
const requested=cases.find(item=>item.id===params.get('scene'))??cases[0];
const phone=params.get('layout')==='phone';
const phaser=params.get('renderer')!=='legacy';
const noop=()=>{};

function Fixture({sample}:{sample:typeof cases[number]}){
 const [armed,setArmed]=useState(false),[working,setWorking]=useState(false),[playing,setPlaying]=useState(false),[notice,setNotice]=useState('');
 const {song,closeSong,receive}=useDedication(armed);
 const [clock]=useState(epoch+sample.at);
 const [view]=useState({...sample.focus,zoom:2.5});
 const audio=audioDemos.has(sample.id);
 const state={...base,angryMode:sample.id==='umbrella',boombox:!!song,musicPlaying:playing};
 async function start(){
  if(!supabase||new URL(import.meta.env.VITE_SUPABASE_URL).hostname!=='127.0.0.1'||working)return;
  setWorking(true);setNotice('');
  try{
   const password='preview-garden';
   const labib=await supabase.auth.signInWithPassword({email:'labib@preview.test',password});
   if(labib.error)throw labib.error;
   const queued=await fetch('/__touches/dedication',{method:'POST',
    headers:{Authorization:'Bearer '+labib.data.session.access_token}});
   if(!queued.ok)throw Error('The isolated sample track is unavailable.');
   const mehezad=await supabase.auth.signInWithPassword({email:'mehezad@preview.test',password});
   if(mehezad.error)throw mehezad.error;
   setArmed(true);
  }catch(error){setNotice(error instanceof Error?error.message:'The sample dedication couldn’t start.');}
  finally{setWorking(false);}
 }
 return <>
  <div className="fixture-instructions">
   <p>{sample.help}</p>
   {audio&&!armed&&<button type="button" className="primary" disabled={working} onClick={()=>void start()}>{working?'Preparing…':'Start sample dedication'}</button>}
   {notice&&<p role="alert">{notice}</p>}
  </div>
  <div className="fixture-stage"><Garden phaser={phaser} homeView={view} state={state} now={clock} chime={noop} placing={null} onSpot={noop} onSeed={noop} onGift={noop} onPlace={noop} onMove={noop}/></div>
  {song&&<BoomboxPlayer song={song} close={closeSong} onPlaying={setPlaying} receive={receive} notify={setNotice}/>}
 </>;
}

function href(scene:string,phoneLayout:boolean){
 const query=new URLSearchParams({scene,layout:phoneLayout?'phone':'desktop'});
 if(!phaser)query.set('renderer','legacy');
 return '?'+query;
}
function Replay(){
 const [run,setRun]=useState(0);
 return <main className={'touches-preview'+(phone?' phone-preview':'')}>
  <header className="fixture-header">
   <div><a className="fixture-home" href={href('shontu',phone)}>LoveGarden</a><h1>Little touches</h1></div>
   <nav className="fixture-layout" aria-label="Preview layout"><a href={href(requested.id,false)} aria-current={phone?undefined:'page'}>Desktop</a><a href={href(requested.id,true)} aria-current={phone?'page':undefined}>Phone</a></nav>
  </header>
  <section className="fixture-content">
   <nav className="fixture-scenes" aria-label="Garden touches">{cases.map(item=><a key={item.id} href={href(item.id,phone)} aria-current={item===requested?'page':undefined}>{item.name}</a>)}</nav>
   <article className="fixture-card">
    <div className="fixture-title"><h2>{requested.name}</h2><button type="button" className="secondary" onClick={()=>setRun(value=>value+1)}>Replay</button></div>
    <Fixture key={run} sample={requested}/>
   </article>
  </section>
 </main>;
}
createRoot(document.getElementById('root')!).render(<Replay/>);
