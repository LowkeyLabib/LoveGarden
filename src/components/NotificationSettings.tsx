import { useEffect, useState } from 'react';
import Modal from './Modal';
import { errorMessage } from './Forms';
import { pushKinds, pushSupport, pushEnabledHere, enablePush, disablePush, loadPushKinds, savePushKinds, sendTestPush, isAppleMobile, type PushKind } from '../lib/push';

type Role = 'GARDENER'|'CARETAKER';

/** Garden tools → Notifications. Plain layout with the existing setting rows. */
export default function NotificationSettings({role,onClose}:{role:Role;onClose:()=>void}){
 const [support,setSupport]=useState(pushSupport);
 const [enabled,setEnabled]=useState<boolean|null>(null);
 const [kinds,setKinds]=useState<PushKind[]|null>(null);
 const [busy,setBusy]=useState(false),[status,setStatus]=useState('');
 const mine=pushKinds.filter(k=>k.for===role||k.for==='BOTH');

 useEffect(()=>{
  let live=true;
  void pushEnabledHere().then(on=>{if(live)setEnabled(on);}).catch(()=>{if(live)setEnabled(false);});
  void loadPushKinds().then(k=>{if(live)setKinds(k);}).catch(e=>{if(live)setStatus(errorMessage(e));});
  return()=>{live=false;};
 },[]);

 async function run(task:()=>Promise<string|void>){
  setBusy(true);setStatus('');
  try{const message=await task();if(message)setStatus(message);}
  catch(e){setStatus(errorMessage(e));}
  finally{setSupport(pushSupport());setBusy(false);}
 }
 const toggleDevice=()=>run(async()=>{
  if(enabled){await disablePush();setEnabled(false);return 'Notifications are off on this device.';}
  await enablePush();setEnabled(true);return 'Notifications are on. Try sending a test.';
 });
 const toggleKind=(kind:PushKind)=>run(async()=>{
  if(!kinds)return;
  setKinds(await savePushKinds(kinds.includes(kind)?kinds.filter(k=>k!==kind):[...kinds,kind]));
 });
 const test=()=>run(async()=>await sendTestPush()?'A test is on its way.':'A test was just sent. Try again in a minute.');

 return <Modal title="Notifications" subtitle="A little tap on the shoulder when something happens in the garden." onClose={onClose}>
  {support==='install'&&<div className="guide">
   <p><strong>Add LoveGarden to your Home Screen to get notifications.</strong> On iPhone and iPad they only work in the Home Screen app (iOS 16.4 or later).</p>
   <p>In Safari, tap Share, then <strong>Add to Home Screen</strong>. Open LoveGarden from the new icon, sign in, and come back here.</p>
  </div>}
  {support==='unsupported'&&<p className="audio-status">This browser can’t show notifications. Try Chrome, Edge, Firefox or Safari{isAppleMobile()?' from the Home Screen app':''}.</p>}
  {support==='unconfigured'&&<p className="audio-status">Notifications aren’t set up for this version of the garden yet.</p>}
  {support==='blocked'&&<div className="guide">
   <p><strong>Notifications are blocked for LoveGarden.</strong></p>
   <p>{isAppleMobile()?'Open Settings → Notifications → LoveGarden and turn on Allow Notifications, then come back here.':'Open the site settings (the icon beside the address, or your phone’s app settings), allow notifications for LoveGarden, then come back here.'}</p>
  </div>}
  {support==='ready'&&<>
   <div className="audio-setting"><div><strong>Notifications on this device</strong><small>Each phone or computer is switched on separately</small></div>
    <button className="audio-toggle" aria-label="Notifications on this device" aria-pressed={!!enabled} disabled={busy||enabled===null} onClick={()=>void toggleDevice()}><span/>{enabled?'On':'Off'}</button></div>
   {enabled&&<button className="secondary full" disabled={busy} onClick={()=>void test()}>Send a test</button>}
  </>}
  {kinds&&support!=='unconfigured'&&<>
   <p className="volume-label"><span>Tell me when…</span></p>
   {mine.map(({kind,label})=><div className="audio-setting" key={kind}><div><strong>{label}</strong></div>
    <button className="audio-toggle" aria-label={label} aria-pressed={kinds.includes(kind)} disabled={busy} onClick={()=>void toggleKind(kind)}><span/>{kinds.includes(kind)?'On':'Off'}</button></div>)}
   <p className="small muted">These choices follow you to every device you sign in on.</p>
  </>}
  {status&&<p className="audio-status" role="status">{status}</p>}
 </Modal>;
}
