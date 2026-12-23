/* AAMS V4.3 — Archive and permanent deletion UX; authorization and transition checks are server-side. */
'use strict';
const ArchiveUI={tab:'archived',query:'',location:'',page:1,pageSize:25,selected:new Set(),owner:'',busy:false,modal:null};
function archiveBackendReady(){return Number(State.data.archiveLifecycleVersion)>=43;}
const ARCHIVE_BACKEND_MESSAGE='Backend Supabase belum memakai AAMS V4.3. Unggah index.ts dan engine.mjs ke supabase/functions/aams, jalankan Deploy Supabase Backend V2 dari main, lalu muat ulang halaman.';
function archiveUserSync(){
 const owner=State.user?.id||'';
 if(ArchiveUI.owner!==owner){Object.assign(ArchiveUI,{owner,tab:'archived',query:'',location:'',page:1,selected:new Set()});}
}
function archiveDate(value){
 if(!value)return 'Belum tercatat';
 const d=new Date(value);if(!Number.isFinite(+d))return 'Belum tercatat';
 return new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'short',timeStyle:'short',hourCycle:'h23'}).format(d)+' WIB';
}
function archiveDocRows(id){return (State.data.documents||[]).filter(d=>d.assetId===id&&d.type==='Dokumen Penghapusan Aset');}
function archivePageHtml(){
 archiveUserSync();
 if(ArchiveUI.tab==='active'&&!can('deleteAsset'))ArchiveUI.tab='archived';
 const list=State.data.assets||[],num=list.filter(a=>a.status==='Diarsipkan').length;
 const locations=Array.from(new Set(list.map(a=>a.location).filter(Boolean))).sort((a,b)=>a.localeCompare(b,'id'));
 const opts=['<option value="">Semua lokasi</option>',...locations.map(l=>'<option value="'+esc(l)+'"'+(l===ArchiveUI.location?' selected':'')+'>'+esc(l)+'</option>')].join('');
 return (!archiveBackendReady()?'<div class="alert-box alert-danger" role="alert"><strong>Backend arsip belum diperbarui</strong><p>'+esc(ARCHIVE_BACKEND_MESSAGE)+'</p></div>':'')+
 '<div class="archive-intro"><p>Arsip memisahkan aset nonoperasional dari daftar aktif tanpa menghapus riwayat atau dokumen. QR publik dinonaktifkan selama aset diarsipkan.</p><div class="archive-metrics"><div><span>Diarsipkan</span><strong>'+num+'</strong></div><div><span>Aset nonarsip</span><strong>'+(list.length-num)+'</strong></div></div></div>'+
 '<div class="card v3-card archive-card"><div class="archive-tabs" role="group" aria-label="Mode pengelolaan arsip">'+
 '<button type="button" class="btn '+(ArchiveUI.tab==='archived'?'btn-primary':'btn-outline')+'" data-v3="archiveTab" data-id="archived">Daftar Arsip</button>'+
 (can('deleteAsset')?'<button type="button" class="btn '+(ArchiveUI.tab==='active'?'btn-primary':'btn-outline')+'" data-v3="archiveTab" data-id="active">Arsipkan Aset (Massal)</button>':'')+'</div>'+
 '<div class="archive-filters"><label class="form-group">Cari aset<input id="archiveSearch" class="form-control" type="search" placeholder="Kode, nama, alasan, petugas" value="'+esc(ArchiveUI.query)+'"></label><label class="form-group">Lokasi terakhir<select id="archiveLocation" class="form-control">'+opts+'</select></label></div>'+
 '<div id="archiveResults" aria-live="polite"></div></div>';
}
function archiveFiltered(){
 const q=ArchiveUI.query.trim().toLowerCase(),isArchive=ArchiveUI.tab==='archived';
 return State.data.assets.filter(a=>(a.status==='Diarsipkan')===isArchive&&(!ArchiveUI.location||a.location===ArchiveUI.location)&&(!q||[a.assetCode,a.assetName,a.serialNumber,a.archiveReason,a.archivedBy].some(v=>String(v||'').toLowerCase().includes(q)))).slice().sort((a,b)=>isArchive?(String(b.archivedAt||'').localeCompare(String(a.archivedAt||''))||String(a.assetCode).localeCompare(String(b.assetCode),'id',{numeric:true})):String(a.assetCode).localeCompare(String(b.assetCode),'id',{numeric:true}));
}
function renderArchiveResults(){
 const target=$('archiveResults');if(!target)return;
 const archived=ArchiveUI.tab==='archived',all=archiveFiltered(),pages=Math.max(1,Math.ceil(all.length/ArchiveUI.pageSize));
 ArchiveUI.page=Math.min(Math.max(1,ArchiveUI.page),pages);
 const rows=all.slice((ArchiveUI.page-1)*ArchiveUI.pageSize,ArchiveUI.page*ArchiveUI.pageSize);
 const available=new Set(State.data.assets.filter(a=>a.status!=='Diarsipkan').map(a=>a.id));for(const id of ArchiveUI.selected)if(!available.has(id))ArchiveUI.selected.delete(id);
 let html='<div class="archive-resultbar"><span class="caption-text">'+all.length+' aset ditemukan</span>'+
 (!archived?'<div class="archive-actiongroup"><button type="button" class="btn btn-outline btn-sm" data-v3="archiveSelectPage" data-id="">'+(rows.length&&rows.every(a=>ArchiveUI.selected.has(a.id))?'Batalkan pilihan halaman':'Pilih halaman')+'</button><button type="button" class="btn btn-ghost btn-sm" data-v3="archiveClear" data-id="">Reset pilihan</button><button id="archiveBulkButton" type="button" class="btn btn-primary btn-sm" data-v3="archiveBulk" data-id="" '+(!ArchiveUI.selected.size?'disabled':'')+'>Arsipkan '+ArchiveUI.selected.size+' aset</button></div>':'')+'</div>';
 if(!rows.length)html+='<div class="archive-empty"><strong>'+ (archived?'Tidak ada aset arsip yang sesuai':'Tidak ada aset aktif yang sesuai')+'</strong><p class="caption-text">Coba ubah pencarian atau filter lokasi.</p></div>';
 else{
  html+='<div class="archive-items">'+rows.map(a=>{
   const docs=archiveDocRows(a.id),canDocs=can('uploadDocument')&&(can('deleteAsset')||can('restoreAsset'));
   return '<article class="archive-item">'+(!archived?'<label class="archive-checkbox"><input type="checkbox" data-archive-select="'+esc(a.id)+'" aria-label="Pilih '+esc(a.assetCode)+'" '+(ArchiveUI.selected.has(a.id)?'checked':'')+'></label>':'')+
   '<div class="archive-item-main"><div class="archive-item-head"><div><span class="cell-code">'+esc(a.assetCode)+'</span><h3>'+esc(a.assetName)+'</h3><p class="caption-text">'+esc(a.location||'Lokasi belum tercatat')+' · '+esc(a.category||'Kategori belum tercatat')+'</p></div>'+badgeFor(a.status)+'</div>'+
   (archived?'<div class="archive-item-info"><div><span>Alasan arsip</span><strong>'+esc(a.archiveReason||'Arsip lama — alasan belum tercatat')+'</strong></div><div><span>Petugas</span><strong>'+esc(a.archivedBy||'Belum tercatat')+'</strong></div><div><span>Tanggal arsip</span><strong>'+esc(archiveDate(a.archivedAt))+'</strong></div><div><span>Status sebelumnya</span><strong>'+esc(a.archivePreviousStatus||'Belum tercatat')+'</strong></div></div>'+
   '<div class="archive-docs"><span class="caption-text">Dokumen penghapusan: '+docs.length+'</span>'+docs.map(d=>'<button type="button" class="btn btn-outline btn-xs" data-v3="downloadDocument" data-id="'+esc(d.id)+'">'+esc(d.name||'Unduh dokumen')+'</button>').join('')+'</div>':'')+
   '<div class="archive-actiongroup archive-item-actions">'+
   '<button type="button" class="btn btn-outline btn-sm" data-v3="archiveDetail" data-id="'+esc(a.id)+'">Lihat Detail</button>'+
   (archived?(canDocs?'<button type="button" class="btn btn-outline btn-sm" data-v3="archiveDoc" data-id="'+esc(a.id)+'">Tambah Dokumen</button>':'')+(can('restoreAsset')?'<button type="button" class="btn btn-primary btn-sm" data-v3="archiveRestore" data-id="'+esc(a.id)+'">Pulihkan</button>':'')+(archiveBackendReady()&&State.user?.role==='SUPER_ADMIN'&&can('purgeAsset')?'<button type="button" class="btn btn-danger btn-sm" data-v3="archivePurge" data-id="'+esc(a.id)+'">Hapus Permanen</button>':''):(can('deleteAsset')?'<button type="button" class="btn btn-outline btn-sm" data-v3="archiveOne" data-id="'+esc(a.id)+'">Arsipkan</button>':''))+
   '</div></div></article>';
  }).join('')+'</div>';
 }
 html+='<div class="archive-pagination"><button class="btn btn-outline btn-sm" type="button" data-v3="archivePage" data-id="'+(ArchiveUI.page-1)+'" '+(ArchiveUI.page===1?'disabled':'')+'>Sebelumnya</button><span class="caption-text">Halaman '+ArchiveUI.page+' / '+pages+'</span><button class="btn btn-outline btn-sm" type="button" data-v3="archivePage" data-id="'+(ArchiveUI.page+1)+'" '+(ArchiveUI.page>=pages?'disabled':'')+'>Berikutnya</button></div>';
 target.innerHTML=html;
}
function archiveInput(e){
 const t=e.target;if(State.route!=='archive')return;
 if(t.id==='archiveSearch'){ArchiveUI.query=t.value;ArchiveUI.page=1;renderArchiveResults();}
 if(t.id==='archiveLocation'){ArchiveUI.location=t.value;ArchiveUI.page=1;renderArchiveResults();}
 if(t.matches('[data-archive-select]')){
  const id=t.dataset.archiveSelect;
  if(t.checked){if(ArchiveUI.selected.size>=100){t.checked=false;toast('Maksimal 100 aset per proses.','warning');return;}ArchiveUI.selected.add(id);}else ArchiveUI.selected.delete(id);
  const b=$('archiveBulkButton');if(b){b.textContent='Arsipkan '+ArchiveUI.selected.size+' aset';b.disabled=!ArchiveUI.selected.size;}
 }
}
function archiveHandleClick(action,id){
 if(action==='archiveTab'){ArchiveUI.tab=id==='active'?'active':'archived';ArchiveUI.query='';ArchiveUI.location='';ArchiveUI.page=1;ArchiveUI.selected.clear();renderV3();return;}
 if(action==='archivePage'){ArchiveUI.page=Number(id)||1;renderArchiveResults();return;}
 if(action==='archiveClear'){ArchiveUI.selected.clear();renderArchiveResults();return;}
 if(action==='archiveSelectPage'){
  const rows=archiveFiltered().slice((ArchiveUI.page-1)*ArchiveUI.pageSize,ArchiveUI.page*ArchiveUI.pageSize);
  if(rows.every(a=>ArchiveUI.selected.has(a.id)))rows.forEach(a=>ArchiveUI.selected.delete(a.id));
  else{for(const a of rows){if(ArchiveUI.selected.size>=100)break;ArchiveUI.selected.add(a.id);}if(ArchiveUI.selected.size===100)toast('Maksimal 100 aset terpilih.','info');}
  renderArchiveResults();return;
 }
 if(action==='archiveDetail'){State.prevRoute='archive';openDetail(id);return;}
 if(action==='archiveDoc'){openArchiveDialog([id],'document');return;}
 if(action==='archiveOne'){openArchiveDialog([id],'archive');return;}
 if(action==='archiveBulk'){openArchiveDialog(Array.from(ArchiveUI.selected),'archive');return;}
 if(action==='archiveRestore'){openArchiveDialog([id],'restore');return;}
 if(action==='archivePurge'){openArchiveDialog([id],'purge');return;}
}
function openArchiveDialog(ids,mode){
 if(!archiveBackendReady())return toast(ARCHIVE_BACKEND_MESSAGE,'warning');
 if(mode==='purge'&&(State.user?.role!=='SUPER_ADMIN'||ids.length!==1))return toast('Penghapusan permanen hanya untuk Super Administrator, satu aset setiap proses.','warning');
 const required=mode==='purge'?'purgeAsset':mode==='restore'?'restoreAsset':mode==='document'?'uploadDocument':'deleteAsset';
 if(ArchiveUI.busy||!can(required)||(mode==='document'&&!can('deleteAsset')&&!can('restoreAsset')))return toast('Akses tidak tersedia.','warning');
 const list=ids.map(id=>State.data.assets.find(a=>a.id===id)).filter(Boolean);
 if(!list.length||list.length!==ids.length||list.length>100)return toast('Pilih 1–100 aset yang valid.','warning');
 if(list.some(a=>mode==='archive'?a.status==='Diarsipkan':a.status!=='Diarsipkan'))return toast('Status aset sudah berubah. Muat ulang daftar.','warning');
 if(!$('assetArchiveModal')){
  const modal=document.createElement('div');modal.id='assetArchiveModal';modal.className='modal-backdrop hidden';modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('aria-labelledby','assetArchiveTitle');document.body.appendChild(modal);
  modal.addEventListener('submit',submitArchiveDialog);
 }
 ArchiveUI.modal={ids:list.map(a=>a.id),mode,owner:State.user.id,code:String(list[0].assetCode??'').trim()};
 const title=mode==='purge'?'Hapus Permanen Aset':mode==='restore'?'Pulihkan Aset':mode==='document'?'Dokumen Penghapusan Aset':'Arsipkan Aset';
 const intro=mode==='purge'?'<div class="archive-purge-warning"><strong>Penghapusan tidak dapat dibatalkan dari aplikasi.</strong><p>Data master aset dihapus dari database. Audit penghapusan tetap disimpan. Jika ada riwayat transaksi, dokumen, atau foto, penghapusan akan ditolak. Buat backup terlebih dahulu.</p></div>':mode==='restore'?'Aset kembali ke daftar aktif dengan status Perlu Verifikasi. Status siap digunakan tidak diberikan otomatis.':mode==='document'?'Unggah PDF/JPG/PNG maksimal 5 MB. Dokumen tersimpan privat dan tidak mengubah status aset.':'Seluruh riwayat, kode aset, dan dokumen dipertahankan. QR publik dinonaktifkan. Aset tidak lagi dihitung sebagai aset aktif.';
 const preview=list.map(a=>'<li><strong>'+esc(a.assetCode)+'</strong> — '+esc(a.assetName)+'</li>').join('');
 $('assetArchiveModal').innerHTML='<div class="modal-card archive-modal"><div class="modal-header"><h3 id="assetArchiveTitle" class="modal-title">'+title+'</h3><button type="button" class="modal-close-btn" aria-label="Tutup" data-close-modal="assetArchiveModal">&times;</button></div><form id="archiveForm" class="modal-body"><div>'+intro+'</div><ul class="archive-preview">'+preview+'</ul>'+
 (mode==='document'?'<label class="form-group">Pilih dokumen<input id="archiveFile" class="form-control" type="file" accept="application/pdf,image/jpeg,image/png" required></label><p class="caption-text">Jangan unggah identitas pasien atau dokumen tanpa izin.</p>':'<label class="form-group">'+(mode==='purge'?'Alasan penghapusan permanen':mode==='restore'?'Alasan pemulihan':'Alasan pengarsipan')+' <span class="req">*</span><textarea class="form-control" id="archiveReason" rows="4" required maxlength="1000" placeholder="'+(mode==='purge'?'Contoh: data uji atau input ganda yang keliru':mode==='restore'?'Contoh: pengarsipan keliru atau alat dikembalikan ke unit':'Contoh: alih kepemilikan, penghapusan inventaris atau aset tidak digunakan')+'"></textarea></label>')+
 (mode==='purge'?'<label class="form-group">Ketik kode aset <strong>'+esc(ArchiveUI.modal.code)+'</strong> untuk konfirmasi <span class="req">*</span><input id="archiveConfirmCode" class="form-control" type="text" autocomplete="off" required></label><label class="archive-purge-confirm"><input id="archiveConfirmPermanent" type="checkbox" required> <span>Saya memahami bahwa aset tidak dapat dipulihkan melalui menu Arsip.</span></label>':'')+
 '<div id="archiveError" role="alert" class="alert-box alert-danger hidden"></div><div class="modal-footer"><button class="btn btn-outline" type="button" data-close-modal="assetArchiveModal">Batal</button><button type="submit" class="btn '+(mode==='purge'?'btn-danger archive-purge-submit':'btn-primary')+'" id="archiveSubmit">'+(mode==='purge'?'Ya, Hapus Permanen':mode==='restore'?'Pulihkan':mode==='document'?'Unggah Dokumen':'Ya, Arsipkan '+list.length+' Aset')+'</button></div></form></div>';
 openModal('assetArchiveModal');setTimeout(()=>$((mode==='document'?'archiveFile':'archiveReason'))?.focus(),0);
}
async function submitArchiveDialog(e){
 if(e.target.id!=='archiveForm')return;e.preventDefault();
 const ctx=ArchiveUI.modal,btn=$('archiveSubmit'),error=$('archiveError');
 if(ArchiveUI.busy||!ctx||State.user?.id!==ctx.owner)return;
 if(!archiveBackendReady()){error.textContent=ARCHIVE_BACKEND_MESSAGE;error.classList.remove('hidden');return;}
 if(ctx.mode==='purge'&&(State.user?.role!=='SUPER_ADMIN'||!can('purgeAsset'))){error.textContent='Khusus Super Administrator.';error.classList.remove('hidden');return;}
 let reason='',file=null,confirmationCode='';
 if(ctx.mode==='purge'){
  confirmationCode=$('archiveConfirmCode').value.trim();
  if(confirmationCode!==ctx.code||!$('archiveConfirmPermanent').checked){error.textContent='Ketik kode aset dengan tepat dan centang persetujuan.';error.classList.remove('hidden');return;}
 }
 if(ctx.mode==='document'){file=$('archiveFile').files[0];if(!file||!['application/pdf','image/jpeg','image/png'].includes(file.type)||file.size>5*1024*1024||file.size<1){error.textContent='Pilih PDF/JPG/PNG maksimal 5 MB.';error.classList.remove('hidden');return;}}
 else{reason=$('archiveReason').value.trim();if(!reason){error.textContent='Alasan wajib diisi.';error.classList.remove('hidden');return;}}
 ArchiveUI.busy=true;btn.disabled=true;error.classList.add('hidden');
 let committed=false;
 try{
  if(ctx.mode==='document'){
   const batchId=await uploadV4(ctx.ids[0],'document',[{file,duration:0}]);
   if(State.user?.id!==ctx.owner)throw new Error('Sesi berubah. Silakan ulangi unggahan.');
   await api('uploadDocument',{assetId:ctx.ids[0],type:'Dokumen Penghapusan Aset',batchId});
  }else if(ctx.mode==='purge'){
   await api('purgeAsset',{id:ctx.ids[0],reason,confirmationCode,confirmPermanent:true});
  }else{
   await api(ctx.mode==='restore'?'restoreAsset':'deleteAsset',{ids:ctx.ids,reason});
  }
  committed=true;if(State.user?.id!==ctx.owner)return;closeModal('assetArchiveModal');
  ArchiveUI.selected.clear();ArchiveUI.tab='archived';ArchiveUI.page=1;ArchiveUI.query='';ArchiveUI.location='';
  toast(ctx.mode==='purge'?'Aset dihapus permanen. Jejak audit tetap tersimpan.':ctx.mode==='restore'?'Aset dipulihkan ke Perlu Verifikasi.':ctx.mode==='document'?'Dokumen penghapusan tersimpan.':ctx.ids.length+' aset diarsipkan.','success');
  await refreshData(true);if(State.user?.id===ctx.owner)setRoute('archive');
 }catch(err){
  if(committed){toast('Perubahan tersimpan, tetapi daftar gagal dimuat. Muat ulang halaman.','warning');}
  else if(State.user?.id===ctx.owner){error.textContent=err.message;error.classList.remove('hidden');}
 }finally{ArchiveUI.busy=false;btn.disabled=false;}
}
