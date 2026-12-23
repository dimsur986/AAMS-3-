import test from 'node:test';
import assert from 'node:assert/strict';
import {createEngine,HEADERS} from '../supabase/functions/aams/engine.mjs';
const admin={id:'admin',name:'Admin',role:'SUPER_ADMIN',unit:'Anestesi'},pjr={id:'pjr',name:'PJR',role:'PJR',unit:'Anestesi'},nic={id:'nic',name:'NIC',role:'NIC',unit:'Anestesi'},nurse={id:'nurse',name:'Perawat',role:'PERAWAT',unit:'Anestesi'};
const asset={id:'a1',assetCode:'A001',assetName:'Ventilator',location:'OK 1',status:'Berfungsi',condition:'Baik',nextCalibration:'2099-01-01',purchasePrice:''};
const base=()=>({Assets:[asset,{...asset,id:'a2',assetCode:'A002',location:'OK 2'}],Users:[{...admin,username:'admin',authId:'secret-auth-link',authEmail:'admin@test.example',active:'Aktif'},{...nic,active:'Aktif'}],Settings:[{key:'hospitalName',value:'RSUA'},{key:'departmentName',value:'Anestesi'}]});
test('QR publik tidak membutuhkan sesi, tidak membocorkan data privat',()=>{const e=createEngine(base());const r=e.run('getPublicAsset',{assetId:'A001'});assert.equal(r.ok,true);assert.equal(r.asset.id,'a1');assert.equal(r.asset.status,'Berfungsi');assert.equal(r.asset.purchasePrice,undefined);assert.equal(e.run('getAllData').unauthorized,true);});
test('laporan guest tersimpan tanpa mengubah status aset / membutuhkan sesi',()=>{const e=createEngine(base());const r=e.run('submitPublicAssetReport',{assetId:'a1',reportType:'Kerusakan',reporterName:'Tamu',reporterUnit:'OK',description:'Alarm',categoryIssue:'Alarm / Error'});assert.equal(r.ok,true);assert.equal(e.rows.AssetReports[0].status,'Baru');assert.equal(e.rows.Assets[0].status,'Berfungsi');assert.equal(e.changes().length,2);});
test('perawat tidak bisa mengedit aset dan tidak melihat auth linkage',()=>{const e=createEngine(base(),nurse);assert.equal(e.run('saveAsset',{...asset,assetName:'X'}).ok,false);assert.equal(e.run('getAllData').data.users.length,0);const a=createEngine(base(),admin).run('getAllData');assert.equal(a.data.users[0].authId,undefined);});
test('admin tambah/edit aset dan kode duplikat ditolak',()=>{const e=createEngine(base(),admin);assert.equal(e.run('saveAsset',{...asset,id:'',assetCode:'A003'}).ok,true);assert.throws(()=>e.run('saveAsset',{...asset,id:'',assetCode:'A001'}),/sudah digunakan/);});
test('NIC menggantikan PJR hanya ruangan dan masa berlaku delegasi',()=>{const b=base();b.RoleDelegations=[{id:'d',delegateId:'nic',location:'OK 1',status:'Aktif',startAt:'2020-01-01T00:00:00Z',endAt:'2099-01-01T00:00:00Z'}];const e=createEngine(b,nic);assert.equal(e.run('saveAsset',{...asset,assetName:'Baru'}).ok,true);assert.equal(e.run('saveAsset',{...asset,id:'a2',location:'OK 2',assetCode:'A002'}).ok,false);assert.equal(e.run('saveAsset',{...asset,location:'OK 2'}).ok,false);b.RoleDelegations[0].endAt='2021-01-01';assert.equal(createEngine(b,nic).run('saveAsset',{...asset}).ok,false);});
test('verifikasi laporan, cegah tutup sebelum bukti teknis selesai, lalu tutup',()=>{const b=base();b.AssetReports=[{id:'r',assetId:'a1',assetCode:'A001',assetName:'Ventilator',location:'OK 1',status:'Baru',reportType:'Kerusakan',categoryIssue:'Alarm / Error',description:'Alarm',reporterName:'Tamu',source:'Publik-QR'}];const e=createEngine(b,pjr);assert.equal(e.run('verifyAssetReport',{id:'r'}).ok,true);let m=e.rows.Maintenance[0];assert.equal(e.rows.AssetReports[0].maintenanceId,m.id);assert.throws(()=>e.run('resolveAssetReport',{id:'r'}),/belum selesai/);assert.throws(()=>e.run('updateMaintenanceStatus',{id:m.id,status:'Selesai'}),/Bukti/);assert.equal(e.run('updateMaintenanceStatus',{id:m.id,status:'Selesai',evidence:'Bukti teknis dicatat'}).ok,true);assert.equal(e.run('resolveAssetReport',{id:'r'}).ok,true);assert.equal(e.rows.AssetReports[0].status,'Selesai');assert.equal(e.rows.Assets[0].status,'Dalam Perbaikan');});
test('stock opname tidak bisa difinalisasi sebelum semua diperiksa',()=>{const e=createEngine(base(),pjr);assert.equal(e.run('startStock',{location:'OK 1'}).ok,true);const s=e.rows.StockOpnames[0],d=e.rows.StockOpnameDetails[0];assert.throws(()=>e.run('closeStock',{id:s.id}),/belum lengkap/);assert.equal(e.run('checkStock',{id:d.id,result:'Sesuai'}).ok,true);assert.equal(e.run('closeStock',{id:s.id}).ok,true);assert.equal(s.status,'Aktif');assert.equal(e.rows.StockOpnames[0].status,'Selesai');});
test('peminjaman dan pengembalian mengubah status tanpa menyatakan kesiapan otomatis',()=>{const e=createEngine(base(),pjr);const r=e.run('saveLoan',{assetCode:'A001',toLocation:'OK 2',borrower:'Petugas'});assert.equal(r.ok,true);assert.equal(e.rows.Assets[0].status,'Dipinjam');assert.equal(e.run('returnLoan',{id:r.loan.id}).ok,true);assert.equal(e.rows.Assets[0].status,'Perlu Verifikasi');});
test('impor aset batch upsert berdasarkan kode, duplikat ditolak',()=>{const e=createEngine(base(),admin);const r=e.run('importAssetsBatch',{records:[{assetCode:'A001',assetName:'Revisi'},{assetCode:'A003',assetName:'Baru'}]});assert.equal(r.inserted,1);assert.equal(r.updated,1);assert.equal(e.rows.Assets[0].id,'a1');assert.throws(()=>e.run('importAssetsBatch',{records:[{assetCode:'A004',assetName:'Satu'},{assetCode:'A004',assetName:'Dua'}]}),/duplikat/);});
test('pengaturan tersimpan sebagai key/value',()=>{const e=createEngine(base(),admin);assert.equal(e.run('saveSettings',{hospitalName:'Baru'}).ok,true);assert.equal(e.rows.Settings.find(x=>x.key==='hospitalName').value,'Baru');assert.equal(Object.keys(HEADERS).length,19);});
test('pengajuan, persetujuan, dan pencegahan approval ganda',()=>{const e=createEngine(base(),nurse);assert.equal(e.run('requestTransaction',{kind:'saveLoan',assetCode:'A001',toLocation:'OK 2',borrower:'Petugas'}).ok,true);const p=createEngine(e.rows,pjr),id=e.rows.ApprovalLogs[0].id;assert.equal(p.run('approveTransaction',{id}).ok,true);assert.throws(()=>p.run('approveTransaction',{id}),/sudah diproses/);});

