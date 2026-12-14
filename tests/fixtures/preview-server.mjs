// Run from the repo with a build configured for http://127.0.0.1:4175 and key "lovegarden-preview".
import {createServer} from 'node:http';
import {createHash,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {extname,relative,resolve} from 'node:path';
import {fixtureDatabase,fixtureRole,gardener,caretaker} from './isolated-db.mjs';

const host='127.0.0.1',port=Number(process.env.LOVEGARDEN_PREVIEW_PORT??4175);
const db=await fixtureDatabase();
const dist=resolve(process.env.LOVEGARDEN_PREVIEW_DIST??'dist');
const tokenMap=new Map(),fileMap=new Map(),signed=new Map(),clients=new Set();
const accounts={'labib@preview.test':gardener,'mehezad@preview.test':caretaker};
const track='https://open.spotify.com/track/11dFghVXANMlKmJXsNCbNl';
const samplePicture=await readFile(new URL('./kitten/kitten.png',import.meta.url));
const sampleNotes=[
 ['20000000-0000-0000-0000-000000000001',0,'rose','A tiny garden for two.',track,gardener+'/preview-bloom.png','A pixel kitten from the preview'],
 ['20000000-0000-0000-0000-000000000002',1,'tulip','A note waiting for its first drops of rain.',null,gardener+'/preview-seed.png','A private preview photo'],
 ['20000000-0000-0000-0000-000000000003',2,'daisy','A bloom collected on an earlier visit.',null,null,'']
];
await db.query("update public.game_clock set epoch=now()-interval '3 minutes'");
await fixtureRole(db,gardener);
for(const name of ['preview-bloom.png','preview-seed.png','preview-gift.png']){
 const path=gardener+'/'+name;
 await db.query("insert into storage.objects(bucket_id,name) values('memories',$1)",[path]);
 fileMap.set('memories/'+path,{bytes:samplePicture,mime:'image/png'});
}
for(const note of sampleNotes)await db.query('select public.plant_seed($1,$2,$3,$4,$5,$6,$7)',note);
await db.query("select public.hide_gift('30000000-0000-0000-0000-000000000001',0,'letter','A little surprise for later',null,$1,'A preview gift photo')",[gardener+'/preview-gift.png']);
await db.exec('reset role');
await db.exec("update public.seeds set watered_at=clock_timestamp()-interval '1 day' where spot in (0,2); update public.seeds set opened_at=clock_timestamp()-interval '2 hours' where spot=2");
await db.query("insert into public.wallets(user_id,balance) values($1,1500)",[caretaker]);
if(process.env.LOVEGARDEN_DECORATED_DEMO==='1')await db.query(
 "insert into public.inventory(id,user_id,catalog_id) values($1,$2,'bench'),($3,$2,'flower-cart'),($4,$2,'koi-pond')",
 ['40000000-0000-0000-0000-000000000011',caretaker,'40000000-0000-0000-0000-000000000012','40000000-0000-0000-0000-000000000013']);

const orphan='90000000-0000-0000-0000-000000000001.mp3';
await db.exec("update private.dedication_cleanup_window set ready_at=clock_timestamp()-interval '1 hour'");
await db.query("insert into storage.objects(bucket_id,name,created_at) values('dedications',$1,now()-interval '8 days')",[orphan]);
const sampleTrack={bytes:await readFile(resolve('public/audio/soundtrack/window-at-one.mp3')),mime:'audio/mpeg'};
fileMap.set('dedications/'+orphan,sampleTrack);

const tables=new Set('seeds gifts garden_flowers garden_gifts flower_content gift_content boombox_scene decorations store_catalog profiles fashion_catalog fashion_variants fashion_ownership character_wardrobe inventory wallets point_transactions'.split(' '));
const rpcs=new Set('garden_clock plant_seed hide_gift water_seed open_memory remove_seed purchase place_decoration place_decoration_at purchase_fashion equip_fashion set_angry_mode set_rainbow_mode set_no_data_mode queue_mp3 dedication_offer authorize_dedication dedication_receipt publish_boombox_scene listen_to_dedication ack_mp3 boombox_history_page dedication_cleanup_candidates'.split(' '));
const events={
 plant_seed:[['seeds','INSERT']],water_seed:[['seeds','UPDATE']],remove_seed:[['seeds','UPDATE']],
 hide_gift:[['gifts','INSERT']],open_memory:[['seeds','UPDATE'],['gifts','UPDATE'],['wallets','UPDATE']],
 purchase:[['inventory','INSERT'],['wallets','UPDATE']],purchase_fashion:[['fashion_ownership','INSERT'],['wallets','UPDATE']],
 place_decoration:[['decorations','UPDATE']],place_decoration_at:[['decorations','UPDATE']],equip_fashion:[['character_wardrobe','UPDATE']],
 dedication_receipt:[['boombox_scene','UPDATE']],publish_boombox_scene:[['boombox_scene','UPDATE']],
 set_angry_mode:[['game_clock','UPDATE']],set_rainbow_mode:[['game_clock','UPDATE']],set_no_data_mode:[['game_clock','UPDATE']]
};
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.mp3':'audio/mpeg','.woff2':'font/woff2'};
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
const fail=(res,status,message)=>json(res,status,{message,code:String(status),error:message,statusCode:String(status)});
const readBody=async req=>{
 const chunks=[];
 let total=0;
 for await(const chunk of req){total+=chunk.length;if(total>26*1024*1024)throw Error('File too large');chunks.push(chunk);}
 return Buffer.concat(chunks);
};
const body=async req=>JSON.parse((await readBody(req)).toString()||'{}');
const authToken=req=>req.headers.authorization?.replace(/^Bearer /i,'');
const lookup=req=>tokenMap.get(authToken(req));
let tail=Promise.resolve();
function database(account,operation,service=false){
 const next=tail.then(async()=>{
  await fixtureRole(db,account?.id,service?'service_role':account?'authenticated':'anon',account?.session);
  return operation();
 });
 tail=next.catch(()=>{});
 return next;
}

async function login(email){
 const id=accounts[email],session=randomUUID();
 const user={id,email,aud:'authenticated',role:'authenticated',app_metadata:{provider:'email'},user_metadata:{},created_at:new Date().toISOString()};
 const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
 const exp=Math.floor(Date.now()/1000)+3600;
 const access_token=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:id,session_id:session,role:'authenticated',exp})+'.'+randomUUID();
 const refresh_token=randomUUID(),record={id,user,session,access_token,refresh_token,token_type:'bearer',expires_at:exp,expires_in:3600};
 await database(null,async()=>{await db.exec('reset role');await db.query('insert into auth.sessions values($1,$2,clock_timestamp())',[session,id]);});
 tokenMap.set(access_token,record);tokenMap.set(refresh_token,record);
 return record;
}

