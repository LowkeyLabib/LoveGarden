import { rpc } from './api';

/** Kinds of notice, in the order the settings list them. */
export const pushKinds = [
 {kind:'planted',label:'A flower was planted',for:'CARETAKER'},
 {kind:'bloom_ready',label:'A bloom is ready to open',for:'CARETAKER'},
 {kind:'gift_hidden',label:'A gift was hidden',for:'CARETAKER'},
 {kind:'watered',label:'Your flower was watered',for:'GARDENER'},
 {kind:'bloom_opened',label:'Your bloom was opened',for:'GARDENER'},
 {kind:'gift_found',label:'Your gift was found',for:'GARDENER'},
 {kind:'song_played',label:'Your song was played',for:'GARDENER'},
 {kind:'caretaker_sign_in',label:'Mehezad signs in',for:'GARDENER'},
 {kind:'purchase',label:'Something was bought',for:'GARDENER'},
 {kind:'wish',label:'A wish on the shooting star',for:'BOTH'},
] as const;
export type PushKind = typeof pushKinds[number]['kind'];

/**
 * What this device can do:
 * - unconfigured: the app was built without a VAPID public key
 * - unsupported: this browser has no Web Push
 * - install: iPhone/iPad in a browser tab; push needs the Home Screen app
 * - blocked: notifications were refused in the browser or phone settings
 * - ready: the switch can be used
 */
export type PushSupport = 'unconfigured'|'unsupported'|'install'|'blocked'|'ready';

const vapidKey = import.meta.env.VITE_VAPID_PUBLIC_KEY as string|undefined;
/** Remembers that this device was switched on, so it can quietly sign up again. */
const storageKey = 'lovegarden-push';

export function isAppleMobile(){
 return /iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
}
export function isInstalled(){
 return matchMedia('(display-mode: standalone)').matches||(navigator as Navigator&{standalone?:boolean}).standalone===true;
}
export function pushSupport():PushSupport{
 if(!vapidKey||!/^[A-Za-z0-9_-]{80,}$/.test(vapidKey))return 'unconfigured';
 if(isAppleMobile()&&!isInstalled())return 'install';
 if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window))return 'unsupported';
 if(Notification.permission==='denied')return 'blocked';
 return 'ready';
}

function keyBytes(key:string){
 const base64=key.replace(/-/g,'+').replace(/_/g,'/');
 const binary=atob(base64+'='.repeat((4-base64.length%4)%4));
 return Uint8Array.from(binary,c=>c.charCodeAt(0));
}
function sameKey(a:ArrayBuffer|null,b:Uint8Array){
 if(!a||a.byteLength!==b.length)return false;
 const bytes=new Uint8Array(a);
 return bytes.every((v,i)=>v===b[i]);
}

async function registration(){
 // In development the service worker is not registered, so do not wait forever.
 const timeout=new Promise<never>((_,reject)=>setTimeout(()=>reject(new Error('The app is still getting ready. Try again in a moment.')),10_000));
 return Promise.race([navigator.serviceWorker.ready,timeout]);
}

async function save(subscription:PushSubscription){
 const json=subscription.toJSON();
 await rpc('save_push_subscription',{p_endpoint:subscription.endpoint,p_p256dh:json.keys?.p256dh,p_auth:json.keys?.auth,p_user_agent:navigator.userAgent});
}

/** A subscription for the current VAPID key, made fresh if the key changed. */
async function subscribe(){
 const reg=await registration();
 const applicationServerKey=keyBytes(vapidKey!);
 let subscription=await reg.pushManager.getSubscription();
 if(subscription&&!sameKey(subscription.options.applicationServerKey,applicationServerKey)){
  await subscription.unsubscribe();subscription=null;
 }
 return subscription??await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey});
}

/** This device sends notices to whoever is signed in. Must follow a tap. */
export async function enablePush(){
 if(pushSupport()!=='ready')throw new Error('Notifications can’t be turned on here.');
 const permission=await Notification.requestPermission();
 if(permission!=='granted')throw new Error(permission==='denied'?'Notifications are blocked for LoveGarden.':'Notifications were not turned on.');
 await save(await subscribe());
 localStorage.setItem(storageKey,'on');
}

/** Stop notices on this device. Signs the device out on the server first, while still signed in. */
export async function disablePush(){
 localStorage.removeItem(storageKey);
 if(!('serviceWorker' in navigator))return;
 const reg=await navigator.serviceWorker.getRegistration();
 const subscription=await reg?.pushManager.getSubscription();
 if(!subscription)return;
 try{await rpc('delete_push_subscription',{p_endpoint:subscription.endpoint});}
 finally{await subscription.unsubscribe();}
}

export async function pushEnabledHere(){
 if(pushSupport()!=='ready'||Notification.permission!=='granted'||localStorage.getItem(storageKey)!=='on')return false;
 const reg=await navigator.serviceWorker.getRegistration();
 return !!await reg?.pushManager.getSubscription();
}

/**
 * On start: if this device was switched on, make sure the server still has it.
 * Browsers sometimes drop or renew a subscription; this signs the new one up quietly.
 */
export async function refreshPush(){
 if(localStorage.getItem(storageKey)!=='on'||pushSupport()!=='ready'||Notification.permission!=='granted')return;
 await save(await subscribe());
}

export async function loadPushKinds(){
 const settings=await rpc('push_settings',{}) as {enabled_kinds:PushKind[]};
 return settings.enabled_kinds;
}
export async function savePushKinds(kinds:PushKind[]){
 const settings=await rpc('set_push_preferences',{p_enabled_kinds:kinds}) as {enabled_kinds:PushKind[]};
 return settings.enabled_kinds;
}
/** Returns false when a test was already sent this minute. */
export async function sendTestPush(){
 return await rpc('send_test_push',{}) as boolean;
}
