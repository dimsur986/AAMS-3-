/* V4 transport: browser uses public key, all business authorization remains server-side. */
'use strict';
let aamsClient=null,refreshInFlight=null;
function configV4(){
 const c=window.AAMS_CONFIG||{},u=String(c.SUPABASE_URL||'').replace(/\/$/,'');
 if(!/^https:\/\/[a-z0-9.-]+$/i.test(u)||!c.SUPABASE_KEY||/GANTI_/i.test(u+c.SUPABASE_KEY))throw new Error('Supabase belum dikonfigurasi. Isi config.js sesuai panduan instalasi.');
 if(c.SUPABASE_KEY.startsWith('sb_secret_'))throw new Error('Gunakan publishable key, bukan secret key.');
 return {url:u,key:c.SUPABASE_KEY};
}
function clientV4(){const c=configV4();if(!aamsClient){if(!window.supabase)throw new Error('Library Supabase belum termuat.');aamsClient=window.supabase.createClient(c.url,c.key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});}return aamsClient;}
function saveAuthV4(r){
 State.token=r.token;store.set('aams_v4_token',r.token,true);
 if(r.refreshToken)store.set('aams_v4_refresh',r.refreshToken,true);
 if(r.expiresAt)store.set('aams_v4_exp',String(r.expiresAt),true);
}
function clearAuthV4(){['aams_v4_token','aams_v4_refresh','aams_v4_exp'].forEach(k=>store.del(k));}
async function refreshAuthV4(){
 if(refreshInFlight)return refreshInFlight;
 refreshInFlight=(async()=>{const c=configV4(),rt=store.get('aams_v4_refresh',true);if(!rt)return false;
 const response=await fetch(c.url+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:c.key,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:rt})});
 if(!response.ok)return false;
 const s=await response.json();if(!s.access_token)return false;
 saveAuthV4({token:s.access_token,refreshToken:s.refresh_token,expiresAt:s.expires_at||Math.floor(Date.now()/1000)+s.expires_in});return true;
 })();
 try{return await refreshInFlight;}finally{refreshInFlight=null;}
}
async function callV4(action,data,tokenOverride){
 const c=configV4(),publicCall=tokenOverride===''||['login','getPublicAsset','submitPublicAssetReport','submitIncidentGuestV312','incidentHealthV312'].includes(action);
 let token=publicCall?'':State.token||tokenOverride||'';
 if(token&&Number(store.get('aams_v4_exp',true)||0)<Date.now()/1000+45){
  if(await refreshAuthV4())token=State.token;else return {ok:false,unauthorized:true,code:'INCIDENT_SESSION_EXPIRED',error:'Sesi berakhir. Silakan login kembali.'};
 }
 const send=async(t)=>{const res=await fetch(c.url+'/functions/v1/aams',{method:'POST',headers:{apikey:c.key,'Content-Type':'application/json'},body:JSON.stringify({action,data:data||{},token:t})});if(!res.ok)throw new Error('Server Supabase tidak tersedia (HTTP '+res.status+'). Periksa koneksi/deployment.');return res.json();};
 let result=await send(token);if(token&&result.unauthorized&&await refreshAuthV4())result=await send(State.token);
 if(action==='login'&&result.ok)saveAuthV4(result);
 return result;
}
async function uploadV4(assetId,purpose,files,tokenOverride){
 if(!files.length)return '';
 const prep=await rawCall('prepareUpload',{assetId,purpose,files:files.map(m=>({name:m.file.name,mime:m.file.type,size:m.file.size,duration:m.duration||0}))},tokenOverride);
 if(!prep.ok){const e=new Error(prep.error);e.unauthorized=!!prep.unauthorized;throw e;}
 const storage=clientV4().storage.from('aams-private');
 // Sequential upload to avoid excessive browser memory/network load.
 for(let i=0;i<files.length;i++){
  const f=prep.files[i],{error}=await storage.uploadToSignedUrl(f.path,f.token,files[i].file,{contentType:files[i].file.type});
  if(error)throw new Error('Gagal unggah '+files[i].file.name+'. Coba ulangi dengan koneksi stabil.');
 }
 return prep.batchId;
}
