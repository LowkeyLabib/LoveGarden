import test from 'node:test';
import assert from 'node:assert/strict';
import {encryptPayload,importKeyPair,fromBase64Url,toBase64Url,vapidAuthorization,sendNotification} from '../supabase/functions/send-push/webpush.ts';
import {noticeFor} from '../supabase/functions/send-push/messages.ts';

// RFC 8291, Appendix A.
const rfc={
 plaintext:'V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24',
 asPrivate:'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
 asPublic:'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
 uaPrivate:'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
 uaPublic:'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
 salt:'DGv6ra1nlYgDCS1FRnbzlw',
 auth:'BTBZMqHH6r4Tts7J_aSIgg',
 header:'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
 ciphertext:'8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ',
};

/** The phone's side of RFC 8291, written independently of the sender. */
async function decrypt(body,receiverPublic,receiverPrivate,authSecret){
 const salt=body.slice(0,16),rs=new DataView(body.buffer,body.byteOffset).getUint32(16),idlen=body[20];
 const senderPublic=body.slice(21,21+idlen),record=body.slice(21+idlen);
 assert.equal(rs,4096);
 const keys=await importKeyPair(receiverPublic,receiverPrivate,'ECDH');
 const sender=await crypto.subtle.importKey('raw',senderPublic,{name:'ECDH',namedCurve:'P-256'},false,[]);
 const shared=await crypto.subtle.deriveBits({name:'ECDH',public:sender},keys.privateKey,256);
 const hmac=async(key,data)=>new Uint8Array(await crypto.subtle.sign('HMAC',await crypto.subtle.importKey('raw',key,{name:'HMAC',hash:'SHA-256'},false,['sign']),data));
 const enc=s=>new TextEncoder().encode(s);
 const join=(...p)=>{const o=new Uint8Array(p.reduce((n,x)=>n+x.length,0));let i=0;for(const x of p){o.set(x,i);i+=x.length;}return o;};
 const prkKey=await hmac(fromBase64Url(authSecret),new Uint8Array(shared));
 const ikm=(await hmac(prkKey,join(enc('WebPush: info\0'),fromBase64Url(receiverPublic),senderPublic,new Uint8Array([1])))).slice(0,32);
 const prk=await hmac(salt,ikm);
 const cek=(await hmac(prk,join(enc('Content-Encoding: aes128gcm\0'),new Uint8Array([1])))).slice(0,16);
 const nonce=(await hmac(prk,join(enc('Content-Encoding: nonce\0'),new Uint8Array([1])))).slice(0,12);
 const key=await crypto.subtle.importKey('raw',cek,'AES-GCM',false,['decrypt']);
 const padded=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:nonce},key,record));
 assert.equal(padded.at(-1),2);
 return new TextDecoder().decode(padded.slice(0,-1));
}

test('payload encryption reproduces the RFC 8291 example byte for byte',async()=>{
 const body=await encryptPayload(fromBase64Url(rfc.plaintext),{p256dh:rfc.uaPublic,auth:rfc.auth},
  {salt:fromBase64Url(rfc.salt),senderKeys:await importKeyPair(rfc.asPublic,rfc.asPrivate,'ECDH')});
 assert.equal(toBase64Url(body.slice(0,86)),rfc.header);
 assert.equal(toBase64Url(body.slice(86)),rfc.ciphertext);
 assert.equal(await decrypt(body,rfc.uaPublic,rfc.uaPrivate,rfc.auth),'When I grow up, I want to be a watermelon');
});