function binary(req,res,{bytes,mime}){
 const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range??'');
 const start=range?Number(range[1]):0,end=range?.[2]?Math.min(Number(range[2]),bytes.length-1):bytes.length-1;
 if(start>end){res.writeHead(416,{'Content-Range':'bytes */'+bytes.length});res.end();return;}
 res.writeHead(range?206:200,{'Content-Type':mime,'Accept-Ranges':'bytes','Content-Length':end-start+1,
  ...(range?{'Content-Range':'bytes '+start+'-'+end+'/'+bytes.length}:{})});
 res.end(req.method==='HEAD'?undefined:bytes.subarray(start,end+1));
}

const server=createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://'+host+':'+port),path=decodeURIComponent(url.pathname),account=lookup(req);
  if(path==='/__touches/dedication'&&req.method==='POST'&&process.env.LOVEGARDEN_TOUCHES_PREVIEW==='1'){
   if(account?.id!==gardener)return fail(res,403,'Use the preview gardener account');
   const name=randomUUID()+'.mp3';
   await database(account,()=>db.transaction(async tx=>{
    await tx.query("insert into storage.objects(bucket_id,name) values('dedications',$1)",[name]);
    await tx.query('select public.queue_mp3($1,$2)',[name,'Window at One']);
   }));
   fileMap.set('dedications/'+name,sampleTrack);
   return json(res,200,{queued:true});
  }
  if(path==='/auth/v1/token'){
   const input=await body(req);
   if(url.searchParams.get('grant_type')==='refresh_token'){
    const refreshed=tokenMap.get(input.refresh_token);
    return refreshed?json(res,200,refreshed):fail(res,400,'Invalid preview session');
   }
   if(!Object.hasOwn(accounts,input.email)||input.password!=='preview-garden')return fail(res,400,'Use a preview account');
   return json(res,200,await login(input.email));
  }
  if(path==='/auth/v1/user')return account?json(res,200,account.user):fail(res,401,'Sign in to the preview');
  if(path==='/auth/v1/logout'){if(account){tokenMap.delete(account.access_token);tokenMap.delete(account.refresh_token);}res.writeHead(204);return res.end();}
  if(path.startsWith('/rest/v1/rpc/')){
   const name=path.split('/').at(-1);
   if(!rpcs.has(name)||req.method!=='POST')return fail(res,404,'Unknown preview action');
   const args=Object.entries(await body(req));
   if(args.some(([name])=>!/^p_[a-z_]+$/.test(name)))return fail(res,400,'Unknown argument');
   const placeholders=args.map(([name],i)=>name+' => $'+(i+1)).join(',');
   const data=await database(account,async()=>{
    const values=args.map(([,value])=>value);
    if(['boombox_history_page','dedication_cleanup_candidates'].includes(name))return (await db.query('select * from public.'+name+'('+placeholders+')',values)).rows;
    return (await db.query('select public.'+name+'('+placeholders+') as value',values)).rows[0]?.value??null;
   },authToken(req)==='lovegarden-preview-service');
   for(const [table,event] of events[name]??[])notify(table,event);
   return json(res,200,data);
  }
  if(path.startsWith('/rest/v1/')){
   const table=path.split('/').at(-1);
   if(!tables.has(table)||req.method!=='GET')return fail(res,404,'Unknown preview table');
   const clauses=[],params=[];
   for(const [name,value] of url.searchParams){
    if(value.startsWith('eq.')&&/^[a-z_]+$/.test(name)){params.push(value.slice(3));clauses.push(name+'=$'+params.length);}
   }
   const order=url.searchParams.get('order')==='id.asc'?' order by id':'';
   const limit=Math.min(Number(url.searchParams.get('limit')??1000)||1000,1000);
   const offset=Math.max(Number(url.searchParams.get('offset')??0)||0,0);
   params.push(limit,offset);
   const where=clauses.length?' where '+clauses.join(' and '):'';
   const rows=await database(account,async()=>(await db.query('select * from public.'+table+where+order+' limit $'+(params.length-1)+' offset $'+params.length,params)).rows);
   return json(res,200,rows);
  }
  if(path==='/storage/v1/object/dedications'&&req.method==='DELETE'&&authToken(req)==='lovegarden-preview-service'){
   const {prefixes}=await body(req);
   await database(null,async()=>{
    await db.exec('reset role');
    await db.query("delete from storage.objects where bucket_id='dedications' and name=any($1::text[])",[prefixes]);
    for(const name of prefixes)fileMap.delete('dedications/'+name);
   });
   return json(res,200,prefixes.map(name=>({name})));
  }
  const storage=/^\/storage\/v1\/object\/(?:(sign|info|authenticated)\/)?(memories|dedications)\/(.+)$/.exec(path);
  if(storage){
   const [,action,bucket,name]=storage,key=bucket+'/'+name;
   if(action==='sign'&&req.method==='GET'){
    const grant=signed.get(url.searchParams.get('token')),media=fileMap.get(key);
    return grant?.key===key&&grant.expires>Date.now()&&media?binary(req,res,media):fail(res,404,'Preview file unavailable');
   }
   if(!action&&req.method==='POST'){
    const bytes=await readBody(req);
    await database(account,()=>db.query('insert into storage.objects(bucket_id,name) values($1,$2)',[bucket,name]));
    fileMap.set(key,{bytes,mime:req.headers['content-type']??'audio/mpeg'});
    return json(res,200,{Key:key,Id:randomUUID()});
   }
   const found=await database(account,async()=>(await db.query('select id from storage.objects where bucket_id=$1 and name=$2',[bucket,name])).rows[0]);
   if(!found||!fileMap.has(key))return fail(res,404,'Preview file unavailable');
   if(action==='sign'&&req.method==='POST'){
    const input=await body(req),token=randomUUID();
    signed.set(token,{key,expires:Date.now()+Math.min(input.expiresIn,7200)*1000});
    return json(res,200,{signedURL:'/object/sign/'+key+'?token='+token});
   }
   if(action==='info')return json(res,200,found);
   return binary(req,res,fileMap.get(key));
  }
  const file=resolve(dist,'.'+(['/', '/login'].includes(path)?'/index.html':path));
  if(relative(dist,file).startsWith('..'))return fail(res,404,'File unavailable');
  try{return binary(req,res,{bytes:await readFile(file),mime:types[extname(file)]??'application/octet-stream'});}
  catch{return fail(res,404,'File unavailable');}
 }catch(error){
  const status=error.code==='42501'?403:error.code==='23505'?409:400;
  json(res,status,{code:error.code??String(status),message:error.message,statusCode:String(status)});
 }
});