test('arsip dan pulihkan dengan alasan, identitas server, audit, dan ID yang tetap',()=>{
 const b=base();b.Documents=[{id:'doc',assetId:'a1',type:'Dokumen Penghapusan Aset',fileId:'uploads/x/file.pdf'}];
 const e=createEngine(b,pjr);
 assert.throws(()=>e.run('deleteAsset',{id:'a1'}),/Alasan/);
 const r=e.run('deleteAsset',{id:'a1',reason:'Penghentian operasional',archivedBy:'Palsu',archivedAt:'1900-01-01'});assert.equal(r.count,1);
 let a=e.rows.Assets[0];assert.equal(a.id,'a1');assert.equal(a.status,'Diarsipkan');assert.equal(a.archiveReason,'Penghentian operasional');assert.equal(a.archivedBy,pjr.name);assert.equal(a.archivedById,pjr.id);assert.ok(Date.parse(a.archivedAt)>Date.parse('2020-01-01'));assert.equal(a.archivePreviousStatus,'Berfungsi');assert.equal(e.rows.Documents.length,1);
 assert.equal(e.run('getPublicAsset',{assetId:'a1'}).ok,false);
 assert.throws(()=>e.run('saveAsset',{...asset}),/Pulihkan/);assert.throws(()=>e.run('saveMaintenance',{assetCode:'A001',status:'In Progress'}),/diarsipkan/);
 assert.throws(()=>e.run('submitAssetReport',{assetId:'a1',description:'Uji',categoryIssue:'Alarm'}),/tidak lengkap/);
 assert.equal(e.run('restoreAsset',{id:'a1',reason:'Pengarsipan keliru',status:'Berfungsi'}).status,'Perlu Verifikasi');
 a=e.rows.Assets[0];assert.equal(a.status,'Perlu Verifikasi');assert.equal(a.archivedBy,pjr.name);assert.equal(a.restoreReason,'Pengarsipan keliru');assert.equal(a.restoredById,pjr.id);
 assert.ok(e.rows.AuditLogs.some(x=>x.action==='ARCHIVE_ASSET'));assert.ok(e.rows.AuditLogs.some(x=>x.action==='RESTORE_ASSET'));
 assert.equal(e.run('getPublicAsset',{assetId:'a1'}).ok,true);
});
test('arsip massal atomik dan mencegah proses aktif',()=>{
 for(const fixture of [
  {Loans:[{assetCode:'A002',status:'Dipinjam'}]},
  {AssetReports:[{assetId:'a2',status:'Baru'}]},
  {Maintenance:[{assetCode:'A002',status:'Pending'}]},
  {StockOpnames:[{id:'st',status:'Aktif'}],StockOpnameDetails:[{sessionId:'st',assetId:'a2'}]},
  {ApprovalLogs:[{id:'r',action:'REQUEST_saveLoan',target:'A002'}]}
 ]){
  const e=createEngine({...base(),...fixture},admin);
  assert.throws(()=>e.run('deleteAsset',{ids:['a1','a2'],reason:'Uji massal'}));
  assert.equal(e.changes().length,0);assert.equal(e.rows.Assets[0].status,'Berfungsi');
 }
 const e=createEngine(base(),admin);
 assert.throws(()=>e.run('deleteAsset',{ids:['a1','a1'],reason:'Uji'}),/duplikat/);
 assert.equal(e.run('deleteAsset',{ids:['a1','a2'],reason:'Alih inventaris'}).count,2);assert.equal(e.rows.Assets.filter(a=>a.status==='Diarsipkan').length,2);
});
test('otorisasi arsip/pemulihan dan blok bypass status melalui edit/impor',()=>{
 for(const role of [nurse,nic]){
  const e=createEngine(base(),role);assert.equal(e.run('deleteAsset',{id:'a1',reason:'Uji'}).ok,false);assert.equal(e.run('restoreAsset',{id:'a1',reason:'Uji'}).ok,false);
 }
 const e=createEngine(base(),admin);
 assert.throws(()=>e.run('saveAsset',{...asset,status:'Diarsipkan'}),/menu Arsip/);
 assert.throws(()=>e.run('importAssetsBatch',{records:[{...asset,status:'Diarsipkan'}]}),/menu Arsip/);
 e.run('deleteAsset',{id:'a1',reason:'Uji'});
 assert.throws(()=>e.run('importAssetsBatch',{records:[{...asset,status:'Berfungsi'}]}),/Pulihkan/);
 assert.throws(()=>e.run('restoreAsset',{id:'a2',reason:'Uji'}),/tidak berada/);
 assert.equal(Object.keys(HEADERS).length,19);assert.equal(HEADERS.Assets[19],'updatedAt');assert.ok(HEADERS.Assets.includes('archiveReason'));
});
test('arsip lama, metadata dan dokumen arsip tetap dapat dipulihkan tanpa tanggal rekaan',()=>{
 const b=base();b.Assets[0]={...b.Assets[0],status:'Diarsipkan'};b.Documents=[{id:'d1',assetId:'a1',type:'Dokumen Penghapusan Aset'}];
 const e=createEngine(b,admin);assert.equal(e.rows.Assets[0].archivedAt,undefined);
 assert.equal(createEngine(b,nurse).run('getAllData').data.documents.length,0);
 assert.equal(e.run('restoreAsset',{id:'a1',reason:'Verifikasi ulang'}).ok,true);assert.equal(e.rows.Assets[0].archivedAt,'');assert.equal(e.rows.Assets[0].status,'Perlu Verifikasi');
});

