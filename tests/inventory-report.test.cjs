const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const report=require('../web/inventory-report.js');
const at=new Date('2026-12-23T07:00:00Z');
const assets=[
 {assetCode:'0001',assetName:'=1+1',serialNumber:'00009',status:'Berfungsi',condition:'Baik',location:'OK 1',category:'Anestesi & ICU',purchasePrice:1000000.50,purchaseDate:'2025-02-28',nextCalibration:'2026-12-20',calibrationStatus:'Terlambat'},
 {assetCode:'A-2',assetName:'Monitor',status:'Diarsipkan',condition:'Rusak',location:'OK 2',nextCalibration:'2025-01-01'},
 {assetCode:'A-3',assetName:'Syringe pump',status:'Perlu Verifikasi',condition:'Cukup Baik',nextCalibration:'2026-12-23'},
 {assetCode:'A-4',assetName:'Alat',status:'Dalam Perbaikan',condition:'Rusak',nextCalibration:'2026-02-31'}
];
function parts(bytes){
 let pos=0;const b=Buffer.from(bytes),out={};
 while(b.readUInt32LE(pos)===0x04034b50){
  const len=b.readUInt32LE(pos+18),nameLen=b.readUInt16LE(pos+26),extraLen=b.readUInt16LE(pos+28);
  const name=b.subarray(pos+30,pos+30+nameLen).toString(),start=pos+30+nameLen+extraLen;
  out[name]=b.subarray(start,start+len).toString();pos=start+len;
 }
 return out;
}
test('snapshot all assets, archives included; calibration metrics only for nonarchived',()=>{
 const m=report.reportModel(assets,{},at);
 assert.equal(m.total,4);assert.equal(m.functioning,1);assert.equal(m.archived,1);assert.equal(m.overdue,1);assert.equal(m.noDate,1);assert.equal(m.dueToday,1);
 assert.equal(m.status.reduce((n,e)=>n+e[1],0),m.total);
 assert.equal(report.dateSerial('2026-02-31'),null);
 assert.equal(report.dateSerial('1900-03-01'),61);
});
test('XLSX contains report sheets, safe inline strings, numeric dates and prices, formatting',()=>{
 const r=report.build(assets,{hospitalName:'RS & Uji'},at),p=parts(r.bytes);
 assert.equal(r.filename,'AAMS_RSUA_Laporan_Inventaris_2026-12-23.xlsx');
 assert.match(p['xl/workbook.xml'],/name="Ringkasan".*name="Inventaris Aset".*name="Detail Aset"/);
 assert.match(p['xl/worksheets/sheet1.xml'],/RS &amp; Uji/);
 assert.match(p['xl/worksheets/sheet1.xml'],/type="dataBar"/);
 assert.match(p['xl/worksheets/sheet2.xml'],/r="B6"[^>]*t="inlineStr"[^>]*><is><t[^>]*>0001</);
 assert.match(p['xl/worksheets/sheet2.xml'],/r="C6"[^>]*t="inlineStr"[^>]*><is><t[^>]*>=1\+1</);
 assert.doesNotMatch(p['xl/worksheets/sheet2.xml'],/<f[ >]/);
 assert.match(p['xl/worksheets/sheet2.xml'],/autoFilter ref="A5:I9"/);
 assert.match(p['xl/worksheets/sheet3.xml'],/r="G6" s="9"><v>1000000.5<\/v>/);
 assert.match(p['xl/worksheets/sheet3.xml'],/r="E6"[^>]*t="inlineStr"[^>]*><is><t[^>]*>00009</);
});
test('empty inventory is a valid report, not a fake asset',()=>{
 const r=report.build([],{},at),p=parts(r.bytes);
 assert.equal(r.count,0);assert.match(p['xl/worksheets/sheet2.xml'],/Belum ada data aset/);
 assert.doesNotMatch(p['xl/worksheets/sheet2.xml'],/autoFilter/);
});
test('UI export gets fresh authorized data and restores button after failure',async()=>{
 const source=fs.readFileSync(require.resolve('../web/app.js'),'utf8');
 const fn=source.slice(source.indexOf('async function exportExcel('),source.indexOf('function printReport('));
 let args,action,notices=[],downloads=0;
 const ctx={State:{user:{id:'a'},data:{assets:[]}},window:{AAMSInventoryReport:{download(a,s){downloads++;args=[a,s];return a.length;}}},api:async(a)=>{action=a;return {user:{id:'a'},data:{assets,settings:{hospitalName:'RS'}}};},toast:(...a)=>notices.push(a)};
 vm.createContext(ctx);vm.runInContext(fn,ctx);
 const b={disabled:false};await ctx.exportExcel(b);
 assert.equal(action,'getAllData');assert.equal(downloads,1);assert.equal(args[0],assets);assert.equal(b.disabled,false);
 ctx.api=async()=>{throw Error('offline');};await ctx.exportExcel(b);assert.equal(downloads,1);assert.equal(b.disabled,false);assert.equal(notices.at(-1)[1],'error');
 ctx.State.user=null;await ctx.exportExcel(b);assert.equal(downloads,1);assert.equal(notices.at(-1)[1],'warning');
});