// Only the small Phoenix subset used by the browser client. Payload rows stay empty;
// the client must re-read the affected tables under its own database role.
function frame(value){
 const bytes=Buffer.from(JSON.stringify(value));
 const header=bytes.length<126?Buffer.from([0x81,bytes.length]):Buffer.from([0x81,126,bytes.length>>8,bytes.length&255]);
 return Buffer.concat([header,bytes]);
}
server.on('upgrade',(req,socket,initial)=>{
 if(!req.url.startsWith('/realtime/v1/websocket?')||!req.headers['sec-websocket-key']){socket.destroy();return;}
 const key=createHash('sha1').update(req.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
 socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+key+'\r\n\r\n');
 const client={socket,feed:[],id:null,topic:null,join:null};
 clients.add(client);
 let buffer=Buffer.alloc(0);
 function receive(chunk){
  buffer=Buffer.concat([buffer,chunk]);
  while(buffer.length>=2){
   const opcode=buffer[0]&15,shortLength=buffer[1]&127;
   if(opcode===8||shortLength===127){socket.end();return;}
   const head=shortLength===126?4:2;
   if(buffer.length<head+4)return;
   const length=head===4?buffer.readUInt16BE(2):shortLength;
   if(buffer.length<head+4+length)return;
   const mask=buffer.subarray(head,head+4),data=Buffer.from(buffer.subarray(head+4,head+4+length));
   buffer=buffer.subarray(head+4+length);
   if(opcode!==1)continue;
   for(let i=0;i<data.length;i++)data[i]^=mask[i%4];
   const [join,ref,topic,event,payload]=JSON.parse(data.toString());
   let response={};
   if(event==='phx_join'){
    client.join=ref;client.topic=topic;
    client.id=tokenMap.get(payload.access_token)?.id;
    client.feed=(payload.config?.postgres_changes??[]).map((change,i)=>({...change,id:i+1}));
    response={postgres_changes:client.feed};
   }else if(event==='access_token')client.id=tokenMap.get(payload.access_token)?.id;
   else if(event==='phx_leave')client.feed=[];
   socket.write(frame([join,ref,topic,'phx_reply',{status:'ok',response}]));
  }
 }
 if(initial.length)receive(initial);
 socket.on('data',chunk=>{try{receive(chunk);}catch{socket.destroy();}});
 socket.on('error',()=>clients.delete(client));socket.on('close',()=>clients.delete(client));
});
function notify(table,event){
 for(const client of clients){
  if(['inventory','wallets'].includes(table)&&client.id!==caretaker)continue;
  if(table==='fashion_ownership'&&client.id!==gardener&&client.id!==caretaker)continue;
  const ids=client.feed.filter(change=>change.table===table&&['*',event].includes(change.event)).map(change=>change.id);
  if(!ids.length)continue;
  const data={schema:'public',table,type:event,commit_timestamp:new Date().toISOString(),columns:[],record:{},old_record:{}};
  client.socket.write(frame([client.join,null,client.topic,'postgres_changes',{ids,data}]));
 }
}
server.listen(port,host,()=>console.log('Isolated LoveGarden preview on http://'+host+':'+port));