test('purge: authenticated Super Administrator only, nondelegable, archive and double confirmation required',()=>{
 const b=base();b.RolePermissions=[{id:'x',role:'PJR',action:'purgeAsset',allowed:'true'}];
 const payload={id:'a1',reason:'Data uji',confirmationCode:'A001',confirmPermanent:true};
 const e=createEngine(b,admin);
 assert.equal(e.run('getAllData').data.archiveLifecycleVersion,43);
 assert.equal(e.run('incidentHealthV312').version,'4.3.0');
 assert.throws(()=>e.run('purgeAsset',payload),/Arsipkan/);
 e.run('deleteAsset',{id:'a1',reason:'Data uji'});
 for(const s of [pjr,nic,nurse,null]){
  const n=createEngine(e.rows,s);assert.equal(n.run('purgeAsset',payload).ok,false);
  assert.equal(n.changes().length,0);
 }
 assert.throws(()=>e.run('savePermission',{role:'PJR',action:'purgeAsset',allowed:true}),/tidak dapat diubah/);
 for(const patch of [{confirmationCode:'a001'},{confirmPermanent:'true'},{reason:'  '},{ids:['a1','a2']},{id:'a2'},{id:'not-found'}]){
  assert.throws(()=>e.run('purgeAsset',{...payload,...patch}));
  assert.equal(e.rows.Assets.length,2);
 }
 assert.equal(e.run('purgeAsset',payload).deletedId,'a1');
 assert.deepEqual(e.rows.Assets.map(x=>x.id),['a2']);
 assert.ok(e.rows.AuditLogs.some(x=>x.action==='ARCHIVE_ASSET'));
 assert.ok(e.rows.AuditLogs.some(x=>x.action==='PURGE_ASSET'&&x.actor.includes(admin.id)&&x.detail.includes('Data uji')));
 assert.deepEqual(e.changes().find(x=>x.kind==='Assets'&&x.key==='a1'),{kind:'Assets',key:'a1',body:null});
 assert.equal(e.run('getPublicAsset',{assetId:'a1'}).ok,false);
 assert.throws(()=>e.run('restoreAsset',{id:'a1',reason:'Uji'}),/tidak ditemukan/);
});
test('purge blocks every reference, even closed transactions, or master attachment',()=>{
 const refs=[
  {Maintenance:[{id:'m',assetCode:' a001 ',status:'Selesai'}]},
  {Mutations:[{id:'m',assetCode:'A001',status:'Selesai'}]},
  {Loans:[{id:'l',assetCode:'A001',status:'Dikembalikan'}]},
  {AssetReports:[{id:'r',assetId:'a1',status:'Selesai'}]},
  {StockOpnameDetails:[{id:'d',assetId:'a1',result:'Sesuai'}]},
  {Documents:[{id:'d',assetId:'a1',fileId:'file'}]},
  {ApprovalLogs:[{id:'r',action:'REQUEST_saveLoan',target:'A001'},{id:'x',action:'REJECTED',target:'r'}]}
 ];
 const payload={id:'a1',reason:'Uji',confirmationCode:'A001',confirmPermanent:true};
 for(const ref of refs){
  const b={...base(),...ref};b.Assets[0]={...asset,status:'Diarsipkan'};
  const e=createEngine(b,admin);
  assert.throws(()=>e.run('purgeAsset',payload),/Pertahankan aset dalam arsip/);
  assert.deepEqual(e.changes(),[]);
 }
 for(const property of ['photoUrl','docName']){
  const b=base();b.Assets[0]={...asset,status:'Diarsipkan',[property]:'file'};
  const e=createEngine(b,admin);assert.throws(()=>e.run('purgeAsset',payload),/foto\/dokumen/);assert.deepEqual(e.changes(),[]);
 }
});