test('a real send is encrypted for the phone and signed with VAPID',async()=>{
 const vapid={publicKey:rfc.asPublic,privateKey:rfc.asPrivate,subject:'mailto:garden@example.test'};
 const device={endpoint:'https://push.example.test/send/abc',p256dh:rfc.uaPublic,auth:rfc.auth};
 let request;
 const result=await sendNotification(device,'{"title":"🌸 Hello"}',{vapid,ttl:60,topic:'bloom_ready',urgency:'high'},
  async(url,init)=>{request={url:String(url),...init};return new Response(null,{status:201});});
 assert.deepEqual(result,{ok:true,gone:false,status:201});
 assert.equal(request.url,device.endpoint);
 assert.equal(request.headers['Content-Encoding'],'aes128gcm');
 assert.equal(request.headers.TTL,'60');
 assert.equal(request.headers.Topic,'bloom_ready');
 assert.equal(request.headers.Urgency,'high');
 assert.equal(await decrypt(request.body,rfc.uaPublic,rfc.uaPrivate,rfc.auth),'{"title":"🌸 Hello"}');

 const [,token,key]=request.headers.Authorization.match(/^vapid t=([^,]+), k=(.+)$/);
 assert.equal(key,vapid.publicKey);
 const [header,claims,signature]=token.split('.');
 assert.deepEqual(JSON.parse(new TextDecoder().decode(fromBase64Url(header))),{typ:'JWT',alg:'ES256'});
 const body=JSON.parse(new TextDecoder().decode(fromBase64Url(claims)));
 assert.equal(body.aud,'https://push.example.test');
 assert.equal(body.sub,vapid.subject);
 assert.ok(body.exp>Date.now()/1000&&body.exp<=Date.now()/1000+24*3600);
 const verifier=await crypto.subtle.importKey('raw',fromBase64Url(vapid.publicKey),{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
 assert.ok(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},verifier,fromBase64Url(signature),new TextEncoder().encode(`${header}.${claims}`)));
 assert.match(await vapidAuthorization('https://fcm.googleapis.com/fcm/send/x',vapid),/^vapid t=/);
});

test('dead devices are reported and bad endpoints refused',async()=>{
 const vapid={publicKey:rfc.asPublic,privateKey:rfc.asPrivate,subject:'mailto:garden@example.test'};
 const device={endpoint:'https://push.example.test/gone',p256dh:rfc.uaPublic,auth:rfc.auth};
 for(const [status,gone] of [[410,true],[404,true],[429,false]]){
  const result=await sendNotification(device,'{}',{vapid},async()=>new Response(null,{status}));
  assert.deepEqual(result,{ok:false,gone,status});
 }
 await assert.rejects(()=>sendNotification({...device,endpoint:'http://push.example.test/x'},'{}',{vapid},fetch),/https/);
 await assert.rejects(()=>encryptPayload(new Uint8Array(5000),device),/too large/);
});

test('notices name catalog items only and open the right place',()=>{
 const seed='20000000-0000-0000-0000-000000000001';
 assert.deepEqual(noticeFor('planted',{flower:'Blush rose',seed}),{title:'🌱 Labib planted a flower for you',body:'A blush rose is waiting for water.',tag:'planted',url:`/?open=flower:${seed}`,ttl:86400,urgency:'normal'});
 assert.equal(noticeFor('bloom_ready',{flower:'Honey daisy',seed:'not-an-id'}).url,'/');
 assert.deepEqual(noticeFor('garden_message',{title:'LoveGarden',body:'Hello 🌸',url:'https://example.org'}),{
  title:'LoveGarden',body:'Hello 🌸',url:'/',tag:'garden_message',ttl:86400,urgency:'normal'
 });
 assert.deepEqual(noticeFor('caretaker_sign_in',{body:'ignored'}),{
  title:'LoveGarden',body:'Mehezad signed in to the garden.',tag:'caretaker_sign_in',url:'/',ttl:600,urgency:'normal'
 });
 assert.equal(noticeFor('wish',{by:'GARDENER'}).title,'✨ Labib made a wish');
 assert.equal(noticeFor('wish',{by:'CARETAKER'}).title,'✨ Mehezad made a wish');
 assert.equal(noticeFor('purchase',{item:'Garden bench'}).body,'Garden bench is now in the garden collection.');
 assert.equal(noticeFor('gift_found',{}).body,'Your gift was found.');
 for(const kind of ['planted','watered','bloom_ready','bloom_opened','gift_hidden','gift_found','song_waiting','song_played','wish','purchase','test']){
  const notice=noticeFor(kind,{});
  assert.equal(notice.tag,kind);
  assert.ok(notice.title.length<=60&&notice.body.length<=120);
 }
});
