const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../web/archive.js'),'utf8');
function init(role){
 const assets=[{id:'a',assetCode:'AA1',assetName:'Active',status:'Berfungsi',location:'OK 1'},{id:'b',assetCode:'BB2',assetName:'Archived',status:'Diarsipkan',location:'OK 2',archiveReason:'<script>uji</script>',archivedBy:'Admin',archivedAt:'2026-12-23T07:00:00Z'}];
 const nodes={archiveResults:{innerHTML:''}};
 const c={State:{user:{id:role,role:role==='admin'?'SUPER_ADMIN':role==='pjr'?'PJR':'PERAWAT'},route:'archive',data:{assets,documents:[],archiveLifecycleVersion:43}},can:a=>role==='admin'||role==='pjr',esc:v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'),badgeFor:v=>String(v),$:id=>nodes[id],toast:()=>{},renderV3:()=>{},setTimeout:()=>{},Intl,Date};
 vm.createContext(c);vm.runInContext(source,c);return {c,nodes,run:s=>vm.runInContext(s,c)};
}
test('archive UI separates active and archived, escapes reason and enables restore for authorized user',()=>{
 const {nodes,run}=init('admin');
 run('archivePageHtml();renderArchiveResults()');
 assert.match(nodes.archiveResults.innerHTML,/Archived/);assert.doesNotMatch(nodes.archiveResults.innerHTML,/Active/);
 assert.match(nodes.archiveResults.innerHTML,/&lt;script&gt;uji&lt;\/script&gt;/);
 assert.match(nodes.archiveResults.innerHTML,/archiveRestore/);
 run('archiveHandleClick("archiveTab","active");renderArchiveResults()');
 assert.match(nodes.archiveResults.innerHTML,/Active/);assert.doesNotMatch(nodes.archiveResults.innerHTML,/Archived/);
 run('archiveHandleClick("archiveSelectPage","");renderArchiveResults()');assert.match(nodes.archiveResults.innerHTML,/Arsipkan 1 aset/);
 run('ArchiveUI.query="nonsense";renderArchiveResults()');assert.match(nodes.archiveResults.innerHTML,/Tidak ada aset aktif/);
});
test('read-only user sees archive but cannot use archive/restore/document upload',()=>{
 const {nodes,run}=init('nurse');const page=run('archivePageHtml()');run('renderArchiveResults()');
 assert.doesNotMatch(page,/Arsipkan Aset \(Massal\)/);
 assert.doesNotMatch(nodes.archiveResults.innerHTML,/archiveRestore|archiveDoc"/);
});
test('permanent delete button is archive-only, admin-only, and gated by backend version',()=>{
 const admin=init('admin');assert.doesNotMatch(admin.run('archivePageHtml()'),/Backend arsip belum diperbarui/);
 admin.run('renderArchiveResults()');assert.match(admin.nodes.archiveResults.innerHTML,/archivePurge/);
 admin.run('archiveHandleClick("archiveTab","active");renderArchiveResults()');
 assert.doesNotMatch(admin.nodes.archiveResults.innerHTML,/archivePurge/);
 const pjr=init('pjr');pjr.run('archivePageHtml();renderArchiveResults()');
 assert.match(pjr.nodes.archiveResults.innerHTML,/archiveRestore/);
 assert.doesNotMatch(pjr.nodes.archiveResults.innerHTML,/archivePurge/);
 const stale=init('admin');stale.run('delete State.data.archiveLifecycleVersion');
 assert.match(stale.run('archivePageHtml()'),/Backend arsip belum diperbarui/);
 stale.run('renderArchiveResults()');assert.doesNotMatch(stale.nodes.archiveResults.innerHTML,/archivePurge/);
 let notice='';stale.c.toast=m=>notice=m;
 stale.run('openArchiveDialog(["a"],"archive")');assert.match(notice,/Deploy Supabase Backend V2/);
});
test('purge modal explains risk and requires exact code and acknowledgement before API',async()=>{
 const {c,nodes,run}=init('admin');
 nodes.assetArchiveModal={innerHTML:''};
 c.openModal=()=>{};c.closeModal=()=>{};c.refreshData=async()=>{};c.setRoute=()=>{};
 run('openArchiveDialog(["b"],"purge")');
 assert.match(nodes.assetArchiveModal.innerHTML,/Hapus Permanen Aset/);
 assert.match(nodes.assetArchiveModal.innerHTML,/archiveConfirmCode/);
 assert.match(nodes.assetArchiveModal.innerHTML,/archiveConfirmPermanent/);
 nodes.archiveConfirmCode={value:'incorrect'};nodes.archiveConfirmPermanent={checked:true};
 nodes.archiveReason={value:'Data uji'};nodes.archiveError={textContent:'',classList:{add(){},remove(){}}};nodes.archiveSubmit={disabled:false};
 let calls=[];c.api=async(a,d)=>calls.push({action:a,...d});
 c.ev={target:{id:'archiveForm'},preventDefault(){}};
 await run('submitArchiveDialog(ev)');assert.equal(calls.length,0);
 nodes.archiveConfirmCode.value='BB2';nodes.archiveConfirmPermanent.checked=false;
 await run('submitArchiveDialog(ev)');assert.equal(calls.length,0);
 nodes.archiveConfirmPermanent.checked=true;await run('submitArchiveDialog(ev)');
 assert.equal(calls.length,1);assert.equal(calls[0].action,'purgeAsset');assert.equal(calls[0].id,'b');assert.equal(calls[0].confirmationCode,'BB2');assert.equal(calls[0].confirmPermanent,true);
});
