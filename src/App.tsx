import {BoomboxForm, BoomboxPlayer,useDedication} from './components/Boombox';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import AudioSettings from './components/AudioSettings';
import FashionBoutique from './components/FashionBoutique';
import { useGardenAudio } from './audio/useGardenAudio';
import {readOnly,usePhaser,previewLight} from './migration/preview';
import Garden, { hidingPlaces, spots } from './components/Garden';
import {availablePondSpots} from './garden/world';
import Modal from './components/Modal';
import MemoryTimeline from './components/MemoryTimeline';
import { Icon, Flower, ItemPicture } from './components/Art';
import { Compose, Login, Empty, giftNames, date, errorMessage, titleCase } from './components/Forms';
import { supabase, emptyGarden, loadGarden, loadChanges, type GardenPart, rpc, openMemory, signedPhoto } from './lib/api';
import { growth, clockState } from './lib/clock.mjs';
import {isActiveFlower,isCollectedFlower,flowerExpiresAt} from './lib/flowers';
import type { Content, FashionEquipResult, GardenState, Seed } from './lib/types';
type Panel = 'store'|'collection'|'login'|'activity'|'help'|'audio'|null;
type Memory = {id:string;kind:'flower'|'gift';name:string;created:string;watered?:string|null;opened?:string|null;content?:Content;awarded?:number;error?:string};
type InstallPrompt = Event & {prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>};
export default function App(){
 const [state,setState]=useState<GardenState>(emptyGarden),[now,setNow]=useState(Date.now());
 const [modeError,setModeError]=useState('');const modeRequest=useRef(false);
 const serverAnchor=useRef({server:Date.now(),local:performance.now()});
 const [panel,setPanel]=useState<Panel>(null),[compose,setCompose]=useState<{mode:'flower'|'gift';spot:number}|null>(null);
 const [memory,setMemory]=useState<Memory|null>(null),[selectedSeed,setSelectedSeed]=useState<Seed|null>(null);
 const [removal,setRemoval]=useState<Seed|null>(null);
 const [toast,setToast]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(!!supabase),[loadError,setLoadError]=useState('');
 const [online,setOnline]=useState(navigator.onLine),[syncing,setSyncing]=useState(false),[signedIn,setSignedIn]=useState(false);
 const [placing,setPlacing]=useState<string|null>(null),[collectionTab,setCollectionTab]=useState('memories'),[storeCategory,setStoreCategory]=useState<'decorations'|'fashion'>('decorations');
 const [installPrompt,setInstallPrompt]=useState<InstallPrompt|null>(null),[updateReady,setUpdateReady]=useState(false);
 const updateServiceWorker=useRef<((reload?:boolean)=>Promise<void>)|null>(null);
 const requests=useRef(new Map<string,string>()),generation=useRef(0),authGeneration=useRef(0),mounted=useRef(true);
 const history=panel==='activity'||(panel==='collection'&&['memories','milestones'].includes(collectionTab));
 const ledger=panel==='collection'&&collectionTab==='points';
 const scope=useRef({history,ledger,role:state.role});
 scope.current={history,ledger,role:state.role};
 const [archiveLoaded,setArchiveLoaded]=useState(false);
 const readQueue=useRef(Promise.resolve());
 const refresh=useCallback((parts?:GardenPart[])=>{
  const version=generation.current;
  const run=async()=>{
   if(!mounted.current||version!==generation.current)return;
   const current=()=>mounted.current&&version===generation.current;
   try{
    const requested=scope.current;
    const patch=parts?await loadChanges([...new Set(parts)],requested):{updates:await loadGarden(requested),equipped:undefined};
    if(!current())return;
    setState(old=>({...old,...patch.updates,...(patch.equipped?{fashion:{...old.fashion,equipped:patch.equipped}}:{})}));
    if(patch.updates.serverTime!==undefined){
     serverAnchor.current={server:patch.updates.serverTime,local:performance.now()};setNow(patch.updates.serverTime);
    }
    if(patch.updates.seeds&&patch.updates.gifts)setArchiveLoaded(requested.history&&scope.current.history);
    setLoadError('');
   }catch(e){if(current())setLoadError(errorMessage(e));}
   finally{if(current())setLoading(false);}
  };
  readQueue.current=readQueue.current.then(run,run);
  return readQueue.current;
 },[]);
 const previousScope=useRef({history,ledger});
 useEffect(()=>{
  const prev=previousScope.current;previousScope.current={history,ledger};
  const parts:GardenPart[]=[];
  if(prev.history!==history){setArchiveLoaded(false);parts.push('seeds','gifts');}
  if(prev.ledger!==ledger)parts.push('transactions');
  if(parts.length)void refresh(parts);
 },[history,ledger,refresh]);
 function updateWardrobe(equipped?:FashionEquipResult){
  if(equipped){
   const {sprite_ref,...outfit}=equipped;
   const equipped_at=new Date().toISOString();
   setState(current=>({...current,fashion:{
    variants:[...current.fashion.variants.filter(v=>v.character!==outfit.character||v.slot!==outfit.slot||v.catalog_id!==outfit.catalog_id),equipped],
    equipped:[...current.fashion.equipped.filter(v=>v.character!==outfit.character||v.slot!==outfit.slot),{...outfit,equipped_at}],
   }}));
  }
  return refresh(['wardrobe','wallet']);
 }
 useEffect(()=>{
  mounted.current=true;void refresh();
  const timer=window.setInterval(()=>{if(document.visibilityState==='visible')setNow(serverAnchor.current.server+performance.now()-serverAnchor.current.local);},1000);
  const returnToGarden=()=>{if(document.visibilityState==='visible'){setNow(serverAnchor.current.server+performance.now()-serverAnchor.current.local);void refresh();}};
  const connection=()=>{setOnline(navigator.onLine);if(navigator.onLine)void refresh();};
  document.addEventListener('visibilitychange',returnToGarden);window.addEventListener('online',connection);window.addEventListener('offline',connection);
  let debounce:ReturnType<typeof setTimeout>,authTimer:ReturnType<typeof setTimeout>;
  let activeUser:string|null=null;
  const auth=supabase?.auth.onAuthStateChange((event,session)=>{
   setSignedIn(!!session);
   const user=session?.user.id??null;
   if(event==='SIGNED_OUT'||(event==='SIGNED_IN'&&user!==activeUser)){
    authGeneration.current++;generation.current++;setMemory(null);setSelectedSeed(null);setRemoval(null);setCompose(null);setPlacing(null);setCollectionTab('memories');
    setState(s=>({...s,role:'GUEST',inventory:[],transactions:[],balance:0}));
   }
   activeUser=user;
   if(event==='SIGNED_IN'||event==='SIGNED_OUT'||event==='USER_UPDATED'){
    clearTimeout(authTimer);authTimer=setTimeout(()=>void refresh(),0);
   }
  });
  const dirty=new Set<GardenPart>();
  const changed=(...parts:GardenPart[])=>{parts.forEach(p=>dirty.add(p));clearTimeout(debounce);debounce=setTimeout(()=>{
   const batch=[...dirty];dirty.clear();void refresh(batch);
  },200);};
  const channel=supabase?.channel('lovegarden-public');
  const tables={seeds:['seeds','wallet','transactions'],gifts:['gifts','wallet','transactions'],decorations:['decorations'],character_wardrobe:['wardrobe'],game_clock:['clock']} as const;
  for(const [table,parts] of Object.entries(tables))channel?.on('postgres_changes',{event:'*',schema:'public',table},()=>changed(...parts));
  let reconnected=false;
  channel?.subscribe(status=>{setSyncing(status==='SUBSCRIBED');if(status==='SUBSCRIBED'&&reconnected)void refresh();
   if(status!=='SUBSCRIBED')reconnected=true;
  });
  const install=(e:Event)=>{e.preventDefault();setInstallPrompt(e as InstallPrompt);};window.addEventListener('beforeinstallprompt',install);
  updateServiceWorker.current=registerSW({onNeedRefresh(){setUpdateReady(true);}});
  return()=>{mounted.current=false;generation.current++;clearInterval(timer);clearTimeout(debounce);clearTimeout(authTimer);auth?.data.subscription.unsubscribe();if(channel)void supabase?.removeChannel(channel);document.removeEventListener('visibilitychange',returnToGarden);window.removeEventListener('online',connection);window.removeEventListener('offline',connection);window.removeEventListener('beforeinstallprompt',install);};
 },[refresh]);
 useEffect(()=>{if(toast){const timer=setTimeout(()=>setToast(''),5000);return()=>clearTimeout(timer);}},[toast]);
 function chime(){audio.chime();}
 async function act(fn:()=>Promise<unknown>,success:string,parts?:GardenPart[]){if(busy)return;setBusy(true);try{await fn();setToast(success);chime();await refresh(parts);}catch(e){setToast(errorMessage(e));}finally{setBusy(false);}}
 async function reveal(id:string,kind:'flower'|'gift',name:string,created:string,watered?:string|null,opened?:string|null){
  if(state.role==='GUEST'){setToast('Some things are just for the two of them. Sign in to open a memory.');return;}
  setSelectedSeed(null);const version=authGeneration.current;setMemory({id,kind,name,created,watered,opened});
  try{const content=await openMemory(id,kind);if(version!==authGeneration.current)return;setMemory(m=>m?.id===id?{...m,content,awarded:content.awarded,opened:content.opened_at??opened??(content.awarded?new Date().toISOString():null)}:m);if(content.awarded)chime();await refresh([kind==='flower'?'seeds':'gifts','wallet','transactions']);}
  catch(e){if(version===authGeneration.current)setMemory(m=>m?.id===id?{...m,error:errorMessage(e)}:m);}
 }
 useEffect(()=>{let cancelled=false;if(memory?.content?.photo_path){const id=memory.id;void signedPhoto(memory.content.photo_path).then(photoUrl=>{if(!cancelled)setMemory(m=>m?.id===id&&m.content?{...m,content:{...m.content,photoUrl}}:m);}).catch(e=>{if(!cancelled)setToast(`Photo: ${errorMessage(e)}`);});}return()=>{cancelled=true;};},[memory?.id,memory?.content?.photo_path]);
 const onSeed=(seed:Seed)=>{if(!isActiveFlower(seed,now))return;if(state.role!=='GARDENER'&&growth(seed.watered_at,now,state.epoch)===1)void reveal(seed.id,'flower',`${titleCase(seed.flower_type)} memory`,seed.planted_at,seed.watered_at,seed.opened_at);else setSelectedSeed(seed);};
 function plant(spot?:number){if(state.role!=='GARDENER'){setToast('Labib plants the memories; Mehezad helps them bloom.');return;}const available=[...spots,...availablePondSpots(state.decorations)].find(p=>!state.seeds.some(s=>s.spot===p.id&&isActiveFlower(s,now)));if(!available){setToast('Every planting spot holds a memory. Your flower beds are full.');return;}setCompose({mode:'flower',spot:spot??available.id});setPanel(null);}
 function hideGift(){const location=hidingPlaces.findIndex((_,i)=>!state.gifts.some(g=>g.location===i&&!g.claimed_at));if(location<0){setToast('All hiding places have a surprise waiting to be found.');return;}setCompose({mode:'gift',spot:location});setPanel(null);}
 const ready=useMemo(()=>state.seeds.filter(s=>!s.opened_at&&isActiveFlower(s,now)&&growth(s.watered_at,now,state.epoch)===1),[state.seeds,now,state.epoch]);
 const cycle=clockState(now,state.epoch),blooms=state.seeds.filter(s=>isCollectedFlower(s)||(isActiveFlower(s,now)&&growth(s.watered_at,now,state.epoch)===1)),claimed=state.gifts.filter(g=>g.claimed_at),waiting=state.seeds.filter(s=>isActiveFlower(s,now)&&!s.watered_at);
 useEffect(()=>{setSelectedSeed(old=>old?state.seeds.find(seed=>seed.id===old.id&&isActiveFlower(seed,now))??null:null);},[state.seeds,now]);
 async function confirmRemoval(){if(!removal||state.role!=='GARDENER')return;const id=removal.id,version=authGeneration.current;await act(async()=>{const removedAt=await rpc('remove_seed',{p_id:id});if(version!==authGeneration.current)return;setState(s=>({...s,seeds:s.seeds.map(seed=>seed.id===id?{...seed,removed_at:removedAt}:seed)}));setRemoval(null);},'The spot is ready for a new memory.',['seeds']);}
 const timed=`${Math.floor(cycle.seconds/60)}:${String(cycle.seconds%60).padStart(2,'0')}`,member=state.role!=='GUEST';
 useEffect(()=>{if(state.noDataMode){setPanel(null);setMemory(null);setSelectedSeed(null);setRemoval(null);setCompose(null);setPlacing(null);setToast('');}},[state.noDataMode]);
 async function changeNoData(enabled:boolean){
  if(state.role!=='GARDENER'||busy||modeRequest.current)return;
  modeRequest.current=true;setBusy(true);setModeError('');const version=authGeneration.current;
  try{const enabledOnServer=await rpc('set_no_data_mode',{p_enabled:enabled});if(version!==authGeneration.current)return;setState(s=>({...s,noDataMode:enabledOnServer===true}));await refresh(['clock']);}
  catch(error){if(version===authGeneration.current){setModeError(errorMessage(error));if(!state.noDataMode)setToast(errorMessage(error));}}
  finally{modeRequest.current=false;setBusy(false);}
 }
 const displayDay=previewLight?previewLight==='day':cycle.day;
 const [musicPlaying,setMusicPlaying]=useState(false);
 const [boxForm,setBoxForm]=useState(false);
 const {song,closeSong}=useDedication(!readOnly&&state.role==='CARETAKER'&&!state.noDataMode);
 const [recovery,setRecovery]=useState(()=>location.pathname.replace(/\/$/,'')==='/login');
 function closeRecovery(){window.history.replaceState(null,'','/');setRecovery(false);}
 const audio=useGardenAudio(state.angryMode?'angry':state.rainbowMode?'rainbow':cycle.day?'day':'night',musicPlaying||!!memory?.content?.spotify_url,state.noDataMode||loading);
 // No hidden garden, dialogs, navigation or animation loops remain mounted in this view.
 if(loading)return <main className="no-data-screen" aria-label="Loading garden" aria-busy="true"/>;
 if(recovery&&!signedIn&&!readOnly)return <main className="no-data-screen"><Login onClose={closeRecovery} onSignedIn={()=>{closeRecovery();void refresh();}}/></main>;
 if(state.noDataMode)return <main className="no-data-screen">{state.role==='GARDENER'?<><button className="no-data-message" onClick={()=>void changeNoData(false)} disabled={busy||!online} aria-label="No data. Turn off NoData Mode and restore the garden" aria-describedby={modeError?'no-data-error':undefined}>No data.</button>{modeError&&<span id="no-data-error" className="sr-only" role="alert">{modeError} Try again to restore the garden.</span>}</>:<p className="no-data-message">No data.</p>}</main>;
 return <div className="app-shell" data-phase={displayDay?'day':'night'} data-angry={state.angryMode} data-rainbow={state.rainbowMode}>
 <header className="topbar"><a href="#garden" className="brand" aria-label="LoveGarden home" onClick={e=>{e.preventDefault();setPanel(null);}}><span className="brand-mark"><svg viewBox="-45 -105 90 120" aria-hidden="true"><Flower type="cosmos"/></svg></span><span>LoveGarden<small>A LITTLE WORLD FOR TWO</small></span></a>
 <nav aria-label="Main navigation">{[['garden','Garden','garden'],['store','Store','store'],['collection','Collection','book']].map(([id,label,icon])=><button key={id} className={(id==='garden'&&!panel||id===panel)?'nav-item active':'nav-item'} aria-current={(id==='garden'&&!panel||id===panel)?'page':undefined} onClick={()=>setPanel(id==='garden'?null:id as Panel)}><Icon name={icon} size={19}/><span>{label}</span></button>)}</nav>
 <div className="header-actions">{state.role==='CARETAKER'&&<button className="balance" onClick={()=>{setCollectionTab('points');setPanel('collection');}}><Icon name="heart" size={17}/>{state.balance}<span>LP</span></button>}<button disabled={readOnly} className="account-button" onClick={()=>setPanel(signedIn?'help':'login')}><Icon name={signedIn?'leaf':'user'} size={17}/><span>{state.role==='GARDENER'?'Labib':state.role==='CARETAKER'?'Mehezad':signedIn?'Account':readOnly?'Read-only preview':'Enter garden'}</span></button></div></header>
 <main id="garden" className="garden-frame"><Garden chime={chime} phaser={usePhaser} state={song?{...state,boombox:true,musicPlaying}:state} now={now} onSpot={plant} onSeed={onSeed} onGift={g=>void reveal(g.id,'gift',giftNames[g.kind],g.created_at,null,g.claimed_at)} placing={placing} onCancelPlacement={()=>setPlacing(null)} onMove={setPlacing} onPlace={slot=>{if(placing)void act(async()=>{await rpc('place_decoration',{p_inventory:placing,p_slot:slot});setPlacing(null);},state.decorations.some(d=>d.inventory_id===placing)?'Decoration moved.':'Decoration placed.',['decorations']);}}/>
 <div className="garden-intro"><span className="eyebrow">OUR SHARED GARDEN</span><h1>{state.angryMode?'A little rain today.':state.rainbowMode?'A little brighter, together.':'A little world for two.'}</h1></div>
 <button className="clock-pill" onClick={()=>setPanel('help')} title="One garden day lasts 20 real minutes"><span className="clock-emblem"><Icon name={displayDay?'sun':'moon'} size={20}/></span><span>{previewLight?(displayDay?'Daylight':'Moonlight'):cycle.label}<small>{previewLight?'Lighting preview':(cycle.day?'Sunset':'Sunrise')+' in '+timed}</small></span><span className="clock-track"><span style={{height:`${100-cycle.seconds/6}%`}}/></span></button>
 <div className="garden-bottom"><div className="garden-note"><span className="note-icon"><Icon name={displayDay?'leaf':'moon'} size={24}/></span><div><strong>{state.angryMode?'The garden is feeling quiet':state.rainbowMode?'The garden is smiling again':placing?'Make yourself at home':state.role==='GARDENER'?'What will you plant today?':state.role==='CARETAKER'?ready.length?'A memory is ready to open':waiting.length?`${waiting.length} little ${waiting.length===1?'seed is':'seeds are'} waiting`:'Every flower holds a little love':displayDay?'Good things take a little tending':'The garden is dreaming'}</strong><p>{state.angryMode?'The rain will pass. Your memories stay safe.':state.rainbowMode?'A rainbow overhead. All our little moments below.':placing?'Choose a numbered diamond to place it.':displayDay?'A little water. A little sunshine. A lot of love.':'Flowers rest until sunrise. Memories stay forever.'}</p></div><span className="note-flower"><Icon name="garden" size={32}/></span></div>
 {state.role==='GARDENER'&&<div className="role-actions"><button className="primary" disabled={busy} onClick={()=>plant()}><Icon name="plus" size={18}/>Plant a memory</button><button className="secondary" disabled={busy} onClick={hideGift}><Icon name="gift" size={18}/>Hide a gift</button><button className="icon-button" aria-label="Garden activity" onClick={()=>setPanel('activity')}><Icon name="book"/></button></div>}
 {state.role==='CARETAKER'&&<div className="role-actions"><button className="primary" disabled={(!ready.length&&!waiting.length)||busy} onClick={()=>ready.length?onSeed(ready[0]):setSelectedSeed(waiting[0])}><Icon name={ready.length?'heart':'water'} size={18}/>{ready.length?`Open a bloom · ${ready.length} ready`:'Tend the flowers'}</button><button className="secondary" onClick={()=>{setCollectionTab('decorations');setPanel('collection');}}><Icon name="leaf" size={18}/>Decorate</button></div>}
 {state.role==='GARDENER'&&<div className="garden-moods" aria-label="Garden mood"><button className="angry-mode-toggle" onClick={()=>setBoxForm(true)}>Boombox</button><button className="angry-mode-toggle" aria-pressed={state.angryMode} disabled={busy||!online} onClick={()=>void act(()=>rpc('set_angry_mode',{p_enabled:!state.angryMode}),state.angryMode?'The garden feels like home again.':'A quiet rain has settled over the garden.',['clock'])}><Icon name={state.angryMode?'sun':'rain'} size={17}/>Rain Mode</button><button className="angry-mode-toggle rainbow-mode-toggle" aria-pressed={state.rainbowMode} disabled={busy||!online} onClick={()=>void act(()=>rpc('set_rainbow_mode',{p_enabled:!state.rainbowMode}),state.rainbowMode?'Back to the garden’s natural light.':'The rain has cleared. Hello, rainbow!',['clock'])}><Icon name="rainbow" size={17}/>Rainbow Mode</button><button className="angry-mode-toggle" disabled={busy||!online} title="Tap No data. to restore the garden. If signed out, visit /login." onClick={()=>void changeNoData(true)}>NoData Mode</button></div>}</div>
 <div className="utility-controls"><button aria-label="Audio settings" title="Music & sound" onClick={()=>setPanel('audio')} className={audio.status==='playing'?'audio-active':''}><Icon name="music" size={18}/>{audio.status==='playing'&&<span className="audio-indicator"/>}</button><button aria-label="Garden guide" onClick={()=>setPanel('help')}>?</button></div></main>
 <footer className="footer"><span><span className={`status-dot ${online&&(!supabase||syncing)?'live':''}`}/>{!online?'Offline · reconnect to tend your garden':!supabase?'Preview garden · setup needed':loading?'Opening the garden…':loadError?'Garden connection needs attention':syncing?'A shared garden, growing together':'Reconnecting to the garden…'}</span><span className="footer-right">{member?'Made of our little moments':'You’re here as a guest'}<span className="footer-heart">♡</span></span></footer>
 {loadError&&<div className="connection-error" role="alert">Couldn’t sync the garden: {loadError}<button onClick={()=>void refresh()}>Try again</button></div>}{updateReady&&<div className="update-banner">A fresh garden update is ready.<button onClick={()=>void updateServiceWorker.current?.(true)}>Refresh</button></div>}{toast&&<div className="toast" role="status"><Icon name="leaf" size={18}/>{toast}<button aria-label="Dismiss notification" onClick={()=>setToast('')}><Icon name="close" size={16}/></button></div>}
 {panel==='audio'&&<AudioSettings audio={audio} onClose={()=>setPanel(null)}/>}
 {panel==='login'&&<Login onClose={()=>setPanel(null)} onSignedIn={()=>{setPanel(null);void refresh();}}/>}
 {compose&&<Compose mode={compose.mode} spot={compose.spot} state={state} now={now} onCancel={()=>setCompose(null)} onDone={()=>{setCompose(null);setToast(compose.mode==='flower'?'A memory planted. Now for a little love and water.':'A little happiness is waiting to be discovered.');chime();void refresh([compose.mode==='flower'?'seeds':'gifts']);}}/>}
 {boxForm&&state.role==="GARDENER"&&<BoomboxForm close={()=>setBoxForm(false)} notify={setToast}/>}
 {song&&state.role==="CARETAKER"&&<BoomboxPlayer onPlaying={setMusicPlaying} song={song} close={closeSong}/>}
 {selectedSeed&&<Modal title={`${titleCase(selectedSeed.flower_type)}, with love`} subtitle={!selectedSeed.watered_at?'A little seed with something special inside.':'Growing at its own lovely pace.'} onClose={()=>setSelectedSeed(null)}><div className="seed-detail"><svg viewBox="-65 -115 130 145" aria-hidden="true"><Flower type={selectedSeed.flower_type} stage={!selectedSeed.watered_at?0:growth(selectedSeed.watered_at,now,state.epoch)===1?3:growth(selectedSeed.watered_at,now,state.epoch)<.33?1:2}/></svg><p>{!selectedSeed.watered_at?'A little water will wake this memory up.':cycle.day?'Soaking up the sunlight. Five daylight minutes makes a bloom.':'Resting under the moon. Growth continues at sunrise.'}</p><progress max={1} value={growth(selectedSeed.watered_at,now,state.epoch)} aria-label="Flower growth"/><p className="small muted">Planted {date(selectedSeed.planted_at)}{selectedSeed.watered_at&&` · Watered ${date(selectedSeed.watered_at)}`}</p>{state.role==='CARETAKER'&&!selectedSeed.watered_at&&<button disabled={busy} className="primary" onClick={()=>void act(async()=>{await rpc('water_seed',{p_id:selectedSeed.id});setSelectedSeed(null);},cycle.day?'A little water, and the growing begins.':'Watered with love. Growth begins at sunrise.',['seeds'])}><Icon name="water"/>{busy?'Watering…':'Water with love'}</button>}{state.role==='GARDENER'&&<button className="secondary" onClick={()=>void reveal(selectedSeed.id,'flower','Your planted memory',selectedSeed.planted_at,selectedSeed.watered_at,selectedSeed.opened_at)}>Read your note</button>}{growth(selectedSeed.watered_at,now,state.epoch)===1&&member&&<button className="primary" onClick={()=>void reveal(selectedSeed.id,'flower','A memory in bloom',selectedSeed.planted_at,selectedSeed.watered_at,selectedSeed.opened_at)}>Open this bloom</button>}{selectedSeed.opened_at&&<p className="flower-countdown">This bloom returns to the garden in {Math.max(0,Math.ceil((flowerExpiresAt(selectedSeed)!-now)/1000))}s. Its memory stays in Collection.</p>}{state.role==='GARDENER'&&<button className="remove-flower" disabled={busy} onClick={()=>{setRemoval(selectedSeed);setSelectedSeed(null);}}>Remove</button>}{state.role==='GUEST'&&<p className="privacy-note"><Icon name="lock" size={15}/>A private memory for the gardeners.</p>}</div></Modal>}
 {removal&&state.role==='GARDENER'&&<Modal title="Make room for a new memory?" subtitle="Remove this flower from the garden." onClose={()=>{if(!busy)setRemoval(null);}}><div className="removal-confirmation"><p>{removal.opened_at?'Its collected memory and earned LovePoints will stay safe.':'This flower will leave the garden without awarding LovePoints. Its original record will be kept.'}</p><div className="removal-actions"><button className="secondary" disabled={busy} onClick={()=>setRemoval(null)} autoFocus>Keep flower</button><button className="remove-flower" disabled={busy} onClick={()=>void confirmRemoval()}>{busy?'Removing…':'Remove flower'}</button></div></div></Modal>}
 {memory&&<Modal title={memory.name} subtitle="Some little things mean everything." onClose={()=>setMemory(null)}><article className="memory-card"><div className={`memory-art ${memory.content?'opened':''}`}>{memory.kind==='flower'?<svg viewBox="-60 -100 120 130" aria-hidden="true"><Flower type={state.seeds.find(s=>s.id===memory.id)?.flower_type}/></svg>:<ItemPicture kind={state.gifts.find(g=>g.id===memory.id)?.kind||'box'} gift/>}</div>{memory.error?<p className="form-error" role="alert">{memory.error}</p>:!memory.content?<p role="status">Unfolding a little love…</p>:<>{!!memory.awarded&&<span className="reward"><Icon name="heart" size={15}/>+{memory.awarded} LovePoints</span>}{memory.content.message&&<p className="memory-message">{memory.content.message}</p>}{memory.content.photoUrl&&<figure><img src={memory.content.photoUrl} alt={memory.content.caption||'A shared garden memory'} referrerPolicy="no-referrer"/>{memory.content.caption&&<figcaption>{memory.content.caption}</figcaption>}</figure>}{memory.content.spotify_url&&<div className="spotify"><iframe title="Our song on Spotify" src={`https://open.spotify.com/embed/track/${memory.content.spotify_url.split('/').pop()}`} height="152" allow="encrypted-media; fullscreen; picture-in-picture" loading="lazy"/><a href={memory.content.spotify_url} target="_blank" rel="noreferrer">Open our song in Spotify ↗</a></div>}<p className="memory-signature">with love, Labib</p><div className="memory-dates"><span>{memory.kind==='flower'?'Planted':'Hidden'} {date(memory.created)}</span>{memory.watered&&<span>Watered {date(memory.watered)}</span>}{memory.opened&&<span>Opened {date(memory.opened)}</span>}</div></>}</article></Modal>}
 {panel==='store'&&<Modal wide title="Little things, lovely places" subtitle="Make this little world feel even more like us." onClose={()=>setPanel(null)}><div className="store-intro"><span><Icon name="heart" size={18}/>{state.role==='CARETAKER'?`${state.balance} LovePoints to make it yours`:'Earned with love. Spent on lovely things.'}</span><small>Flowers +10 LP · Gifts +20–100 LP</small></div><div className="store-categories" role="tablist" aria-label="Store categories"><button role="tab" aria-selected={storeCategory==='decorations'} className={storeCategory==='decorations'?'selected':''} onClick={()=>setStoreCategory('decorations')}>Garden Decorations</button><button role="tab" aria-selected={storeCategory==='fashion'} className={storeCategory==='fashion'?'selected':''} onClick={()=>setStoreCategory('fashion')}>Fashion Boutique</button></div>{storeCategory==='decorations'?<div className="store-grid">{state.catalog.map(item=><article className="store-card" key={item.id}><div className={`product-art art-${item.id}`}><ItemPicture kind={item.id}/>{(item.placement_size??0)>0?<span className="product-tag">{['','Small','Medium','Premium'][item.placement_size!]}</span>:item.id==='lantern'?<span className="product-tag">a little magic</span>:null}</div><h3>{item.name}</h3><p>{item.description}</p><div className="product-bottom"><span><Icon name="heart" size={15}/>{item.price} <small>LP</small></span><button className="buy-button" disabled={state.role!=='CARETAKER'||state.balance<item.price||busy||!online} onClick={()=>void act(async()=>{let request=requests.current.get(item.id);if(!request){request=crypto.randomUUID();requests.current.set(item.id,request);}await rpc('purchase',{p_catalog:item.id,p_request:request});requests.current.delete(item.id);},`${item.name} is yours. Find it in Collection → Decorations.`,['inventory','wallet','transactions'])}>{state.role!=='CARETAKER'?'Caretaker only':state.balance<item.price?`${item.price-state.balance} LP to go`:'Make it ours'}</button></div></article>)}</div>:<FashionBoutique mode="shop" role={state.role} balance={state.balance} fashion={state.fashion} online={online} onChanged={()=>refresh(['wallet','transactions','wardrobe'])} onNotify={setToast} onOpenWardrobe={()=>{setCollectionTab('wardrobe');setPanel('collection');}}/>}</Modal>}
 {panel==='collection'&&<Modal wide title="Our little book of memories" subtitle="Every bloom, every surprise, every little piece of us." onClose={()=>setPanel(null)}><div className="collection-tabs"><button className={collectionTab==='memories'?'selected':''} onClick={()=>setCollectionTab('memories')}>Memories {archiveLoaded&&<span>{blooms.length+claimed.length}</span>}</button><button className={collectionTab==='milestones'?'selected':''} onClick={()=>setCollectionTab('milestones')}>Milestones</button><button className={collectionTab==='wardrobe'?'selected':''} onClick={()=>setCollectionTab('wardrobe')}>Wardrobe</button>{state.role==='CARETAKER'&&<><button className={collectionTab==='decorations'?'selected':''} onClick={()=>setCollectionTab('decorations')}>Decorations</button><button className={collectionTab==='points'?'selected':''} onClick={()=>setCollectionTab('points')}>LovePoints</button></>}</div>
 {collectionTab==='memories'&&(archiveLoaded?<MemoryTimeline blooms={blooms} gifts={claimed} member={member} onOpen={reveal}/>:<p role="status">{loadError?'The memories could not be loaded.':'Opening the memory book…'}</p>)}
 {collectionTab==='milestones'&&<div className="milestones">{[['The first little seed',state.seeds.length?date([...state.seeds].sort((a,b)=>a.planted_at.localeCompare(b.planted_at))[0].planted_at):'A new beginning, waiting to happen'],['A garden in bloom',`${blooms.length} ${blooms.length===1?'flower has':'flowers have'} opened to the sunshine`],['Hidden happiness',`${claimed.length} little surprises discovered`],['Made our own',`${state.decorations.length} decorations placed with care`]].map(([name,detail])=><div key={name}><Icon name="garden"/><span><h3>{name}</h3><p>{detail}</p></span></div>)}</div>}
 {collectionTab==='wardrobe'&&<FashionBoutique mode="wardrobe" role={state.role} balance={state.balance} fashion={state.fashion} online={online} onChanged={updateWardrobe} onNotify={setToast}/>}
 {collectionTab==='decorations'&&state.role==='CARETAKER'&&(!state.inventory.length?<Empty icon="store" title="A little room for something lovely" text="Choose something in the store, then bring it home to your garden."/>:<div className="store-grid">{state.inventory.map(i=><article className="store-card" key={i.id}><ItemPicture kind={i.catalog_id}/><h3>{state.catalog.find(c=>c.id===i.catalog_id)?.name}</h3><button className="secondary full" onClick={()=>{setPlacing(i.id);setPanel(null);}}>{state.decorations.some(d=>d.inventory_id===i.id)?'Move in the garden':'Place in the garden'}</button>{state.decorations.some(d=>d.inventory_id===i.id)&&<button className="text-button" disabled={busy} onClick={()=>void act(()=>rpc('place_decoration',{p_inventory:i.id,p_slot:null}),'Safely tucked back into your collection.',['decorations'])}>Put away</button>}</article>)}</div>)}
 {collectionTab==='points'&&state.role==='CARETAKER'&&<><div className="points-total"><Icon name="heart" size={28}/>{state.balance}<span>LovePoints</span></div>{!state.transactions.length?<Empty icon="heart" title="Love adds up" text="Open your first bloom or discover a hidden gift to earn LovePoints."/>:<ul className="transaction-list">{[...state.transactions].sort((a,b)=>b.created_at.localeCompare(a.created_at)).map(t=><li key={t.id}><span>{t.reason==='flower'?'A memory bloomed':t.reason==='gift'?'A surprise discovered':'Something lovely for the garden'}<small>{date(t.created_at)}</small></span><b className={t.amount>0?'positive':''}>{t.amount>0?'+':''}{t.amount} LP</b></li>)}</ul>}</>}
 </Modal>}
 {panel==='activity'&&state.role==='GARDENER'&&<Modal title="The little things you’ve planted" subtitle="Follow each memory as it finds its way to Mehezad." onClose={()=>setPanel(null)}>{!state.seeds.length&&!state.gifts.length?<Empty icon="leaf" title="It starts with a little love" text="Plant a memory or hide a surprise to begin your story."/>:<ul className="activity-list">{state.seeds.map(s=><li key={s.id}><Icon name="garden"/><span><strong>{titleCase(s.flower_type)}</strong><small>Planted {date(s.planted_at)} · {s.opened_at?'Memory collected':s.removed_at?'Removed before collection':!s.watered_at?'Waiting for water':growth(s.watered_at,now,state.epoch)===1?'In bloom':'Growing'}</small></span><button onClick={()=>void reveal(s.id,'flower','Your planted memory',s.planted_at,s.watered_at,s.opened_at)}>View</button></li>)}{state.gifts.map(g=><li key={g.id}><Icon name="gift"/><span><strong>{giftNames[g.kind]}</strong><small>{hidingPlaces[g.location].name} · {g.claimed_at?'Discovered':'Waiting to be found'}</small></span><button onClick={()=>void reveal(g.id,'gift',giftNames[g.kind],g.created_at,null,g.claimed_at)}>View</button></li>)}</ul>}</Modal>}
 {panel==='help'&&<Modal title={signedIn?'Make yourself at home':'A garden for two'} subtitle="A few little things to help you find your way." onClose={()=>setPanel(null)}><div className="guide"><p><strong>Labib plants. Mehezad nurtures.</strong> Each flower holds a note, a song, a photograph—or all three. Water it, let it grow, and open a little memory.</p><p><strong>A day of our own.</strong> Ten minutes of daylight, ten minutes of moonlight. Flowers need five minutes of sunshine after watering. At night they rest, even while you’re away.</p><p><strong>Little surprises, lasting memories.</strong> Discover hidden gifts and open blooms to earn LovePoints. Use them to decorate your shared world.</p><p><strong>Explore at your own pace.</strong> Drag to wander. Pinch or use + and − to zoom. Guests can enjoy the scenery; the memories stay private.</p><p><strong>Account recovery.</strong> If you sign out during NoData Mode, open <a href="/login">/login</a> to sign in again.</p><p><strong>Keep us close.</strong> {installPrompt?'Install LoveGarden for a little doorway on your home screen.':'On iPhone, use Share → Add to Home Screen. On Android, use your browser’s Install app or Add to Home screen menu.'}</p>{installPrompt&&<button className="secondary full" onClick={async()=>{await installPrompt.prompt();await installPrompt.userChoice;setInstallPrompt(null);}}>Install LoveGarden</button>}{signedIn&&<><p className="privacy-note"><Icon name="lock" size={15}/>{member?`Signed in as the ${state.role.toLowerCase()}.`:'Signed in. This account has no assigned garden role.'}</p><button className="secondary full" onClick={()=>void act(async()=>{const {error}=await supabase!.auth.signOut();if(error)throw error;setPanel(null);},'The garden will be here when you return.')}>Sign out</button></>}</div></Modal>}
 </div>;
}

