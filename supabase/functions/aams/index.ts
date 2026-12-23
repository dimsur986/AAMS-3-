// API V4: native Supabase Auth, private Storage, atomic PostgreSQL writes.
import { createClient } from 'npm:@supabase/supabase-js@2.89.0';
import { createEngine, HEADERS } from './engine.mjs';
const url=Deno.env.get('SUPABASE_URL')!, service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, anon=Deno.env.get('SUPABASE_ANON_KEY')!;
const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
const bucket=db.storage.from('aams-private');
const authClient=()=>createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store'};
const reply=(v:any)=>Response.json(v,{headers:cors});
const fail=(message:string)=>{throw new Error(message)};
const trim=(x:any,n=200)=>String(x??'').trim().slice(0,n);
const roles=['SUPER_ADMIN','PJR','NIC','PERAWAT'];
const role=(r:string)=>({'Perawat Anestesi':'PERAWAT','Admin Instalasi Anestesi':'PJR','Teknisi Medis / Kalibrasi':'LEGACY_DISABLED'} as any)[r]||r;
const isAdmin=(s:any)=>s?.role==='SUPER_ADMIN';
const userSafe=(u:any)=>({id:u.id,name:u.name,username:u.username,role:role(u.role),unit:u.unit});
const password=(v:any)=>{if(typeof v!=='string'||v.length<8||v.length>72||new TextEncoder().encode(v).length>72)fail('Password 8–72 byte diperlukan.');return v;};
const cleanName=(x:any)=>trim(x,120).replace(/[^a-zA-Z0-9._-]/g,'_')||'lampiran';
const rpc=async(name:string,args:any)=>{const {data,error}=await db.rpc(name,args);if(error)throw new Error('Operasi database gagal. Periksa konfigurasi atau hubungi admin.');return data;};
const snapshot=(kinds:string[]|null=null)=>rpc('aams_snapshot',{p_kinds:kinds});
const commit=async(s:any,e:any,batch:string|null=null)=>rpc('aams_commit',{p_revision:s.revision,p_changes:e.changes(),p_batch:batch});
const limit=async(key:string,n:number,seconds:number)=>{if(!await rpc('aams_limit',{p_key:key,p_max:n,p_seconds:seconds}))fail('Batas permintaan sementara tercapai. Coba kembali nanti.');};
const hash=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
const getSession=(rows:any,authId:string)=>{const u=(rows.Users||[]).find((x:any)=>x.authId===authId&&x.active==='Aktif'&&roles.includes(role(x.role)));return u?userSafe(u):null;};
const getProfile=(rows:any,id:string)=>(rows.Users||[]).find((u:any)=>u.id===id);
const errors=(msg:string)=>({ok:false,error:msg});
// X-Forwarded-For is a header a caller can set themselves; a standards-compliant
// proxy chain appends (never overwrites) the address it actually saw, so the
// *last* entry is the one added by Supabase's own edge network, while [0] would
// be whatever value an attacker chose to send. Taking the first entry would let
// a caller forge the key used for IP-based rate limiting.
const clientIp=(h:string|null)=>{const parts=String(h||'').split(',').map(x=>x.trim()).filter(Boolean);return parts.length?parts[parts.length-1]:'unknown';};
const unauthorized=()=>({ok:false,unauthorized:true,code:'INCIDENT_SESSION_EXPIRED',error:'Sesi berakhir atau akun tidak aktif. Silakan login kembali.'});
const publicActions=new Set(['getPublicAsset','submitPublicAssetReport','submitIncidentGuestV312','incidentHealthV312']);
const allowedTypes=['image/jpeg','image/png','image/webp','video/mp4','video/webm'];
const baseKinds=['Users','RolePermissions','RoleDelegations'];
// Only load required tables for each operation; dashboard/export uses all.
const actionKinds:Record<string,string[]>={
 getPublicAsset:['Assets','Settings','AssetReports','Maintenance'],
 submitPublicAssetReport:['Assets'],submitIncidentGuestV312:['Assets','AssetReports'],
 submitIncidentV31:['Assets','AssetReports'],prepareUpload:['Assets'],
 saveAsset:['Assets','Maintenance','Mutations','Loans','AssetReports'],
 deleteAsset:['Assets','Loans','AssetReports','Maintenance','StockOpnames','StockOpnameDetails','ApprovalLogs'],restoreAsset:['Assets','Loans'],purgeAsset:['Assets','Maintenance','Mutations','Loans','AssetReports','StockOpnameDetails','Documents','ApprovalLogs'],saveMaintenance:['Assets','Maintenance'],updateMaintenanceStatus:['Assets','Maintenance'],
 submitAssetReport:['Assets'],verifyAssetReport:['Assets','AssetReports','Maintenance','Mutations'],rejectAssetReport:['AssetReports'],
 resolveAssetReport:['AssetReports','Maintenance'],saveMutation:['Assets','Mutations'],saveLoan:['Assets','Loans','Maintenance','AssetReports'],returnLoan:['Assets','Loans'],
 importAssetsBatch:['Assets'],saveSettings:['Settings'],savePermission:['RolePermissions'],delegateRole:['Users','Settings'],endDelegation:['RoleDelegations'],
 startStock:['Assets','StockOpnames'],checkStock:['StockOpnames','StockOpnameDetails'],closeStock:['StockOpnames','StockOpnameDetails'],
 uploadDocument:['Assets','Documents'],verifyDocument:['Assets','Documents'],downloadDocument:['Documents'],markNotification:['Notifications'],
 requestTransaction:['Assets','ApprovalLogs'],approveTransaction:['ApprovalLogs','Assets','Loans','Maintenance','AssetReports','Mutations'],
 incidentMediaV31:['AssetReports','ReportAttachments','ReportActivities'],saveUser:['Users'],updateUser:['Users'],changePassword:['Users'],cleanupUploads:[]
};
function filesValid(files:any,purpose:string){
 if(!Array.isArray(files)||!files.length||files.length>6)fail('Lampiran tidak valid.');
 let photos=0,videos=0,total=0;
 for(const f of files){
  const type=String(f.mime),vid=type.startsWith('video/'),size=Number(f.size);
  if(!Number.isInteger(size)||size<1)fail('Ukuran lampiran tidak valid.');
  if(purpose==='document'){if(files.length!==1||!['application/pdf','image/jpeg','image/png'].includes(type)||size>5*1048576)fail('Dokumen PDF/JPG/PNG maksimal 5 MB.');}
  else{if(!allowedTypes.includes(type)||(vid?++videos>1:++photos>5)||size>(vid?20:5)*1048576)fail('Batas jenis/jumlah/ukuran media terlampaui.');if(vid&&(!Number.isFinite(Number(f.duration))||Number(f.duration)<=0||Number(f.duration)>30))fail('Video maksimal 30 detik.');}
  total+=size;
 }
 if(total>25*1048576)fail('Total lampiran maksimal 25 MB.');
}
// Client-declared mime/size is confirmed against Storage object metadata elsewhere;
// this additionally confirms the bytes on disk actually start with that format's
// own signature, so a renamed/relabeled file cannot pass as an allowed type.
function magicOk(mime:string,b:Uint8Array){
 const hex=(s:number,e:number)=>Array.from(b.slice(s,e),(x:number)=>x.toString(16).padStart(2,'0')).join('');
 const ascii=(s:number,e:number)=>Array.from(b.slice(s,e),(x:number)=>String.fromCharCode(x)).join('');
 switch(mime){
  case 'image/jpeg':return hex(0,3)==='ffd8ff';
  case 'image/png':return hex(0,8)==='89504e470d0a1a0a';
  case 'image/webp':return ascii(0,4)==='RIFF'&&ascii(8,12)==='WEBP';
  case 'video/mp4':return ascii(4,8)==='ftyp';
  case 'video/webm':return hex(0,4)==='1a45dfa3';
  case 'application/pdf':return ascii(0,4)==='%PDF';
  default:return false;
 }
}
async function fileHeader(path:string){
 const {data,error}=await bucket.download(path);if(error||!data)fail('Gagal memeriksa lampiran.');
 return new Uint8Array(await (data as Blob).arrayBuffer());
}
async function prepare(rows:any,d:any,s:any,ip:string){
 const purpose=d.purpose==='document'?'document':'incident';
 if(purpose==='document'&&!s)fail('Login diperlukan.');
 const asset=(rows.Assets||[]).find((a:any)=>a.id===d.assetId);if(!asset)fail('Aset tidak ditemukan.');
 const e=createEngine(rows,s);if(s&&!e.permitted(purpose==='document'?'uploadDocument':'submitAssetReport',d))fail('Akses ditolak.');
 if(asset.status==='Diarsipkan'&&(purpose!=='document'||!s||(!e.permitted('deleteAsset',d)&&!e.permitted('restoreAsset',d))))fail('Aset diarsipkan; hanya petugas arsip dapat mengunggah dokumen pengarsipan.');
 filesValid(d.files,purpose);
 const owner=s?'user:'+s.id:'guest:'+asset.id;
 await limit('upload:'+owner,5,600);await limit('upload-global:'+(!s?'guest':'staff'),60,86400);if(!s)await limit('upload-ip:'+ip,10,3600);
 const id=crypto.randomUUID();const files=d.files.map((f:any,i:number)=>({name:cleanName(f.name),mime:f.mime,size:Number(f.size),duration:Number(f.duration)||0,path:'uploads/'+id+'/'+i+'_'+cleanName(f.name)}));
 const {error}=await db.from('aams_upload_batches').insert({id,owner_key:owner,purpose,asset_id:asset.id,files});if(error)fail('Gagal menyiapkan media.');
 const signed=await Promise.all(files.map(async(f:any)=>{const {data,error}=await bucket.createSignedUploadUrl(f.path,{upsert:false});if(error)fail('Gagal menyiapkan izin unggah.');return {...f,token:data.token};}));
 return {ok:true,batchId:id,files:signed};
}
async function getBatch(batchId:any,owner:string,purpose:string,assetId:string){
 if(!batchId)return null;if(!/^[0-9a-f-]{36}$/i.test(String(batchId)))fail('ID lampiran tidak valid.');
 const {data:b,error}=await db.from('aams_upload_batches').select('*').eq('id',batchId).maybeSingle();
 if(error||!b||b.owner_key!==owner||b.purpose!==purpose||b.asset_id!==assetId||b.consumed||Date.parse(b.expires_at)<=Date.now())fail('Izin unggah tidak valid atau kedaluwarsa.');
 filesValid(b.files,purpose);
 // Validate object metadata via Storage listing, not user-provided size or name.
 const {data:objects,error:se}=await bucket.list('uploads/'+b.id,{limit:10});if(se)fail('Gagal memeriksa lampiran.');
 for(const f of b.files){
  const obj=objects?.find(x=>x.name===f.path.split('/').pop());
  if(!obj||Number(obj.metadata?.size)!==f.size||String(obj.metadata?.mimetype)!==f.mime)fail('Lampiran belum lengkap atau format/ukuran tidak cocok.');
  // Metadata above is still only what Storage recorded from the client's declared
  // Content-Type at upload time; read the real bytes back and check the format's
  // own signature so a mislabeled file cannot pass as an allowed type.
  if(!magicOk(f.mime,await fileHeader(f.path)))fail('Isi lampiran tidak sesuai format yang diklaim.');
 }
 return b;
}
function incident(e:any,d:any,s:any,b:any){
 const a=(e.rows.Assets||[]).find((a:any)=>a.id===d.assetId&&a.status!=='Diarsipkan');if(!a)fail('Aset tidak ditemukan.');
 if(s&&!e.permitted('submitAssetReport',d))fail('Akses ditolak.');
 const name=s?s.name:trim(d.reporterName,120),unit=s?s.unit:trim(d.reporterUnit,120),rrole=s?s.role:trim(d.reporterRole,80),desc=trim(d.description,2000),category=trim(d.categoryIssue,100),condition=trim(d.observedCondition,100);
 if(!name||!unit||!rrole||!desc||!category||!['Gangguan fungsi','Tidak berfungsi','Diduga tidak aman','Belum dipastikan'].includes(condition))fail('Lengkapi identitas, kondisi alat dan kronologi.');
 const id='RPT-'+(b?.id||d.requestId),ts=e.nowIso();
 const rec={id,reportDate:e.todayIso(),assetId:a.id,assetCode:a.assetCode,assetName:a.assetName,location:a.location,categoryIssue:category,description:desc,reporterName:name,reporterRole:rrole,reporterId:s?.id||'',reporterUnit:unit,observedCondition:condition,initialActions:trim(d.initialActions,500),status:'Baru',source:s?'Internal-Petugas':'Publik-QR',reportType:'Kerusakan',createdAt:ts};
 e.appendObject('AssetReports',rec);for(const f of b?.files||[])e.appendObject('ReportAttachments',{id:e.generateId('ATT'),reportId:id,fileId:f.path,name:f.name,mime:f.mime,size:f.size,createdAt:ts});
 e.incidentActivity(id,name,'SUBMITTED','Laporan baru');e.appendAudit(name,'Pelaporan','CREATE_REPORT',id,'Sukses');return {ok:true,report:{id}};
}
async function signedRead(path:string,name:string){
 if(!path.startsWith('uploads/'))return {legacy:true,url:'https://drive.google.com/open?id='+encodeURIComponent(path)};
 const {data,error}=await bucket.createSignedUrl(path,120,{download:name});if(error)fail('File tidak ditemukan atau belum tersedia.');
 return {url:data.signedUrl,legacy:false};
}
function exportRows(rows:any){
 const all:any={};for(const kind of Object.keys(HEADERS)){all[kind]=(rows[kind]||[]).map((r:any)=>{let v={...r};if(kind==='Users'){delete v.authId;delete v.authEmail;delete v.passwordHash;}return v;});}return all;
}
function importLegacy(e:any,d:any,s:any){
 if(!isAdmin(s))fail('Khusus Super Administrator.');
 const data=d.sheets;if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).some(k=>!Object.hasOwn(HEADERS,k)))fail('Workbook bukan backup AAMS.');
 if(!(data.Assets||[]).length)fail('Sheet Assets wajib berisi data.');
 const rows=e.rows;
 for(const k of Object.keys(HEADERS))if(!['Users','Settings','Roles','AuditLogs'].includes(k)&&(rows[k]||[]).length)fail('Migrasi hanya pada database operasional kosong.');
 if((rows.Users||[]).length!==1)fail('Migrasi hanya boleh saat satu admin awal tersedia.');
 let count=0;const seen=new Set<string>();const bootstrap=getProfile(rows,s.id);
 const legacyAdmins=(data.Users||[]).filter((r:any)=>role(r.role)==='SUPER_ADMIN');
 if(legacyAdmins.length>1)fail('Workbook berisi lebih dari satu Super Administrator.');
 if(legacyAdmins.length&&trim(legacyAdmins[0].username).toLowerCase()!==bootstrap.username.toLowerCase())fail('Username admin lama harus sama dengan akun bootstrap agar ID lama terjaga.');
 for(const [kind,items] of Object.entries(data) as [string,any[]][]){
  if(!Array.isArray(items))fail('Sheet '+kind+' tidak valid.');
  for(const r of items){
   if(++count>15000)fail('Maksimal 15.000 baris per migrasi.');
   const key=trim(kind==='Settings'?r.key:r.id,300);
   if(!key||seen.has(kind+'|'+key))fail('ID kosong/duplikat di '+kind);seen.add(kind+'|'+key);
   const v:any={};for(const h of HEADERS[kind])v[h]=r[h]??'';if(kind==='Settings'){if(!['hospitalName','departmentName','calibrationAlertDays','defaultLocations'].includes(key))continue;v.key=key;}else v.id=key;
   if(kind==='Users'){
    v.username=trim(v.username).toLowerCase();if(!v.username||!v.name)fail('Data pengguna tidak lengkap.');
    if(role(v.role)==='SUPER_ADMIN'||(!legacyAdmins.length&&v.username===bootstrap.username)){e.deleteRowById('Users',bootstrap.id);v.role='SUPER_ADMIN';v.authId=bootstrap.authId;v.authEmail=bootstrap.authEmail;v.active='Aktif';}
    else{if(v.username===bootstrap.username)fail('Username lama bertabrakan dengan admin bootstrap.');v.role=roles.includes(role(v.role))?role(v.role):'PERAWAT';v.authId='';v.authEmail='';v.active='Nonaktif';}
   }
   if(kind==='Assets'&&(!trim(v.assetCode)||!trim(v.assetName)))fail('Kode/nama aset kosong.');
   if(!e.updateRowById(kind,key,v))e.appendObject(kind,v);
  }
 }
 e.appendAudit(s.name,'Migrasi','IMPORT_LEGACY','Migrasi '+count+' baris','Sukses');return {ok:true,count};
}
async function createAuth(username:string,pwd:string){
 const email=username.includes('@')?username:'aams-'+(await hash(username)).slice(0,40)+'@example.com';
 const {data,error}=await db.auth.admin.createUser({email,password:pwd,email_confirm:true});if(error||!data.user)fail('Gagal membuat akun Auth. Periksa username/email atau akun yang sudah ada.');
 return {authId:data.user.id,authEmail:email};
}
async function writeUser(action:string,d:any,s:any,snap:any,e:any){
 if(!isAdmin(s))fail('Khusus Super Administrator.');
 const users=snap.rows.Users||[];
 if(action==='saveUser'){
  const name=trim(d.name,120),username=trim(d.username,150).toLowerCase(),r=trim(d.role),pwd=password(d.password);
  if(!name||!username||!['PJR','NIC','PERAWAT'].includes(r)||users.some((u:any)=>u.username.toLowerCase()===username))fail('Nama/username/role tidak valid atau sudah digunakan.');
  const auth=await createAuth(username,pwd);
  try{const rec={id:e.generateId('USR'),name,username,role:r,unit:trim(d.unit,120)||'Instalasi Anestesi RSUA',active:'Aktif',createdAt:e.nowIso(),...auth};e.appendObject('Users',rec);e.appendAudit(s.name,'Pengguna','CREATE_USER',username,'Sukses');if(!await commit(snap,e)){await db.auth.admin.deleteUser(auth.authId);fail('Data berubah bersamaan. Coba lagi.');}}
  catch(err){throw err;}return {ok:true};
 }
 const old=users.find((u:any)=>u.id===d.id);if(!old)fail('Pengguna tidak ditemukan.');
 const name=d.name===undefined?old.name:trim(d.name,120),r=d.role===undefined?old.role:trim(d.role),active=d.active===undefined?old.active:trim(d.active);
 if(!name||!['Aktif','Nonaktif'].includes(active)||!roles.includes(r))fail('Data pengguna tidak valid.');
 if(old.role==='SUPER_ADMIN'?(r!=='SUPER_ADMIN'||active!=='Aktif'):r==='SUPER_ADMIN')fail('Super Administrator tunggal tidak dapat diganti melalui menu.');
 let auth={authId:old.authId,authEmail:old.authEmail};const pwd=d.password?password(d.password):null;
 let created=false;if(!auth.authId&&pwd){auth=await createAuth(old.username,pwd);created=true;}
 if(active==='Aktif'&&!auth.authId)fail('Set password baru untuk mengaktifkan pengguna migrasi.');
 try{e.updateRowById('Users',old.id,{...old,name,role:r,active,...auth});e.appendAudit(s.name,'Pengguna','UPDATE_USER',old.username,'Sukses');if(!await commit(snap,e)){if(created)await db.auth.admin.deleteUser(auth.authId);fail('Data berubah bersamaan. Coba lagi.');}}
 catch(err){throw err;}
 if(pwd&&!created){const {error}=await db.auth.admin.updateUserById(auth.authId,{password:pwd});if(error)fail('Profil tersimpan tetapi reset password gagal. Ulangi reset password.');}
 return {ok:true};
}
Deno.serve(async(req)=>{
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 if(req.method!=='POST')return reply(errors('Metode tidak didukung.'));
 try{
  if(Number(req.headers.get('content-length')||0)>12000000)fail('Payload terlalu besar.');
  const raw=await req.text();if(raw.length>12000000)fail('Payload terlalu besar.');const body=JSON.parse(raw),action=trim(body.action,64),d=body.data||{};
  const token=String(body.token||'');if(token.length>9000)fail('Token tidak valid.');
  const ip=(await hash(clientIp(req.headers.get('x-forwarded-for')))).slice(0,32);
  if(action==='incidentHealthV312')return reply({ok:true,version:'4.3.0',guestReporting:true,archiveLifecycleVersion:43});
  if(action==='login'){
   const username=trim(d.username,150).toLowerCase(),pwd=String(d.password||'');if(!username||!pwd||pwd.length>128)return reply(errors('Username/email dan password diperlukan.'));
   await limit('login-ip:'+ip,30,900);await limit('login-user:'+await hash(username),8,900);
   const snap=await snapshot(['Users']),u=(snap.rows.Users||[]).find((x:any)=>x.username.toLowerCase()===username&&x.active==='Aktif'&&roles.includes(role(x.role))&&x.authId&&x.authEmail);
   if(!u)return reply(errors('Username/email atau password salah, atau akun tidak aktif.'));
   const {data,error}=await authClient().auth.signInWithPassword({email:u.authEmail,password:pwd});if(error||!data.session||data.user?.id!==u.authId)return reply(errors('Username/email atau password salah, atau akun tidak aktif.'));
   return reply({ok:true,token:data.session.access_token,refreshToken:data.session.refresh_token,expiresAt:data.session.expires_at,user:userSafe(u)});
  }
  if(action==='logout'){if(token)await db.auth.admin.signOut(token,'local');return reply({ok:true});}
  const publicOnly=publicActions.has(action);
  let authId='';if(!publicOnly&&token){const {data,error}=await authClient().auth.getUser(token);if(error||!data.user)return reply(unauthorized());authId=data.user.id;}
  if(!publicOnly&&!authId&&action!=='prepareUpload')return reply(unauthorized());
  if(!authId&&action==='prepareUpload'&&d.purpose==='document')return reply(unauthorized());
  if(!authId&&['submitPublicAssetReport','submitIncidentGuestV312'].includes(action)){
   await limit('guest-ip:'+ip,20,600);await limit('guest-asset:'+await hash(String(d.assetId||d.assetCode||'')),8,600);
  }
  if(authId&&action==='submitIncidentV31')await limit('staff-report:'+authId,10,600);
  if(action==='getPublicAsset')await limit('lookup:'+ip,150,600);
  let batch:any=null;
  // Explicitly select only required tables; new records don't need pre-existing audit rows.
  const kinds=actionKinds[action]?[...new Set([...(!publicOnly&&authId?baseKinds:[]),...actionKinds[action]])]:null;
  for(let attempt=0;attempt<3;attempt++){
   const useAssetSnapshot=!authId&&['getPublicAsset','submitPublicAssetReport','submitIncidentGuestV312','prepareUpload'].includes(action);const snap=useAssetSnapshot?await rpc('aams_asset_snapshot',{p_asset_key:trim(d.assetId||d.assetCode,200)}):await snapshot(kinds),rows=snap.rows,s=authId?getSession(rows,authId):null;
   if(authId&&!s)return reply(unauthorized());
   const e=createEngine(rows,s);
   if(action==='prepareUpload')return reply(await prepare(rows,d,s,ip));
   if(action==='saveUser'||action==='updateUser')return reply(await writeUser(action,d,s,snap,e));
   if(action==='changePassword'){
    const u=getProfile(rows,s.id);const pwd=password(d.password);const client=authClient();const {data:sign,error}=await client.auth.signInWithPassword({email:u.authEmail,password:String(d.oldPassword||'')});if(error||!sign.session)fail('Password lama salah.');
    const {error:reset}=await client.auth.updateUser({password:pwd});if(reset)fail('Gagal mengganti password.');await client.auth.signOut({scope:'global'});return reply({ok:true});
   }
   if(action==='incidentMediaV31'){
    const r=(rows.AssetReports||[]).find((x:any)=>x.id===d.reportId);if(!r||(!['SUPER_ADMIN','PJR','NIC'].includes(s.role)&&r.reporterId!==s.id))fail('Akses laporan ditolak.');
    const list=(rows.ReportAttachments||[]).filter((x:any)=>x.reportId===r.id);
    if(!d.attachmentId)return reply({ok:true,attachments:list.map((x:any)=>({id:x.id,name:x.name,mime:x.mime,size:x.size})),activities:(rows.ReportActivities||[]).filter((x:any)=>x.reportId===r.id)});
    const m=list.find((x:any)=>x.id===d.attachmentId);if(!m)fail('Lampiran tidak ditemukan.');return reply({ok:true,name:m.name,mime:m.mime,...await signedRead(m.fileId,m.name)});
   }
   if(action==='downloadDocument'){
    const doc=(rows.Documents||[]).find((x:any)=>x.id===d.id);if(!doc)fail('Dokumen tidak ditemukan.');
    if(doc.type==='Dokumen Penghapusan Aset'&&!e.permitted('deleteAsset',d)&&!e.permitted('restoreAsset',d))fail('Akses dokumen arsip ditolak.');return reply({ok:true,...await signedRead(doc.fileId,doc.name)});
   }
   if(action==='exportDatabase'||action==='backupDatabase'){if(!isAdmin(s))fail('Khusus Super Administrator.');return reply({ok:true,sheets:exportRows(rows),headers:Object.fromEntries(Object.entries(HEADERS).map(([k,v])=>[k,k==='Users'?v.filter(h=>!['authId','authEmail','passwordHash'].includes(h)):v]))});}
   if(action==='cleanupUploads'){
    if(!isAdmin(s))fail('Khusus Super Administrator.');
    // Signed URLs last two hours. Only remove expired, unconsumed objects after three hours.
    const {data:expired,error}=await db.from('aams_upload_batches').select('id,files').eq('consumed',false).lt('expires_at',new Date(Date.now()-3*3600000).toISOString()).limit(100);if(error)fail('Gagal membaca unggahan kedaluwarsa.');
    let count=0;for(const b of expired||[]){const {error:remove}=await bucket.remove(b.files.map((f:any)=>f.path));if(!remove){await db.from('aams_upload_batches').delete().eq('id',b.id);count++;}}return reply({ok:true,count});
   }
   let result:any;
   if(action==='submitIncidentGuestV312'||action==='submitIncidentV31'){
    if(!/^[0-9a-f-]{36}$/i.test(String(d.requestId||'')))fail('ID laporan tidak valid. Muat ulang halaman.');
    const existing=(rows.AssetReports||[]).find((r:any)=>r.id==='RPT-'+(d.batchId||d.requestId)&&r.assetId===d.assetId&&r.reporterId===(s?.id||''));
    if(existing)return reply({ok:true,report:{id:existing.id}});
    if(d.batchId&&!batch)batch=await getBatch(d.batchId,s?'user:'+s.id:'guest:'+d.assetId,'incident',d.assetId);
    result=incident(e,d,s,batch);
   }else if(action==='uploadDocument'){
    if(!e.permitted(action,d))fail('Akses ditolak.');const asset=(rows.Assets||[]).find((a:any)=>a.id===d.assetId);if(!asset)fail('Aset tidak ditemukan.');
    if((asset.status==='Diarsipkan'||d.type==='Dokumen Penghapusan Aset')&&(d.type!=='Dokumen Penghapusan Aset'||(!e.permitted('deleteAsset',d)&&!e.permitted('restoreAsset',d))))fail('Hanya dokumen penghapusan aset oleh petugas arsip yang diizinkan.');
    if(!batch)batch=await getBatch(d.batchId,'user:'+s.id,'document',d.assetId);if(!batch)fail('Dokumen wajib diunggah.');
    const f=batch.files[0],rec={id:e.generateId('DOC'),assetId:d.assetId,type:trim(d.type,100)||'Lainnya',name:f.name,fileId:f.path,uploadedBy:s.name,uploadedAt:e.nowIso(),status:'Menunggu verifikasi'};e.appendObject('Documents',rec);e.approval(action,rec.id,'Dokumen diunggah');result={ok:true,document:{id:rec.id}};
   }else if(action==='importLegacyWorkbook')result=importLegacy(e,d,s);
   else {
    if(action==='submitPublicAssetReport'){d.reporterName=trim(d.reporterName,120);d.reporterUnit=trim(d.reporterUnit,120);d.description=trim(d.description,2000);d.location=trim(d.location,120);d.categoryIssue=trim(d.categoryIssue,100);}
    result=e.run(action,d);
   }
   if(!result?.ok||!e.changes().length)return reply(result);
   if(await commit(snap,e,batch?.id||null))return reply(result);
  }
  return reply(errors('Data sedang diperbarui pengguna lain. Silakan coba lagi.'));
 }catch(err){return reply(errors(err instanceof Error?err.message:'Permintaan gagal.'));}
});
