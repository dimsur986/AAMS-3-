import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {stripTypeScriptTypes} from 'node:module';
const endpoint=new URL('../supabase/functions/aams/index.ts',import.meta.url);
const engine=new URL('../supabase/functions/aams/engine.mjs',import.meta.url).href;
const asset={id:'a1',assetCode:'A001',assetName:'Alat',location:'OK 1',condition:'Baik',status:'Berfungsi',nextCalibration:'2099-01-01'};
const admin={id:'u1',authId:'auth1',authEmail:'admin@example.com',username:'admin@example.com',role:'SUPER_ADMIN',active:'Aktif',name:'Admin',unit:'Anestesi'};
const nurse={id:'u2',authId:'auth2',authEmail:'nurse@example.com',username:'nurse',role:'PERAWAT',active:'Aktif',name:'Perawat',unit:'Anestesi'};
let rows={Assets:[asset],Users:[admin,nurse]},version=0,handler;
const batches=new Map(),objects=new Map();
const ok=data=>({data,error:null});
const db={
 rpc:async(name,args)=>{
  if(name==='aams_limit')return ok(true);
  if(name==='aams_snapshot'||name==='aams_asset_snapshot')return ok({revision:version,rows:structuredClone(args.p_kinds?Object.fromEntries(Object.entries(rows).filter(([k])=>args.p_kinds.includes(k))):rows)});
  if(name==='aams_commit'){if(args.p_revision!==version)return ok(false);if(args.p_batch){const b=batches.get(args.p_batch);if(!b||b.consumed)return {error:{message:'batch'}};b.consumed=true;}for(const c of args.p_changes){const a=rows[c.kind]??=[];const idx=a.findIndex(r=>(c.kind==='Settings'?r.key:r.id)===c.key);if(c.body===null){if(idx>=0)a.splice(idx,1);}else if(idx>=0)a[idx]=c.body;else a.push(c.body);}version++;return ok(true);}
  throw Error(name);
 },
 auth:{getUser:async(token)=>token==='admin'?ok({user:{id:'auth1'}}):token==='nurse'?ok({user:{id:'auth2'}}):{error:{message:'bad token'},data:{user:null}},signInWithPassword:async({email,password})=>password==='password123'?ok({user:{id:email===admin.authEmail?'auth1':'auth2'},session:{access_token:'admin',refresh_token:'refresh',expires_at:9999999999}}):{error:{message:'wrong'},data:{}},admin:{signOut:async()=>ok(null)}},
 storage:{from:()=>({createSignedUploadUrl:async p=>ok({token:'signed-'+p}),list:async prefix=>ok([...objects.entries()].filter(([k])=>k.startsWith(prefix+'/')).map(([k,metadata])=>({name:k.split('/').pop(),metadata}))),createSignedUrl:async p=>ok({signedUrl:'https://example.com/'+p}),download:async p=>{const rec=objects.get(p);return rec?ok(new Blob([rec.content])):{error:{message:'missing'},data:null};}})},
 from:()=>({insert:async b=>{batches.set(b.id,{...b,expires_at:'2099-01-01',consumed:false});return ok(null);},select:()=>({eq:(_k,v)=>({maybeSingle:async()=>ok(batches.get(v))})})})
};
globalThis.Deno={env:{get:()=> 'test'},serve:fn=>{handler=fn;}};
globalThis.__aamsClient=()=>db;
const src=stripTypeScriptTypes(fs.readFileSync(endpoint,'utf8'),{mode:'strip'}).replace(/import \{ createClient \} from '[^']+';/,'const createClient=globalThis.__aamsClient;').replace("'./engine.mjs'",JSON.stringify(engine));
await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const call=async(action,data={},token='')=>{const response=await handler(new Request('https://example.com',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,data,token})}));return response.json();};
const payload=()=>({assetId:'a1',reporterName:'Tamu',reporterUnit:'OK 1',reporterRole:'Perawat',observedCondition:'Gangguan fungsi',categoryIssue:'Alarm',description:'Uji',requestId:crypto.randomUUID()});
test('guest QR and guest incident without token; report is idempotent',async()=>{assert.equal((await call('getPublicAsset',{assetId:'a1'})).ok,true);const p=payload();const r=await call('submitIncidentGuestV312',p);assert.equal(r.ok,true);assert.equal((await call('submitIncidentGuestV312',p)).report.id,r.report.id);assert.equal(rows.AssetReports.length,1);assert.equal(rows.AssetReports[0].reporterName,'Tamu');assert.equal(rows.AssetReports[0].status,'Baru');});
test('invalid session cannot submit staff report; staff identity overrides spoof',async()=>{assert.equal((await call('submitIncidentV31',payload(),'wrong')).unauthorized,true);const r=await call('submitIncidentV31',payload(),'nurse');assert.equal(r.ok,true);assert.equal(rows.AssetReports.find(x=>x.id===r.report.id).reporterName,'Perawat');});
test('private upload reservation, validate size and metadata, consume once, authorized download',async()=>{const p=payload(),files=[{name:'test.png',mime:'image/png',size:100,duration:0}];const prep=await call('prepareUpload',{assetId:p.assetId,purpose:'incident',files});assert.equal(prep.ok,true);p.batchId=prep.batchId;assert.equal((await call('submitIncidentGuestV312',p)).ok,false);const pngBytes=new Uint8Array(100);pngBytes.set([0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A]);
objects.set(prep.files[0].path,{size:100,mimetype:'image/png',content:pngBytes});const r=await call('submitIncidentGuestV312',p);assert.equal(r.ok,true);assert.equal(batches.get(p.batchId).consumed,true);assert.equal((await call('incidentMediaV31',{reportId:r.report.id},'nurse')).ok,false);const detail=await call('incidentMediaV31',{reportId:r.report.id},'admin');assert.equal(detail.attachments.length,1);const dl=await call('incidentMediaV31',{reportId:r.report.id,attachmentId:detail.attachments[0].id},'admin');assert.match(dl.url,/uploads/);});
test('upload rejected when file bytes do not match the declared mime (magic-byte check)',async()=>{const p=payload(),files=[{name:'fake.png',mime:'image/png',size:100,duration:0}];const prep=await call('prepareUpload',{assetId:p.assetId,purpose:'incident',files});assert.equal(prep.ok,true);p.batchId=prep.batchId;const notPng=new Uint8Array(100);notPng.set([0x00,0x01,0x02,0x03]);objects.set(prep.files[0].path,{size:100,mimetype:'image/png',content:notPng});const r=await call('submitIncidentGuestV312',p);assert.equal(r.ok,false);assert.match(r.error,/tidak sesuai format/);});
test('login and export admin only, safe headers and no credential hashes',async()=>{assert.equal((await call('login',{username:'admin@example.com',password:'password123'})).ok,true);assert.equal((await call('exportDatabase',{},'nurse')).ok,false);const r=await call('exportDatabase',{},'admin');assert.equal(r.ok,true);assert.equal(r.sheets.Users[0].authId,undefined);assert.equal(r.headers.Users.includes('authEmail'),false);});
