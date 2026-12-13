import {createClient} from '@supabase/supabase-js';

const flags=new Set(process.argv.slice(2));
const apply=flags.delete('--apply');
if(flags.size)throw new Error('Usage: node scripts/cleanup-dedications.mjs [--apply]');
const url=new URL(process.env.LOVEGARDEN_LOCAL_SUPABASE_URL??'http://127.0.0.1:54321');
if(url.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.username||url.password){
 throw new Error('Use an isolated local Supabase URL.');
}
const key=process.env.LOVEGARDEN_LOCAL_SERVICE_ROLE_KEY;
if(!key)throw new Error('Set LOVEGARDEN_LOCAL_SERVICE_ROLE_KEY to the local Supabase admin key.');
const supabase=createClient(url.origin,key,{auth:{persistSession:false,autoRefreshToken:false}});
const {data,error}=await supabase.rpc('dedication_cleanup_candidates',{p_apply:apply});
if(error)throw error;
const paths=data.map(({path})=>path);
console.log(JSON.stringify({mode:apply?'apply':'dry run',paths},null,2));
if(apply&&paths.length){
 const removed=await supabase.storage.from('dedications').remove(paths);
 if(removed.error)throw removed.error;
}
