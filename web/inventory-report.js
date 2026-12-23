/* AAMS Inventory Report — standalone read-only XLSX writer (OOXML + ZIP store).
 * No dependency on the backup/migration module or additional CDN libraries.
 */
(function(root){
  'use strict';
  const NS='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const REL='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const PKG='http://schemas.openxmlformats.org/package/2006/relationships';
  const MIME='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const XML='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const encoder=new TextEncoder();
  const txt=v=>v==null?'':String(v);
  const clean=v=>txt(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g,'').slice(0,32767);
  const x=v=>clean(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;').replace(/\r/g,'&#13;');
  const col=i=>{let n=i+1,s='';while(n){n--;s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26);}return s;};
  function dateSerial(v){
    const m=/^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/.exec(txt(v));
    if(!m)return null;
    const y=Number(m[1]),mo=Number(m[2]),d=Number(m[3]);
    if(y<1900||y>9999)return null;
    const ms=Date.UTC(y,mo-1,d),dt=new Date(ms);
    if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==mo-1||dt.getUTCDate()!==d)return null;
    return (ms-Date.UTC(1899,11,31))/86400000+(ms>=Date.UTC(1900,2,1)?1:0);
  }
  function dateKey(date){
    const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
    const part=t=>parts.find(a=>a.type===t).value;
    return part('year')+'-'+part('month')+'-'+part('day');
  }
  const displayDate=date=>new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'long',timeStyle:'short',hourCycle:'h23'}).format(date)+' WIB';
  // Style indices: 0 normal, 1 hospital, 2 title, 3 subtitle, 4 header, 5/6 body,
  // 7/8 date, 9/10 rupiah, 11 success, 12 warning, 13 danger, 14 neutral,
  // 15 KPI label, 16 KPI value, 17 note, 18/19 percent, 20 section, 21/22 numeric.
  function styles(){
    const font=(size,color,bold=false)=>'<font>'+(bold?'<b/>':'')+'<sz val="'+size+'"/><color rgb="FF'+color+'"/><name val="Calibri"/><family val="2"/></font>';
    const fill=c=>'<fill><patternFill patternType="solid"><fgColor rgb="FF'+c+'"/><bgColor indexed="64"/></patternFill></fill>';
    const fonts=[font(11,'22364B'),font(12,'FFFFFF',true),font(22,'FFFFFF',true),font(11,'D9E6F5'),font(10,'FFFFFF',true),font(11,'176647',true),font(11,'915E0B',true),font(11,'A12632',true),font(11,'475569',true),font(10,'36506D',true),font(25,'14385C',true),font(10,'52667A'),font(12,'14385C',true)];
    const fills=['<fill><patternFill patternType="none"/></fill>','<fill><patternFill patternType="gray125"/></fill>',...['123B70','123B70','255986','FFFFFF','F0F5FA','DEF5E7','FFF2CE','FCE3E5','E9EDF2','EAF2FA','DCE8F4','D5AB4D'].map(fill)];
    const borders=['<border><left/><right/><top/><bottom/><diagonal/></border>','<border><left/><right/><top/><bottom style="thin"><color rgb="FFD6E1EB"/></bottom><diagonal/></border>'];
    const xf=(f,fi,b=0,num=0,align='left',wrap=true)=>'<xf numFmtId="'+num+'" fontId="'+f+'" fillId="'+fi+'" borderId="'+b+'" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="'+align+'" vertical="center" wrapText="'+(wrap?1:0)+'"/></xf>';
    const formats=[xf(0,0),xf(1,2),xf(2,2),xf(3,3),xf(4,4,0,0,'center'),xf(0,5,1),xf(0,6,1),xf(0,5,1,164,'center'),xf(0,6,1,164,'center'),xf(0,5,1,165,'right'),xf(0,6,1,165,'right'),xf(5,7,1,0,'center'),xf(6,8,1,0,'center'),xf(7,9,1,0,'center'),xf(8,10,1,0,'center'),xf(9,11),xf(10,11),xf(11,0),xf(0,5,1,166,'right'),xf(0,6,1,166,'right'),xf(12,12),xf(0,5,1,0,'right'),xf(0,6,1,0,'right')];
    return XML+'<styleSheet xmlns="'+NS+'"><numFmts count="3"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="&quot;Rp&quot; #,##0.00"/><numFmt numFmtId="166" formatCode="0.0%"/></numFmts><fonts count="'+fonts.length+'">'+fonts.join('')+'</fonts><fills count="'+fills.length+'">'+fills.join('')+'</fills><borders count="2">'+borders.join('')+'</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="'+formats.length+'">'+formats.join('')+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="0"/></styleSheet>';
  }
  function cell(v,s=0){return {v,s};}
  function row(cells,height=24){return {cells,height};}
  function band(value,s,width,height){return row([cell(value,s),...Array.from({length:width-1},()=>cell('',s))],height);}
  function cellXML(c,ref){
    if(typeof c.v==='number'&&Number.isFinite(c.v))return '<c r="'+ref+'" s="'+c.s+'"><v>'+c.v+'</v></c>';
    if(c.v==null||c.v==='')return '<c r="'+ref+'" s="'+c.s+'"/>';
    // All user text is explicitly inlineStr, including =, +, - and @ prefixes.
    return '<c r="'+ref+'" s="'+c.s+'" t="inlineStr"><is><t xml:space="preserve">'+x(txt(c.v).replace(/_x[0-9a-fA-F]{4}_/g,m=>'_x005F_'+m.slice(1)))+'</t></is></c>';
  }
  function worksheet({rows,widths,merges=[],headerRow=0,filterEnd=0,dataBars=[],landscape=true}){
    const last=col(widths.length-1);
    const view=headerRow?'<pane xSplit="2" ySplit="'+headerRow+'" topLeftCell="C'+(headerRow+1)+'" activePane="bottomRight" state="frozen"/><selection pane="bottomRight" activeCell="C'+(headerRow+1)+'" sqref="C'+(headerRow+1)+'"/>':'<selection activeCell="A1" sqref="A1"/>';
    const cols=widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('');
    const data=rows.map((r,i)=>'<row r="'+(i+1)+'" ht="'+r.height+'" customHeight="1">'+r.cells.map((c,j)=>cellXML(c,col(j)+(i+1))).join('')+'</row>').join('');
    const cf=dataBars.map((r,i)=>'<conditionalFormatting sqref="'+r+'"><cfRule type="dataBar" priority="'+(i+1)+'"><dataBar showValue="0"><cfvo type="num" val="0"/><cfvo type="num" val="1"/><color rgb="FFB6CFE7"/></dataBar></cfRule></conditionalFormatting>').join('');
    return XML+'<worksheet xmlns="'+NS+'" xmlns:r="'+REL+'"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:'+last+rows.length+'"/><sheetViews><sheetView showGridLines="0" workbookViewId="0" zoomScale="90">'+view+'</sheetView></sheetViews><sheetFormatPr defaultRowHeight="24"/><cols>'+cols+'</cols><sheetData>'+data+'</sheetData>'+(filterEnd?'<autoFilter ref="A'+headerRow+':'+last+filterEnd+'"/>':'')+(merges.length?'<mergeCells count="'+merges.length+'">'+merges.map(r=>'<mergeCell ref="'+r+'"/>').join('')+'</mergeCells>':'')+cf+'<printOptions horizontalCentered="1"/><pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="'+(landscape?'landscape':'portrait')+'" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;LAAMS RSUA | Inventaris&amp;RHalaman &amp;P dari &amp;N</oddFooter></headerFooter></worksheet>';
  }
  const statusStyle=v=>{
    const t=txt(v).toLowerCase();
    if(['baik','berfungsi','terkalibrasi','valid'].includes(t))return 11;
    if(['dalam perbaikan','butuh kalibrasi','mendekati jatuh tempo','perlu verifikasi','cukup baik','rusak ringan'].includes(t))return 12;
    if(['rusak','rusak berat','terlambat','tidak berfungsi'].includes(t))return 13;
    return 14;
  };
  const countBy=(assets,key)=>{
    const map=new Map();
    for(const a of assets){const v=txt(a[key]).trim()||'Belum tercatat';map.set(v,(map.get(v)||0)+1);}
    return Array.from(map.entries()).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'id'));
  };
  function reportModel(assets,settings={},generatedAt=new Date()){
    if(!Array.isArray(assets))throw Error('Data inventaris tidak tersedia.');
    if(!(generatedAt instanceof Date)||!Number.isFinite(+generatedAt))throw Error('Waktu ekspor tidak valid.');
    if(assets.length>1048569)throw Error('Jumlah aset melebihi kapasitas satu worksheet Excel.');
    const list=assets.slice().sort((a,b)=>txt(a.assetCode).localeCompare(txt(b.assetCode),'id',{numeric:true}));
    const today=dateKey(generatedAt),serial=dateSerial(today),total=list.length;
    const active=list.filter(a=>a.status!=='Diarsipkan');
    return {list,total,today,generatedAt,settings,
      functioning:list.filter(a=>a.status==='Berfungsi').length,
      archived:list.filter(a=>a.status==='Diarsipkan').length,
      overdue:active.filter(a=>dateSerial(a.nextCalibration)!==null&&dateSerial(a.nextCalibration)<serial).length,
      noDate:active.filter(a=>dateSerial(a.nextCalibration)===null).length,
      dueToday:active.filter(a=>dateSerial(a.nextCalibration)===serial).length,
      status:countBy(list,'status'),conditions:countBy(list,'condition'),locations:countBy(list,'location'),categories:countBy(list,'category')};
  }
  function heading(m,title,n){
    return [band(m.settings.hospitalName||'RS Universitas Airlangga',1,n,25),
      band(title,2,n,37),band((m.settings.departmentName||'Instalasi Anestesi')+'  |  Semua periode  |  '+displayDate(m.generatedAt),3,n,32)];
  }
  const baseMerges=n=>['A1:'+col(n-1)+'1','A2:'+col(n-1)+'2','A3:'+col(n-1)+'3'];
  function summary(m){
    const n=8,rows=heading(m,'LAPORAN INVENTARIS ASET',n),merges=baseMerges(n),bars=[];
    const addBand=(value,s,h)=>{rows.push(band(value,s,n,h));merges.push('A'+rows.length+':H'+rows.length);};
    rows.push(row([],9));
    rows.push(row(['TOTAL ASET','STATUS BERFUNGSI','DIARSIPKAN','KALIBRASI LEWAT TEMPO'].flatMap(v=>[cell(v,15),cell('',15)]),29));
    rows.push(row([m.total,m.functioning,m.archived,m.overdue].flatMap(v=>[cell(v,16),cell('',16)]),40));
    for(let r=5;r<=6;r++)for(let i=0;i<n;i+=2)merges.push(col(i)+r+':'+col(i+1)+r);
    addBand('Kalibrasi aset nonarsip: '+m.dueToday+' jatuh tempo hari ini • '+m.noDate+' tanggal berikutnya kosong/tidak valid.',17,30);
    addBand('Status “Berfungsi” adalah status tercatat, bukan sertifikasi kesiapan klinis. Data merupakan snapshot saat ekspor, termasuk aset diarsipkan.',17,36);
    const section=(label,items)=>{
      rows.push(row([],10));addBand(label,20,26);
      rows.push(row([cell('Keterangan',4),...Array(4).fill(cell('',4)),cell('Jumlah',4),cell('Proporsi',4),cell('Distribusi',4)],25));
      merges.push('A'+rows.length+':E'+rows.length);
      const start=rows.length+1;
      if(!items.length)addBand('Belum ada data aset.',17,24);
      items.forEach(([name,num],i)=>{const s=i%2?6:5;rows.push(row([cell(name,s),...Array(4).fill(cell('',s)),cell(num,i%2?22:21),cell(m.total?num/m.total:0,i%2?19:18),cell(m.total?num/m.total:0,i%2?19:18)],25));merges.push('A'+rows.length+':E'+rows.length);});
      // Separate numeric percentage (G) and native Excel data bar (H).
      if(items.length)bars.push('H'+start+':H'+rows.length);
    };
    section('Distribusi menurut status',m.status);section('Distribusi menurut kondisi',m.conditions);
    section('Rekap lokasi / ruangan',m.locations);section('Rekap kategori',m.categories);
    rows.push(row([],12));addBand('Rincian administratif: tab Inventaris Aset dan Detail Aset. Laporan ini bukan file backup / restore database.',17,34);
    rows.push(row([],10));
    rows.push(row([cell('Disusun oleh',20),cell('',20),cell('',20),cell('',20),cell('Diperiksa oleh',20),cell('',20),cell('',20),cell('',20)],26));
    merges.push('A'+rows.length+':D'+rows.length,'E'+rows.length+':H'+rows.length);
    rows.push(row([cell('Nama / tanda tangan: __________________',17),cell('',17),cell('',17),cell('',17),cell('Nama / tanda tangan: __________________',17),cell('',17),cell('',17),cell('',17)],50));
    merges.push('A'+rows.length+':D'+rows.length,'E'+rows.length+':H'+rows.length);
    return {name:'Ringkasan',xml:worksheet({rows,widths:[15,13,15,13,15,13,15,13],merges,dataBars:bars}),printTitle:false};
  }
  const inventoryCols=[['No.',5,'number'],['Kode aset',17,'assetCode'],['Nama aset',30,'assetName'],['Kategori',20,'category'],['Lokasi / ruangan',20,'location'],['Kondisi',15,'condition','status'],['Status aset',20,'status','status'],['Kalibrasi berikutnya',18,'nextCalibration','date'],['Status kalibrasi',20,'calibrationStatus','status']];
  const detailCols=[['No.',5,'number'],['Kode aset',17,'assetCode'],['Nama aset',29,'assetName'],['Merek / model',23,'brandModel'],['Nomor seri',18,'serialNumber'],['Tanggal pembelian',18,'purchaseDate','date'],['Nilai perolehan',20,'purchasePrice','currency'],['Vendor',22,'vendor'],['Kalibrasi terakhir',18,'lastCalibration','date'],['Catatan',34,'notes']];
  function tableSheet(m,name,title,columns){
    const n=columns.length,rows=heading(m,title,n),merges=baseMerges(n);
    rows.push(band(m.total+' aset  |  Semua periode (snapshot saat ekspor)  |  Termasuk aset diarsipkan',20,n,26));merges.push('A4:'+col(n-1)+'4');
    rows.push(row(columns.map(c=>cell(c[0],4)),34));
    m.list.forEach((a,i)=>{
      let lines=1;
      const cells=columns.map(([label,w,key,type])=>{
        const stripe=i%2,base=stripe?6:5;
        if(key==='number')return cell(i+1,stripe?22:21);
        const v=a[key];
        if(type==='date'){const serial=dateSerial(v);return serial===null?cell(v?txt(v):'',base):cell(serial,stripe?8:7);}
        if(type==='currency'){const num=Number(v);return v!=null&&txt(v).trim()!==''&&Number.isFinite(num)?cell(num,stripe?10:9):cell(txt(v),base);}
        const str=txt(v);
        lines=Math.max(lines,str.split(/\r?\n/).reduce((acc,line)=>acc+Math.max(1,Math.ceil(line.length/Math.max(5,w-2))),0));
        return cell(str,type==='status'&&str?statusStyle(str):base);
      });
      rows.push(row(cells,Math.max(29,Math.min(380,lines*14+12))));
    });
    const end=rows.length;
    if(!m.total){rows.push(band('Belum ada data aset.',17,n,26));merges.push('A6:'+col(n-1)+'6');}
    return {name,xml:worksheet({rows,widths:columns.map(c=>c[1]),merges,headerRow:5,filterEnd:m.total?end:0}),printTitle:true};
  }
  function contentTypes(sheets){
    return XML+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+sheets.map((s,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>';
  }
  const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=(n&1)?(0xEDB88320^(n>>>1)):n>>>1;return n>>>0;});
  function crc32(bytes){let c=0xFFFFFFFF;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0;}
  // ZIP 2.0, store method; no compression/decompression runtime is required.
  function zip(files){
    const local=[],central=[];let offset=0,cdSize=0;
    function header(size){const b=new Uint8Array(size),d=new DataView(b.buffer);return {b,u16:(i,v)=>d.setUint16(i,v,true),u32:(i,v)=>d.setUint32(i,v,true)};}
    for(const [name,content] of Object.entries(files)){
      const n=encoder.encode(name),bytes=encoder.encode(content),crc=crc32(bytes),l=header(30),c=header(46);
      if(offset+bytes.length+30+n.length>0xFFFFFFFF)throw Error('Ukuran laporan terlalu besar.');
      l.u32(0,0x04034b50);l.u16(4,20);l.u16(6,0x800);l.u16(12,33);l.u32(14,crc);l.u32(18,bytes.length);l.u32(22,bytes.length);l.u16(26,n.length);
      c.u32(0,0x02014b50);c.u16(4,20);c.u16(6,20);c.u16(8,0x800);c.u16(14,33);c.u32(16,crc);c.u32(20,bytes.length);c.u32(24,bytes.length);c.u16(28,n.length);c.u32(42,offset);
      local.push(l.b,n,bytes);central.push(c.b,n);offset+=30+n.length+bytes.length;cdSize+=46+n.length;
    }
    const end=header(22),count=Object.keys(files).length;end.u32(0,0x06054b50);end.u16(8,count);end.u16(10,count);end.u32(12,cdSize);end.u32(16,offset);
    const all=new Uint8Array(offset+cdSize+22);let pos=0;for(const b of [...local,...central,end.b]){all.set(b,pos);pos+=b.length;}return all;
  }
  function build(assets,settings={},generatedAt=new Date()){
    const m=reportModel(assets,settings,generatedAt),sheets=[summary(m),tableSheet(m,'Inventaris Aset','DAFTAR INVENTARIS ASET',inventoryCols),tableSheet(m,'Detail Aset','DETAIL ADMINISTRATIF ASET',detailCols)];
    const files={
      '[Content_Types].xml':contentTypes(sheets),
      '_rels/.rels':XML+'<Relationships xmlns="'+PKG+'"><Relationship Id="rId1" Type="'+REL+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      'xl/workbook.xml':XML+'<workbook xmlns="'+NS+'" xmlns:r="'+REL+'"><bookViews><workbookView activeTab="0"/></bookViews><sheets>'+sheets.map((s,i)=>'<sheet name="'+x(s.name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets><definedNames>'+sheets.map((s,i)=>s.printTitle?'<definedName name="_xlnm.Print_Titles" localSheetId="'+i+'">\''+x(s.name)+'\'!$1:$5</definedName>':'').join('')+'</definedNames></workbook>',
      'xl/_rels/workbook.xml.rels':XML+'<Relationships xmlns="'+PKG+'">'+sheets.map((s,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+REL+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'<Relationship Id="rId'+(sheets.length+1)+'" Type="'+REL+'/styles" Target="styles.xml"/></Relationships>',
      'xl/styles.xml':styles()
    };
    sheets.forEach((s,i)=>files['xl/worksheets/sheet'+(i+1)+'.xml']=s.xml);
    return {bytes:zip(files),filename:'AAMS_RSUA_Laporan_Inventaris_'+m.today+'.xlsx',count:m.total};
  }
  function download(assets,settings,at){
    const report=build(assets,settings,at),url=URL.createObjectURL(new Blob([report.bytes],{type:MIME}));
    const a=document.createElement('a');a.href=url;a.download=report.filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);return report.count;
  }
  const api={build,download,reportModel,dateSerial};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.AAMSInventoryReport=api;
})(typeof window!=='undefined'?window:globalThis);
