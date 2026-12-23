'use strict';
async function exportDatabaseV4(btn){
 btn.disabled=true;try{
 if(typeof XLSX==='undefined')throw new Error('Library Excel belum termuat.');
 const r=await api('exportDatabase',{}),wb=XLSX.utils.book_new();
 for(const [kind,rows] of Object.entries(r.sheets)){
  const headers=r.headers?.[kind]||Object.keys(rows[0]||{id:''});const ws=rows.length?XLSX.utils.json_to_sheet(rows,{header:headers}):XLSX.utils.aoa_to_sheet([headers]);
  // Force formula-like strings to text; no formula cells are generated.
  for(const [key,v] of Object.entries(ws))if(key[0]!=='!'&&typeof v.v==='string'){v.t='s';delete v.f;}
  XLSX.utils.book_append_sheet(wb,ws,kind);
 }
 XLSX.writeFile(wb,'AAMS_RSUA_Backup_'+todayStr()+'.xlsx');toast('Workbook berhasil dibuat.','success');
 }catch(e){toast(e.message,'error');}finally{btn.disabled=false;}
}
async function importLegacyV4(btn){
 btn.disabled=true;try{
 if(typeof XLSX==='undefined')throw new Error('Library Excel belum termuat.');
 const file=$('legacyWorkbook').files[0];if(!file||file.size>10*1024*1024)throw new Error('Pilih file Excel maksimal 10 MB.');
 const wb=XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:true});
 const known=['Assets','Maintenance','Mutations','Loans','Migrations','AuditLogs','Users','Settings','Roles','RolePermissions','RoleDelegations','StockOpnames','StockOpnameDetails','Documents','Notifications','ApprovalLogs','AssetReports','ReportAttachments','ReportActivities'];
 const sheets={};let count=0;
 for(const kind of known){
  if(!wb.Sheets[kind])continue;
  const raw=XLSX.utils.sheet_to_json(wb.Sheets[kind],{defval:'',raw:true});
  sheets[kind]=raw.map(r=>{const o={};for(const [k,v] of Object.entries(r)){if(k==='passwordHash'||k==='authId'||k==='authEmail'||k.startsWith('__EMPTY'))continue;o[k]=v instanceof Date?(k.endsWith('At')||k==='timestamp'?v.toISOString():v.toISOString().slice(0,10)):v;}return o;});count+=raw.length;
 }
 if(!sheets.Assets?.length)throw new Error('Sheet Assets tidak ditemukan. Gunakan file ekspor Google Sheets lengkap.');
 if(!await askConfirm('Migrasi data lama',count+' baris terdeteksi. Data operasional baru harus kosong. Akun lama selain admin akan dinonaktifkan sampai diberi password baru. Dokumen lama tetap di Drive.','Mulai migrasi'))return;
 const r=await api('importLegacyWorkbook',{sheets});toast(r.count+' baris berhasil dimigrasikan.','success');await refreshData(true);
 }catch(e){toast(e.message,'error');}finally{btn.disabled=false;}
}
