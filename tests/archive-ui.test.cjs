const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../web/archive.js'),'utf8');
function init(role){
 const assets=[{id:'a',assetCode:'AA1',assetName:'Active',status:'Berfungsi',location:'OK 1'},{id:'b',assetCode:'BB2',assetName:'Archived',status:'Diarsipkan',location:'OK 2',archiveReason:'<script>uji</script>',archivedBy:'Admin',archivedAt:'2026-12-23T07:00:00Z'}];
 const nodes={archiveResults:{innerHTML:''}};
 const c={State:{user:{id:role},route:'archive',data:{assets,documents:[]}},can:a=>role==='admin',esc:v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'),badgeFor:v=>String(v),$:id=>nodes[id],toast:()=>{},renderV3:()=>{},setTimeout:()=>{},Intl,Date};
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
