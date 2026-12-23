// AAMS V4: isolated operation engine. No Google services; persistence is an atomic SQL diff.
const SHEETS = {
  ASSETS: 'Assets',
  MAINTENANCE: 'Maintenance',
  MUTATIONS: 'Mutations',
  LOANS: 'Loans',
  MIGRATIONS: 'Migrations',
  AUDIT: 'AuditLogs',
  USERS: 'Users',
  SETTINGS: 'Settings',
  REPORTS: 'AssetReports'
};

export const HEADERS = {
  Assets: [
    'id', 'assetCode', 'assetName', 'brandModel', 'serialNumber', 'category',
    'location', 'purchaseDate', 'purchasePrice', 'vendor', 'condition', 'status',
    'lastCalibration', 'nextCalibration', 'calibrationStatus', 'notes',
    'photoUrl', 'docName', 'createdAt', 'updatedAt',
    'archiveReason','archivedAt','archivedBy','archivedById','archivePreviousStatus','restoreReason','restoredAt','restoredBy','restoredById'
  ],
  Maintenance: [
    'id', 'assetCode', 'assetName', 'location', 'activityType',
    'scheduleDate', 'completedDate', 'status', 'pic', 'notes', 'createdAt'
  ],
  Mutations: [
    'id', 'date', 'assetCode', 'assetName', 'fromLocation',
    'toLocation', 'officer', 'status', 'notes', 'createdAt'
  ],
  Loans: [
    'id', 'date', 'assetCode', 'assetName', 'fromLocation',
    'toLocation', 'borrower', 'returnDate', 'status', 'notes', 'createdAt'
  ],
  Migrations: [
    'id', 'date', 'fileName', 'recordCount', 'operator', 'status', 'summary'
  ],
  AuditLogs: [
    'id', 'timestamp', 'actor', 'module', 'action', 'detail', 'status'
  ],
  Users: [
    'id', 'name', 'username', 'authId', 'role', 'unit', 'active', 'createdAt', 'authEmail'
  ],
  Settings: [
    'key', 'value'
  ],
  Roles: ['id','name'],
  RolePermissions: ['id','role','action','allowed'],
  RoleDelegations: ['id','delegateId','delegatorId','location','startAt','endAt','status','reason','createdAt'],
  StockOpnames: ['id','location','status','startedBy','startedAt','closedBy','closedAt'],
  StockOpnameDetails: ['id','sessionId','assetId','assetCode','expectedLocation','result','actualLocation','notes','checkedBy','checkedAt'],
  Documents: ['id','assetId','type','name','fileId','uploadedBy','uploadedAt','status','verifiedBy','verifiedAt'],
  Notifications: ['id','userId','key','readAt'],
  ApprovalLogs: ['id','timestamp','actorId','actor','action','target','detail'],
  ReportAttachments: ['id','reportId','fileId','name','mime','size','createdAt'],
  ReportActivities: ['id','reportId','actor','action','detail','createdAt'],
  AssetReports: [
    'id', 'reportDate', 'assetId', 'assetCode', 'assetName', 'location',
    'categoryIssue', 'urgency', 'description', 'reporterName', 'reporterRole',
    'appliedAssetStatus', 'maintenanceId', 'status', 'resolvedBy', 'resolvedAt', 'createdAt',
    'reportType', 'reporterContact', 'source', 'appliedLocation', 'reporterId','reporterUnit','priority','observedCondition','initialActions' 
  ]
};


export function createEngine(input, session=null) {
 const rows=structuredClone(input||{});const changes=new Map();
 const keyOf=(n,r)=>String(n==='Settings'?r.key:r.id);
 function normalize(n,r){const out={};for(const k of HEADERS[n])out[k]=r[k]??'';return out;}
 function sheetToObjects(n){return rows[n]||[];}
 function appendObject(n,r){const v=normalize(n,r),key=keyOf(n,v);if(!key||sheetToObjects(n).some(x=>keyOf(n,x)===key))throw new Error('ID tidak valid atau duplikat: '+n);(rows[n]??=[]).push(v);changes.set(n+'\0'+key,{kind:n,key,body:v});return v;}
 function updateRowById(n,id,r){const a=sheetToObjects(n),i=a.findIndex(x=>keyOf(n,x)===String(id));if(i<0)return false;const v=normalize(n,r);if(keyOf(n,v)!==String(id))throw new Error('ID tidak boleh berubah.');a[i]=v;changes.set(n+'\0'+id,{kind:n,key:String(id),body:v});return true;}
 function deleteRowById(n,id){const a=sheetToObjects(n),i=a.findIndex(x=>keyOf(n,x)===String(id));if(i<0)return null;const [r]=a.splice(i,1);changes.set(n+'\0'+id,{kind:n,key:String(id),body:null});return r;}
 function generateId(p){return p+'-'+crypto.randomUUID();}
 function nowIso(){return new Date().toISOString();}
 function todayIso(){const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;}
 function formatCellDate(v){if(!v)return '';const s=String(v).trim();return /^\d{4}-\d{2}-\d{2}/.test(s)?s.slice(0,10):s;}
 function verifySession(t){return t?session:null;}
 function incidentText(v,max){return String(v||'').trim().slice(0,max);}
 function incidentActivity(id,actor,action,detail){appendObject('ReportActivities',{id:generateId('ACT'),reportId:id,actor,action,detail,createdAt:nowIso()});}
function getSettingsMap() {
  const rows = sheetToObjects(SHEETS.SETTINGS);
  const map = Object.create(null);
  rows.forEach((r) => {
    if (r.key) map[String(r.key)] = String(r.value === undefined ? '' : r.value);
  });
  return map;
}

function appendAudit(actor, moduleName, actionName, detail, status) {
  {
    appendObject(SHEETS.AUDIT, {
      id: generateId('AUD'),
      timestamp: nowIso(),
      actor: actor || 'Sistem',
      module: moduleName || '-',
      action: actionName || '-',
      detail: detail || '-',
      status: status || 'Sukses'
    });
  }
}

const V3_ACTIONS=['getAllData','saveAsset','deleteAsset','restoreAsset','purgeAsset','saveMaintenance','updateMaintenanceStatus','submitAssetReport','verifyAssetReport','rejectAssetReport','resolveAssetReport','saveMutation','saveLoan','returnLoan','importAssetsBatch','saveUser','updateUser','saveSettings','savePermission','delegateRole','endDelegation','startStock','checkStock','closeStock','uploadDocument','verifyDocument','markNotification','requestTransaction','approveTransaction','changePassword','backupDatabase'];
const V3_BASE={
 PERAWAT:['getAllData','submitAssetReport','checkStock','markNotification','requestTransaction','changePassword'],
 NIC:['getAllData','submitAssetReport','verifyAssetReport','rejectAssetReport','resolveAssetReport','saveMaintenance','updateMaintenanceStatus','saveLoan','returnLoan','uploadDocument','checkStock','startStock','markNotification','requestTransaction','approveTransaction','changePassword'],
 PJR:['getAllData','saveAsset','deleteAsset','restoreAsset','saveMaintenance','updateMaintenanceStatus','submitAssetReport','verifyAssetReport','rejectAssetReport','resolveAssetReport','saveMutation','saveLoan','returnLoan','delegateRole','endDelegation','startStock','checkStock','closeStock','uploadDocument','verifyDocument','markNotification','requestTransaction','approveTransaction','changePassword']
};
const V3_ADMIN_ONLY=['purgeAsset','importAssetsBatch','saveUser','updateUser','saveSettings','savePermission','backupDatabase'];
const V3_DELEGABLE=['saveAsset','saveMutation','closeStock','verifyDocument','resolveAssetReport'];
function canonicalRole(r){return ({'Perawat Anestesi':'PERAWAT','Admin Instalasi Anestesi':'PJR','Teknisi Medis / Kalibrasi':'LEGACY_DISABLED'})[r]||String(r||'');}

function activeDelegations(s){return sheetToObjects('RoleDelegations').filter(d=>d.delegateId===s.id&&d.status==='Aktif'&&Date.parse(d.startAt)<=Date.now()&&Date.parse(d.endAt)>Date.now());}
function targetLocation(data,action){
 const assets=sheetToObjects('Assets');
 if(action==='resolveAssetReport')return sheetToObjects('AssetReports').find(x=>x.id===data.id)?.location||'';
 if(action==='closeStock')return sheetToObjects('StockOpnames').find(x=>x.id===data.id)?.location||'';
 if(action==='verifyDocument'){const d=sheetToObjects('Documents').find(x=>x.id===data.id);return assets.find(x=>x.id===d?.assetId)?.location||'';}
 if(action==='saveAsset')return data.id?assets.find(x=>x.id===data.id)?.location||'':String(data.location||'');
 if(action==='saveMutation')return assets.find(x=>String(x.assetCode).toLowerCase()===String(data.assetCode||'').toLowerCase())?.location||'';
 return '';
}
function permitted(s,action,data,overrides){
 if(!V3_ACTIONS.includes(action))return false;
 if(s.role==='SUPER_ADMIN')return true;
 if(V3_ADMIN_ONLY.includes(action)||!V3_BASE[s.role])return false; if(['delegateRole','endDelegation'].includes(action)&&s.role!=='PJR')return false;
 const override=(overrides||sheetToObjects('RolePermissions')).find(x=>x.role===s.role&&x.action===action);
 let base=override?String(override.allowed)==='true':V3_BASE[s.role].includes(action);
 if(base && !(s.role==='NIC'&&V3_DELEGABLE.includes(action)))return true;
 if(s.role==='NIC'&&V3_DELEGABLE.includes(action)){
   const loc=targetLocation(data||{},action);
   return activeDelegations(s).some(d=>loc===d.location && (action!=="saveAsset"||!data.location||data.location===d.location));
 }
 return false;
}
function effectivePermissions(s){const o=sheetToObjects('RolePermissions'),delegated=s.role==='NIC'&&activeDelegations(s).length>0;return V3_ACTIONS.filter(a=>permitted(s,a,{},o)||(delegated&&V3_DELEGABLE.includes(a)));}
function readiness(a){if(a.status!=='Berfungsi'||a.condition==='Rusak'||a.condition==='Rusak Berat')return false;const d=String(a.nextCalibration||'');if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||d<todayIso())return false;return !sheetToObjects('AssetReports').some(r=>r.assetId===a.id&&['Baru','Diproses'].includes(r.status))&&!sheetToObjects('Maintenance').some(m=>m.assetCode===a.assetCode&&['In Progress','Pending'].includes(m.status));}
function approval(s,action,target,detail){appendObject('ApprovalLogs',{id:generateId('APR'),timestamp:nowIso(),actorId:s.id,actor:s.name,action:action,target:target,detail:detail||''});appendAudit(s.name,'Persetujuan',action,String(target)+' '+String(detail||''),'Sukses');}
function extendedAction(action,data,s){
 const actions=['savePermission','delegateRole','endDelegation','startStock','checkStock','closeStock','uploadDocument','verifyDocument','markNotification','requestTransaction','approveTransaction','changePassword','backupDatabase'];
 if(!actions.includes(action))return null;
 {
  const id=String(data.id||'');
  if(action==='savePermission'){
   if(!['PJR','NIC','PERAWAT'].includes(data.role)||!V3_ACTIONS.includes(data.action)||V3_ADMIN_ONLY.includes(data.action)||['getAllData','changePassword','delegateRole','endDelegation'].includes(data.action))throw new Error('Izin ini tidak dapat diubah.');
   const rid=data.role+'_'+data.action,rec={id:rid,role:data.role,action:data.action,allowed:String(data.allowed===true)};
   if(!updateRowById('RolePermissions',rid,rec))appendObject('RolePermissions',rec);
   approval(s,action,rid,rec.allowed);
  }else if(action==='delegateRole'){
   const u=sheetToObjects('Users').find(x=>x.id===data.delegateId&&canonicalRole(x.role)==='NIC'&&x.active==='Aktif');
   const location=String(data.location||'').trim(),end=new Date(data.endAt);
   if(!u||!location||!String(data.reason||'').trim()||isNaN(+end)||+end<=Date.now()||+end>Date.now()+86400000*7)throw new Error('NIC, lokasi, alasan dan masa berlaku maksimal 7 hari diperlukan.');
   const rec={id:generateId('DEL'),delegateId:u.id,delegatorId:s.id,location,startAt:new Date().toISOString(),endAt:end.toISOString(),status:'Aktif',reason:String(data.reason),createdAt:nowIso()};
   appendObject('RoleDelegations',rec);approval(s,action,rec.id,location);
  }else if(action==='endDelegation'){
   const d=sheetToObjects('RoleDelegations').find(x=>x.id===id);if(!d)throw new Error('Delegasi tidak ditemukan.');
   updateRowById('RoleDelegations',id,Object.assign({},d,{status:'Dicabut'}));approval(s,action,id,'Dicabut');
  }else if(action==='startStock'){
   const loc=String(data.location||'').trim();if(!loc)throw new Error('Lokasi wajib.');
   if(sheetToObjects('StockOpnames').some(x=>x.location===loc&&x.status==='Aktif'))throw new Error('Sesi lokasi sudah aktif.');
   const rec={id:generateId('STK'),location:loc,status:'Aktif',startedBy:s.name,startedAt:nowIso()};appendObject('StockOpnames',rec);
   sheetToObjects('Assets').filter(a=>a.location===loc&&a.status!=='Diarsipkan').forEach(a=>appendObject('StockOpnameDetails',{id:generateId('STD'),sessionId:rec.id,assetId:a.id,assetCode:a.assetCode,expectedLocation:loc,result:'Belum diperiksa'}));approval(s,action,rec.id,loc);
  }else if(action==='checkStock'){
   const d=sheetToObjects('StockOpnameDetails').find(x=>x.id===id),st=d&&sheetToObjects('StockOpnames').find(x=>x.id===d.sessionId);
   if(!d||!st||st.status!=='Aktif'||!['Sesuai','Tidak ditemukan','Lokasi berbeda','Rusak'].includes(data.result))throw new Error('Pemeriksaan tidak valid.');
   updateRowById('StockOpnameDetails',id,Object.assign({},d,{result:data.result,actualLocation:data.actualLocation||'',notes:data.notes||'',checkedBy:s.name,checkedAt:nowIso()}));approval(s,action,id,data.result);
  }else if(action==='closeStock'){
   const st=sheetToObjects('StockOpnames').find(x=>x.id===id&&x.status==='Aktif');if(!st||sheetToObjects('StockOpnameDetails').some(d=>d.sessionId===id&&d.result==='Belum diperiksa'))throw new Error('Sesi belum lengkap.');
   updateRowById('StockOpnames',id,Object.assign({},st,{status:'Selesai',closedBy:s.name,closedAt:nowIso()}));approval(s,action,id,'Finalisasi');
  }else if(action==='verifyDocument'){
   const d=sheetToObjects('Documents').find(x=>x.id===id);if(!d)throw new Error('Dokumen tidak ditemukan.');
   updateRowById('Documents',id,Object.assign({},d,{status:'Terverifikasi',verifiedBy:s.name,verifiedAt:nowIso()}));approval(s,action,id,'Verifikasi administratif');
  }else if(action==='markNotification'){
   const key=String(data.key||'').slice(0,150),rid=s.id+'_'+key,rec={id:rid,userId:s.id,key,readAt:nowIso()};if(!updateRowById('Notifications',rid,rec))appendObject('Notifications',rec);
  }else if(action==='requestTransaction'){
   if(!['saveLoan','saveMutation'].includes(data.kind)||!data.assetCode||!data.toLocation)throw new Error('Pengajuan tidak lengkap.');
   const requested=sheetToObjects('Assets').find(a=>a.assetCode===data.assetCode);if(!requested||requested.status==='Diarsipkan')throw new Error('Aset tidak tersedia untuk pengajuan.');
   const rec={id:generateId('REQ'),timestamp:nowIso(),actorId:s.id,actor:s.name,action:'REQUEST_'+data.kind,target:data.assetCode,detail:JSON.stringify({toLocation:String(data.toLocation),borrower:String(data.borrower||s.name),notes:String(data.notes||'')})};appendObject('ApprovalLogs',rec);appendAudit(s.name,'Pengajuan',rec.action,rec.id,'Sukses');
  }else if(action==='approveTransaction'){
   const r=sheetToObjects('ApprovalLogs').find(x=>x.id===id&&String(x.action).startsWith('REQUEST_'));
   if(!r||sheetToObjects('ApprovalLogs').some(x=>x.target===id&&['APPROVED','REJECTED'].includes(x.action)))throw new Error('Pengajuan sudah diproses atau tidak ditemukan.');
   const kind=r.action.slice(8),a=sheetToObjects('Assets').find(x=>x.assetCode===r.target),d=JSON.parse(r.detail);
   if(!a||!permitted(s,kind,{assetCode:a.assetCode}))throw new Error('Tidak berwenang untuk transaksi ini.');
   if(data.reject===true){approval(s,'REJECTED',id,String(data.reason||''));return {ok:true};}
   if(kind==='saveLoan'){
    if(!readiness(a)||sheetToObjects('Loans').some(l=>l.assetCode===a.assetCode&&l.status==='Dipinjam'))throw new Error('Aset tidak tersedia.');
    appendObject('Loans',{id:generateId('LON'),date:todayIso(),assetCode:a.assetCode,assetName:a.assetName,fromLocation:a.location,toLocation:d.toLocation,borrower:d.borrower,status:'Dipinjam',notes:d.notes,createdAt:nowIso()});
    updateRowById('Assets',a.id,Object.assign({},a,{status:'Dipinjam',location:d.toLocation,updatedAt:nowIso()}));
   }else{
    if(['Dipinjam','Diarsipkan'].includes(a.status))throw new Error('Aset dipinjam atau diarsipkan.');
    appendObject('Mutations',{id:generateId('MUT'),date:todayIso(),assetCode:a.assetCode,assetName:a.assetName,fromLocation:a.location,toLocation:d.toLocation,officer:s.name,status:'Selesai',notes:d.notes,createdAt:nowIso()});
    updateRowById('Assets',a.id,Object.assign({},a,{location:d.toLocation,updatedAt:nowIso()}));
   }approval(s,'APPROVED',id,kind);
  }
  return {ok:true};
 }
}
function validNextDate(value,after){const x=formatCellDate(value);if(!/^\d{4}-\d{2}-\d{2}$/.test(x)||isNaN(Date.parse(x))||x<=String(after||''))return '';return x;}

function handleApiAction(action, data, token) {
  if (action === 'incidentHealthV312') return {ok:true,version:'4.3.0',guestReporting:true,archiveLifecycleVersion:43};
  
  // 3. ENDPOINT PUBLIK (Tanpa Login — hanya informasi dasar terbatas)
  if (action === 'getPublicAsset') {
    const queryId = String(data.assetId || '').trim().toLowerCase();
    if (!queryId) {
      return { ok: false, error: 'Parameter ID atau kode aset tidak valid.' };
    }
    const assets = sheetToObjects(SHEETS.ASSETS);
    const found = assets.find((a) =>
      String(a.id || '').trim().toLowerCase() === queryId ||
      String(a.assetCode || '').trim().toLowerCase() === queryId
    );
    if (!found || found.status==='Diarsipkan') {
      return { ok: false, error: 'Aset dengan identitas tersebut tidak ditemukan di database.' };
    }

    const settings = getSettingsMap();
    const alertDays = parseInt(settings.calibrationAlertDays, 10) || 30;
    let calStatus = found.calibrationStatus || 'Terjadwal';
    if (found.nextCalibration) {
      const nextDate = new Date(found.nextCalibration);
      if (!isNaN(nextDate.getTime())) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const diffDays = Math.round((nextDate - today) / 86400000);
        if (diffDays < 0) calStatus = 'Terlambat';
        else if (diffDays <= alertDays) calStatus = 'Mendekati Jatuh Tempo';
      }
    }

    return {
      ok: true,
      asset: {
        id: found.id,
        assetCode: found.assetCode,
        assetName: found.assetName,
        brandModel: found.brandModel,
        location: found.location,
        category: found.category,
        condition: found.condition,
        status: readiness(found) ? found.status : (found.status==="Berfungsi"?"Perlu Verifikasi":found.status),
        calibrationStatus: calStatus,
        photoUrl: /^data:image\/(jpeg|png|webp);base64,/i.test(found.photoUrl||'') ? found.photoUrl : '',
        unitOwner: settings.departmentName || 'Instalasi Anestesi',
        hospitalName: settings.hospitalName || 'Rumah Sakit Universitas Airlangga'
      },
      locationOptions: String(settings.defaultLocations || '').split(',').map((s) => s.trim()).filter(Boolean)
    };
  }

  // 3B. ENDPOINT PUBLIK — LAPORKAN KERUSAKAN / PERPINDAHAN LOKASI (TANPA LOGIN, VIA SCAN QR)
  // Catatan keamanan: laporan publik TIDAK PERNAH langsung mengubah status/lokasi aset.
  // Laporan hanya tersimpan berstatus "Baru" dan menunggu verifikasi petugas (Admin/Teknisi)
  // melalui menu Pelaporan Kerusakan sebelum berdampak ke data master Assets.
  if (action === 'submitPublicAssetReport') {
    {
      const assetKey = String(data.assetId || data.assetCode || '').trim().toLowerCase();
      const reportType = String(data.reportType || '').trim();
      const reporterName = String(data.reporterName || '').trim();
      const reporterUnit = incidentText(data.reporterUnit || data.reporterContact,120);
      const description = String(data.description || '').trim();
      
      const foundLocation = String(data.location || '').trim();
      const categoryIssue = reportType === 'Perpindahan Lokasi'
        ? 'Perpindahan Lokasi'
        : String(data.categoryIssue || '').trim();

      if (!assetKey) throw new Error('Kode/ID aset tidak valid.');
      if (['Kerusakan', 'Perpindahan Lokasi'].indexOf(reportType) < 0) {
        throw new Error('Jenis laporan tidak valid.');
      }
      if (!reporterName || !reporterUnit) {
        throw new Error('Nama dan unit pelapor wajib diisi.');
      }
      if (!description) throw new Error('Deskripsi laporan wajib diisi.');
      if (reportType === 'Kerusakan' && !categoryIssue) {
        throw new Error('Kategori kendala wajib dipilih.');
      }
      if (reportType === 'Perpindahan Lokasi' && !foundLocation) {
        throw new Error('Lokasi saat ini ditemukan wajib diisi.');
      }

      const assets = sheetToObjects(SHEETS.ASSETS);
      const asset = assets.find((a) =>
        String(a.id || '').trim().toLowerCase() === assetKey ||
        String(a.assetCode || '').trim().toLowerCase() === assetKey
      );
      if (!asset) throw new Error('Aset tidak ditemukan di database.');

      if(asset.status==='Diarsipkan')throw new Error('Aset telah diarsipkan.');
      const ts = nowIso();
      const reportId = generateId('RPT');
      const reportRec = {
        id: reportId,
        reportDate: todayIso(),
        assetId: asset.id,
        assetCode: asset.assetCode,
        assetName: asset.assetName,
        location: foundLocation || asset.location,
        categoryIssue: categoryIssue || 'Lainnya',
        description: description,
        reporterName: reporterName,
        reporterRole: 'Publik (Non-Petugas)',
        appliedAssetStatus: '',
        maintenanceId: '',
        status: 'Baru',
        resolvedBy: '',
        resolvedAt: '',
        createdAt: ts,
        reportType: reportType,
        reporterUnit: reporterUnit,
        source: 'Publik-QR',
        appliedLocation: ''
      };
      appendObject(SHEETS.REPORTS, reportRec);

      appendAudit(
        reporterName + ' (Publik)',
        'Pelaporan Kerusakan',
        'CREATE_PUBLIC_REPORT',
        'Laporan publik ' + reportId + ' untuk ' + asset.assetCode + ' (' + reportType + ')',
        'Sukses'
      );

      return {
        ok: true,
        report: { id: reportId, assetCode: asset.assetCode, assetName: asset.assetName, reportType: reportType }
      };
    }
  }

  // 4. VALIDASI SESI & RBAC UNTUK SEMUA AKSI PRIVAT
  const session = verifySession(token);
  if (!session) {
    return { ok: false, unauthorized: true, error: 'Sesi berakhir atau belum login. Silakan masuk kembali.' };
  }
  
  const actorName = session.name || 'Pengguna';
  const role = String(session.role || '');
  const isAdmin = role === 'SUPER_ADMIN';
  if (!permitted(session,action,data)) return {ok:false,error:'Akses ditolak untuk tindakan ini.'};

  const extended = extendedAction(action,data,session);
  if (extended !== null) return extended;
  // 5. GET ALL DATA
  if (action === 'getAllData') {
    const usersSafe = sheetToObjects(SHEETS.USERS).map((u) => ({
      id: u.id,
      name: u.name,
      username: u.username,
      role: canonicalRole(u.role),
      unit: u.unit,
      active: u.active,
      createdAt: u.createdAt
    }));
    const auditLogs = sheetToObjects(SHEETS.AUDIT).reverse().slice(0, 200);
    return {
      ok: true,
      user: session,
      data: {
        archiveLifecycleVersion: 43,
        assets: sheetToObjects(SHEETS.ASSETS),
        maintenance: sheetToObjects(SHEETS.MAINTENANCE).map(m=>role==='PERAWAT'?{...m,notes:''}:m),
        mutations: sheetToObjects(SHEETS.MUTATIONS),
        loans: sheetToObjects(SHEETS.LOANS),
        migrations: sheetToObjects(SHEETS.MIGRATIONS),
        auditLogs: role === "PERAWAT" ? [] : auditLogs,
        users: isAdmin ? usersSafe : role==="PJR" ? usersSafe.filter(u=>canonicalRole(u.role)==="NIC").map(u=>({id:u.id,name:u.name,role:"NIC",active:u.active})) : [],
        permissions: effectivePermissions(session),
        delegations: sheetToObjects("RoleDelegations").filter(x=>isAdmin||role==="PJR"||x.delegateId===session.id),
        stockOpnames: sheetToObjects("StockOpnames"), stockDetails: sheetToObjects("StockOpnameDetails"),
        documents: sheetToObjects("Documents").filter(d=>d.type!=='Dokumen Penghapusan Aset'||permitted(session,'deleteAsset',{})||permitted(session,'restoreAsset',{})), notifications: sheetToObjects("Notifications").filter(x=>x.userId===session.id),
        approvalLogs: sheetToObjects("ApprovalLogs").filter(x=>isAdmin||role==="PJR"||role==="NIC"||x.actorId===session.id||["APPROVED","REJECTED"].includes(x.action)).slice(-500).reverse(),
        rolePermissions: isAdmin ? sheetToObjects("RolePermissions") : [],
        settings: Object.fromEntries(Object.entries(getSettingsMap()).filter(([k])=>['hospitalName','departmentName','calibrationAlertDays','defaultLocations'].includes(k))),
        reports: sheetToObjects(SHEETS.REPORTS).map(r=>role==="PERAWAT"&&r.reporterId!==session.id?{id:r.id,assetId:r.assetId,assetCode:r.assetCode,status:r.status}:r)
      }
    };
  }

  // 6. SAVE ASSET (CREATE / UPDATE)
  if (action === 'saveAsset') {
    {
      const code = String(data.assetCode || '').trim();
      const name = String(data.assetName || '').trim();
      if (!code || !name) throw new Error('Kode aset dan nama aset wajib diisi.');
      if(data.status==='Diarsipkan')throw new Error('Gunakan menu Arsip Aset untuk pengarsipan.');
      if(!['Berfungsi','Dalam Perbaikan','Butuh Kalibrasi','Dipinjam','Rusak Berat','Perlu Verifikasi'].includes(data.status))throw new Error('Status aset tidak valid.');
      if(data.purchasePrice!=='' && (!Number.isFinite(Number(data.purchasePrice))||Number(data.purchasePrice)<0))throw new Error('Nilai perolehan tidak valid.');

      const assets = sheetToObjects(SHEETS.ASSETS);
      const id = String(data.id || '').trim();
      const dup = assets.find((a) =>
        String(a.assetCode || '').trim().toLowerCase() === code.toLowerCase() &&
        String(a.id || '') !== id
      );
      if (dup) throw new Error('Kode aset "' + code + '" sudah digunakan oleh aset lain.');

      const ts = nowIso();
      if (id) {
        const existing = assets.find((a) => String(a.id) === id);
        if (!existing) throw new Error('Data aset yang akan diubah tidak ditemukan.');
        if(existing.status==='Diarsipkan')throw new Error('Pulihkan aset melalui menu Arsip Aset sebelum mengedit.');
        if(existing.assetCode!==code&&[SHEETS.MAINTENANCE,SHEETS.MUTATIONS,SHEETS.LOANS,SHEETS.REPORTS].some(n=>sheetToObjects(n).some(x=>x.assetCode===existing.assetCode)))throw new Error('Kode aset dengan histori tidak dapat diubah.');
        const updated = Object.assign({}, existing, {
          assetCode: code,
          assetName: name,
          brandModel: String(data.brandModel || ''),
          serialNumber: String(data.serialNumber || ''),
          category: String(data.category || existing.category),
          location: String(data.location || existing.location),
          purchaseDate: formatCellDate(data.purchaseDate),
          purchasePrice: data.purchasePrice === '' ? '' : Number(data.purchasePrice || 0),
          vendor: String(data.vendor || ''),
          condition: String(data.condition || 'Baik'),
          status: String(data.status || 'Berfungsi'),
          lastCalibration: formatCellDate(data.lastCalibration),
          nextCalibration: formatCellDate(data.nextCalibration),
          calibrationStatus: String(data.calibrationStatus || 'Terjadwal'),
          notes: String(data.notes || ''),
          photoUrl: data.photoUrl !== undefined ? String(data.photoUrl) : existing.photoUrl,
          docName: data.docName !== undefined ? String(data.docName) : existing.docName,
          updatedAt: ts
        });
        updateRowById(SHEETS.ASSETS, id, updated);
        appendAudit(actorName, 'Data Aset', 'UPDATE_ASSET', 'Memperbarui aset ' + code + ' (' + name + ')', 'Sukses');
        return { ok: true, asset: updated };
      } else {
        const newAsset = {
          id: generateId('AST'),
          assetCode: code,
          assetName: name,
          brandModel: String(data.brandModel || ''),
          serialNumber: String(data.serialNumber || ''),
          category: String(data.category || 'Medis Anestesi'),
          location: String(data.location || 'OK 1'),
          purchaseDate: formatCellDate(data.purchaseDate),
          purchasePrice: data.purchasePrice === '' ? '' : Number(data.purchasePrice || 0),
          vendor: String(data.vendor || ''),
          condition: String(data.condition || 'Baik'),
          status: String(data.status || 'Berfungsi'),
          lastCalibration: formatCellDate(data.lastCalibration),
          nextCalibration: formatCellDate(data.nextCalibration),
          calibrationStatus: String(data.calibrationStatus || 'Terjadwal'),
          notes: String(data.notes || ''),
          photoUrl: String(data.photoUrl || ''),
          docName: String(data.docName || ''),
          createdAt: ts,
          updatedAt: ts
        };
        appendObject(SHEETS.ASSETS, newAsset);
        appendAudit(actorName, 'Data Aset', 'CREATE_ASSET', 'Menambahkan aset baru ' + code + ' (' + name + ')', 'Sukses');
        return { ok: true, asset: newAsset };
      }
    }
  }

  // 7. ASSET ARCHIVE / RESTORE (atomic, no physical deletion)
  if (action === 'deleteAsset' || action === 'restoreAsset') {
    const restoring=action==='restoreAsset';
    const rawIds=Array.isArray(data.ids)?data.ids:[data.id];
    if(rawIds.length<1||rawIds.length>100||rawIds.some(id=>typeof id!=='string'||!id.trim()||id.length>300))throw new Error('Pilih 1–100 ID aset yang valid.');
    const ids=[...new Set(rawIds.map(id=>id.trim()))];
    if(ids.length!==rawIds.length)throw new Error('Pilihan aset duplikat.');
    const reason=typeof data.reason==='string'?data.reason.trim():'';
    if(!reason||reason.length>1000)throw new Error('Alasan wajib diisi, maksimal 1000 karakter.');
    const assets=sheetToObjects(SHEETS.ASSETS);
    const matches=ids.map(id=>{
      const a=assets.find(x=>String(x.id)===id);
      if(!a)throw new Error('Aset tidak ditemukan: '+id);
      if(restoring ? a.status!=='Diarsipkan' : a.status==='Diarsipkan')throw new Error(a.assetCode+': '+(restoring?'aset tidak berada dalam arsip.':'aset sudah diarsipkan.'));
      return a;
    });
    const same=(r,a)=>r.assetId===a.id||String(r.assetCode||'').trim().toLowerCase()===String(a.assetCode).trim().toLowerCase();
    // Validate all selected assets before writing any change.
    for(const a of matches){
      if(a.status==='Dipinjam'||sheetToObjects('Loans').some(l=>same(l,a)&&l.status==='Dipinjam'))throw new Error(a.assetCode+': masih dipinjam. Selesaikan pengembalian terlebih dahulu.');
      if(!restoring){
        if(sheetToObjects('AssetReports').some(r=>same(r,a)&&['Baru','Diproses'].includes(r.status)))throw new Error(a.assetCode+': masih memiliki laporan terbuka. Selesaikan atau tolak laporan terlebih dahulu.');
        if(sheetToObjects('Maintenance').some(m=>same(m,a)&&['In Progress','Pending'].includes(m.status)))throw new Error(a.assetCode+': masih ada tindak lanjut teknis aktif/tertunda.');
        const liveStock=new Set(sheetToObjects('StockOpnames').filter(st=>st.status==='Aktif').map(st=>st.id));
        if(sheetToObjects('StockOpnameDetails').some(d=>same(d,a)&&liveStock.has(d.sessionId)))throw new Error(a.assetCode+': sedang dalam sesi stock opname aktif.');
        const approvals=sheetToObjects('ApprovalLogs');
        if(approvals.some(r=>String(r.action).startsWith('REQUEST_')&&String(r.target).toLowerCase()===String(a.assetCode).toLowerCase()&&!approvals.some(x=>x.target===r.id&&['APPROVED','REJECTED'].includes(x.action))))throw new Error(a.assetCode+': masih memiliki pengajuan transaksi terbuka.');
      }
    }
    const ts=nowIso();
    for(const a of matches){
      const patch=restoring?{status:'Perlu Verifikasi',restoreReason:reason,restoredAt:ts,restoredBy:actorName,restoredById:session.id}:
        {status:'Diarsipkan',archiveReason:reason,archivedAt:ts,archivedBy:actorName,archivedById:session.id,archivePreviousStatus:a.status,restoreReason:'',restoredAt:'',restoredBy:'',restoredById:''};
      updateRowById(SHEETS.ASSETS,a.id,{...a,...patch,updatedAt:ts});
      appendAudit(actorName,'Arsip Aset',restoring?'RESTORE_ASSET':'ARCHIVE_ASSET',a.assetCode+' ('+a.id+') | '+(restoring?'Pulihkan ke Perlu Verifikasi':'Arsip dari '+a.status)+' | Alasan: '+reason,'Sukses');
    }
    return {ok:true,count:matches.length,status:restoring?'Perlu Verifikasi':'Diarsipkan'};
  }

  // 7b. Permanent removal of an unreferenced archived asset only (no cascade).
  if (action === 'purgeAsset') {
    if (!isAdmin) return {ok:false,error:'Khusus Super Administrator.'};
    const id=typeof data.id==='string'?data.id.trim():'';
    if(!id||id.length>300||data.ids!==undefined)throw new Error('Pilih tepat satu aset untuk dihapus permanen.');
    const a=sheetToObjects(SHEETS.ASSETS).find(x=>String(x.id)===id);
    if(!a)throw new Error('Aset tidak ditemukan. Muat ulang daftar.');
    if(a.status!=='Diarsipkan')throw new Error('Arsipkan aset terlebih dahulu sebelum penghapusan permanen.');
    const reason=typeof data.reason==='string'?data.reason.trim():'';
    if(!reason||reason.length>1000)throw new Error('Alasan penghapusan wajib diisi, maksimal 1000 karakter.');
    const code=String(a.assetCode??'').trim();
    if(!code||data.confirmPermanent!==true||typeof data.confirmationCode!=='string'||data.confirmationCode.trim()!==code)throw new Error('Ketik kode aset dengan tepat dan setujui konfirmasi hapus permanen.');
    const equal=(x,y)=>String(x??'').trim().toLowerCase()!==''&&String(x??'').trim().toLowerCase()===String(y??'').trim().toLowerCase();
    const same=r=>equal(r.assetId,a.id)||equal(r.assetCode,code);
    const refs=[
      ['Maintenance','kalibrasi/pemeliharaan'],['Mutations','mutasi'],['Loans','peminjaman'],
      ['AssetReports','laporan aset'],['StockOpnameDetails','stock opname'],['Documents','dokumen']
    ].filter(([kind])=>sheetToObjects(kind).some(same)).map(([,label])=>label);
    if(sheetToObjects('ApprovalLogs').some(r=>String(r.action||'').startsWith('REQUEST_')&&(equal(r.target,code)||equal(r.target,a.id))))refs.push('pengajuan transaksi');
    if(String(a.photoUrl??'').trim()||String(a.docName??'').trim())refs.push('foto/dokumen pada master aset');
    if(refs.length)throw new Error('Tidak dapat dihapus permanen karena terkait: '+refs.join(', ')+'. Pertahankan aset dalam arsip untuk menjaga riwayat.');
    // Preserve all existing logs and append a deletion audit in the same atomic commit.
    deleteRowById(SHEETS.ASSETS,id);
    appendAudit(actorName+' ('+session.id+')','Arsip Aset','PURGE_ASSET',code+' — '+String(a.assetName||'')+' ('+id+') | Alasan hapus: '+reason+' | Alasan arsip: '+String(a.archiveReason||'Belum tercatat'),'Sukses');
    return {ok:true,deletedId:id};
  }

  // 8. SAVE MAINTENANCE / KALIBRASI
  if (action === 'saveMaintenance') {
    {
      const code = String(data.assetCode || '').trim();
      const assets = sheetToObjects(SHEETS.ASSETS);
      const asset = assets.find((a) => String(a.assetCode || '').trim().toLowerCase() === code.toLowerCase());
      if (!asset) throw new Error('Kode aset tidak ditemukan.');
      if(asset.status==='Diarsipkan')throw new Error('Aset telah diarsipkan. Pulihkan sebelum membuat kegiatan.');

      const ts = nowIso();
      const status = String(data.status || 'Terjadwal');
      if(!['Terjadwal','Pending','In Progress','Selesai','Terlambat'].includes(status))throw new Error('Status kegiatan tidak valid.');
      if(status==='Selesai'&&!String(data.notes||'').trim())throw new Error('Dokumentasikan hasil teknis terlebih dahulu.');
      const activityType = String(data.activityType || 'Kalibrasi');
      const scheduleDate = formatCellDate(data.scheduleDate);
      const completedDate = status === 'Selesai' ? (formatCellDate(data.completedDate) || scheduleDate) : '';

      const rec = {
        id: generateId('MNT'),
        assetCode: asset.assetCode,
        assetName: asset.assetName,
        location: asset.location,
        activityType: activityType,
        scheduleDate: scheduleDate,
        completedDate: completedDate,
        status: status,
        pic: String(data.pic || actorName),
        notes: String(data.notes || ''),
        createdAt: ts
      };
      appendObject(SHEETS.MAINTENANCE, rec);

      const assetPatch = { updatedAt: ts };
      if (status === 'In Progress' && activityType === 'Maintenance') {
        assetPatch.status = 'Dalam Perbaikan';
      } else if (status === 'Selesai') {
        // Status operasional tidak otomatis dipulihkan.
        if (activityType === 'Kalibrasi') {
          assetPatch.lastCalibration = completedDate;
          assetPatch.calibrationStatus = 'Terjadwal';
          const nextCal = validNextDate(data.nextCalibration,completedDate);
          if (nextCal) {assetPatch.nextCalibration = nextCal; assetPatch.calibrationStatus='Terkalibrasi';}
        }
      }
      updateRowById(SHEETS.ASSETS, asset.id, Object.assign({}, asset, assetPatch));
      appendAudit(actorName, activityType, 'CREATE_MAINT', activityType + ' untuk ' + asset.assetCode + ' (' + status + ')', 'Sukses');
      return { ok: true, maintenance: rec };
    }
  }

  // 9. UPDATE MAINTENANCE STATUS
  if (action === 'updateMaintenanceStatus') {
    {
      const id = String(data.id || '').trim();
      const status = String(data.status || '').trim();
      if(!['Terjadwal','Pending','In Progress','Selesai','Terlambat'].includes(status))throw new Error('Status kegiatan tidak valid.');
      if(status==='Selesai'&&!String(data.evidence||'').trim())throw new Error('Bukti hasil teknis wajib dicatat.');
      const list = sheetToObjects(SHEETS.MAINTENANCE);
      const item = list.find((m) => String(m.id) === id);
      if (!item) throw new Error('Data kegiatan tidak ditemukan.');
      if(sheetToObjects('Assets').some(a=>String(a.assetCode).toLowerCase()===String(item.assetCode).toLowerCase()&&a.status==='Diarsipkan'))throw new Error('Riwayat kegiatan aset arsip hanya dapat dibaca.');

      const ts = nowIso();
      const completedDate = status === 'Selesai' ? (item.completedDate || todayIso()) : item.completedDate;
      const updated = Object.assign({}, item, { status: status, completedDate: completedDate, notes:String(item.notes||'')+(data.evidence?' | Bukti hasil: '+data.evidence:'') });
      updateRowById(SHEETS.MAINTENANCE, id, updated);

      const assets = sheetToObjects(SHEETS.ASSETS);
      const asset = assets.find((a) => String(a.assetCode).toLowerCase() === String(item.assetCode).toLowerCase());
      if (asset) {
        const assetPatch = { updatedAt: ts };
        if (status === 'In Progress' && item.activityType === 'Maintenance') {
          assetPatch.status = 'Dalam Perbaikan';
        } else if (status === 'Selesai') {
          // Status operasional tidak otomatis dipulihkan.
          if (item.activityType === 'Kalibrasi') {
            assetPatch.lastCalibration = completedDate;
            assetPatch.calibrationStatus = 'Terjadwal';
            const nextCal = validNextDate(data.nextCalibration,completedDate);
            if (nextCal) {assetPatch.nextCalibration = nextCal; assetPatch.calibrationStatus='Terkalibrasi';}
          }
        }
        updateRowById(SHEETS.ASSETS, asset.id, Object.assign({}, asset, assetPatch));
      }


      appendAudit(actorName, item.activityType || 'Maintenance', 'UPDATE_MAINT_STATUS', item.assetCode + ' -> ' + status, 'Sukses');
      return { ok: true };
    }
  }

  // 9B. SUBMIT LAPORAN KENDALA ASET (QR / DETAIL ASET — KHUSUS PETUGAS LOGIN)
  if (action === 'submitAssetReport') {
    const asset = sheetToObjects('Assets').find(a=>String(a.id)===String(data.assetId)||a.assetCode===data.assetCode);
    if (!asset || asset.status==='Diarsipkan' || !String(data.description||'').trim() || !String(data.categoryIssue||'').trim()) throw new Error('Data laporan tidak lengkap.');
    const rec={id:generateId('RPT'),reportDate:todayIso(),assetId:asset.id,assetCode:asset.assetCode,assetName:asset.assetName,location:data.location||asset.location,categoryIssue:data.categoryIssue,description:data.description,reporterName:actorName,reporterRole:role,reporterId:session.id,reporterUnit:session.unit,status:'Baru',source:'Internal-Petugas',reportType:data.categoryIssue==='Perpindahan Lokasi'?'Perpindahan Lokasi':'Kerusakan',createdAt:nowIso()};
    appendObject('AssetReports',rec); appendAudit(actorName,'Pelaporan','CREATE_REPORT',rec.id,'Sukses'); return {ok:true,report:rec};
  }

  // 9C. TANDAI LAPORAN KENDALA SELESAI
  if (action === 'resolveAssetReport') {
    {
      const id = String(data.id || '').trim();
      const reports = sheetToObjects(SHEETS.REPORTS);
      const rep = reports.find((r) => String(r.id) === id);
      if (!rep) throw new Error('Data laporan tidak ditemukan.');

      if(role!=='SUPER_ADMIN'&&role!=='PJR'&&!(role==='NIC'&&activeDelegations(session).some(d=>d.location===rep.location)))throw new Error('Penutupan khusus PJR atau delegasi aktif.');
      if (rep.status !== 'Diproses') throw new Error('Laporan harus diverifikasi dan diproses sebelum ditutup.');
      if (rep.maintenanceId && !sheetToObjects(SHEETS.MAINTENANCE).some(m=>m.id===rep.maintenanceId && m.status==='Selesai')) throw new Error('Tindak lanjut '+rep.maintenanceId+' belum selesai. Buka menu Pemeliharaan & Kalibrasi dan catat hasil teknis sebelum menutup laporan.');
      const ts = nowIso();
      updateRowById(SHEETS.REPORTS,id,Object.assign({},rep,{status:'Selesai',resolvedBy:actorName,resolvedAt:ts}));
      incidentActivity(id,actorName,'CLOSED','Laporan ditutup');
      appendAudit(actorName, 'Pelaporan QR', 'RESOLVE_REPORT', 'Menyelesaikan laporan ' + id + ' (' + rep.assetCode + ')', 'Sukses');
      return { ok: true };
    }
  }

  // 9D. VERIFIKASI & TERAPKAN LAPORAN (KHUSUS LAPORAN BERSTATUS "Baru", UMUMNYA DARI PUBLIK)
  // Begitu diverifikasi, status/lokasi aset diterapkan OTOMATIS dan tiket tindak lanjut
  // Pemeliharaan/Kalibrasi dibuat (untuk laporan Kerusakan). Khusus Perpindahan Lokasi,
  // perubahan lokasi juga dicatat sebagai riwayat Mutasi resmi.
  if (action === 'verifyAssetReport') {
    {
      const id = String(data.id || '').trim();
      const reports = sheetToObjects(SHEETS.REPORTS);
      const rep = reports.find((r) => String(r.id) === id);
      if (!rep) throw new Error('Data laporan tidak ditemukan.');
      if (rep.status !== 'Baru') throw new Error('Laporan ini sudah pernah diverifikasi/diproses sebelumnya.');

      const assets = sheetToObjects(SHEETS.ASSETS);
      const asset = assets.find((a) =>
        String(a.id) === String(rep.assetId) ||
        String(a.assetCode).toLowerCase() === String(rep.assetCode).toLowerCase()
      );
      if (!asset || asset.status==='Diarsipkan') throw new Error('Aset terkait tidak ditemukan atau telah diarsipkan.');

      const ts = nowIso();
      const today = todayIso();
      if (asset.status==='Dipinjam' && rep.reportType==='Perpindahan Lokasi') throw new Error('Selesaikan peminjaman sebelum menerapkan mutasi.');
      const isMove = rep.reportType === 'Perpindahan Lokasi';
      let nextAssetStatus = asset.status;
      let appliedLocation = '';
      const assetPatch = { updatedAt: ts };
      let shouldUpdateAsset = false;

      if (isMove) {
        if (rep.location && rep.location !== asset.location) {
          assetPatch.location = rep.location;
          appliedLocation = rep.location;
          shouldUpdateAsset = true;
          appendObject(SHEETS.MUTATIONS, {
            id: generateId('MUT'),
            date: today,
            assetCode: asset.assetCode,
            assetName: asset.assetName,
            fromLocation: asset.location,
            toLocation: rep.location,
            officer: actorName + ' (Verifikasi Laporan ' + rep.id + ')',
            status: 'Selesai',
            notes: 'Berdasarkan laporan perpindahan lokasi dari ' + rep.reporterName + ' (' + rep.source + ')',
            createdAt: ts
          });
        }
      } else {
        if (rep.categoryIssue === 'Butuh Kalibrasi') {
          nextAssetStatus = 'Butuh Kalibrasi';
        } else if (rep.categoryIssue === 'Rusak Berat') {
          nextAssetStatus = rep.categoryIssue === 'Rusak Berat' ? 'Rusak Berat' : 'Dalam Perbaikan';
        } else {
          nextAssetStatus = 'Dalam Perbaikan';
        }
        if (nextAssetStatus !== asset.status) {
          assetPatch.status = nextAssetStatus;
          shouldUpdateAsset = true;
        }
      }
      if (shouldUpdateAsset) {
        updateRowById(SHEETS.ASSETS, asset.id, Object.assign({}, asset, assetPatch));
      }

      // Buat tiket tindak lanjut Pemeliharaan/Kalibrasi untuk laporan Kerusakan
      let maintenanceId = '';
      if (!isMove) {
        const isCal = rep.categoryIssue === 'Butuh Kalibrasi';
        const mntRec = {
          id: generateId('MNT'),
          assetCode: asset.assetCode,
          assetName: asset.assetName,
          location: assetPatch.location || asset.location,
          activityType: isCal ? 'Kalibrasi' : 'Maintenance',
          scheduleDate: today,
          completedDate: '',
          status: 'Terjadwal',
          pic: 'Teknisi Medis / Kalibrasi',
          notes: '[' + rep.id + ' • ' + (rep.source || '-') + '] ' + rep.categoryIssue + ': ' + rep.description + ' (Pelapor: ' + rep.reporterName + ')',
          createdAt: ts
        };
        appendObject(SHEETS.MAINTENANCE, mntRec);
        maintenanceId = mntRec.id;
      }

      const isDone = isMove; // Perpindahan lokasi selesai begitu diverifikasi & diterapkan
      updateRowById(SHEETS.REPORTS, id, Object.assign({}, rep, {
        appliedAssetStatus: isMove ? rep.appliedAssetStatus : nextAssetStatus,
        appliedLocation: appliedLocation,
        maintenanceId: maintenanceId,
        status: isDone ? 'Selesai' : 'Diproses',
        resolvedBy: isDone ? actorName : rep.resolvedBy,
        resolvedAt: isDone ? ts : rep.resolvedAt
      }));

      incidentActivity(id,actorName,'VERIFIED','Laporan diverifikasi');
      appendAudit(actorName, 'Pelaporan Kerusakan', 'VERIFY_REPORT', 'Memverifikasi & menerapkan laporan ' + id + ' (' + asset.assetCode + ' • ' + rep.reportType + ')', 'Sukses');
      return { ok: true };
    }
  }

  // 9E. TOLAK / ARSIPKAN LAPORAN (laporan keliru, duplikat, atau tidak relevan)
  if (action === 'rejectAssetReport') {
    {
      const id = String(data.id || '').trim();
      const reason = String(data.reason || '').trim();
      const reports = sheetToObjects(SHEETS.REPORTS);
      const rep = reports.find((r) => String(r.id) === id);
      if (!rep) throw new Error('Data laporan tidak ditemukan.');
      if (rep.status !== 'Baru') throw new Error('Hanya laporan berstatus Baru yang dapat ditolak/diarsipkan.');

      const ts = nowIso();
      updateRowById(SHEETS.REPORTS, id, Object.assign({}, rep, {
        status: 'Ditolak',
        resolvedBy: actorName,
        resolvedAt: ts,
        description: rep.description + (reason ? ' [Ditolak: ' + reason + ']' : '')
      }));

      incidentActivity(id,actorName,'REJECTED',reason);
      appendAudit(actorName, 'Pelaporan Kerusakan', 'REJECT_REPORT', 'Menolak/mengarsipkan laporan ' + id + ' (' + rep.assetCode + ')' + (reason ? ' — ' + reason : ''), 'Sukses');
      return { ok: true };
    }
  }

  // 10. SAVE MUTATION
  if (action === 'saveMutation') {
    {
      const code = String(data.assetCode || '').trim();
      const assets = sheetToObjects(SHEETS.ASSETS);
      const asset = assets.find((a) => String(a.assetCode).toLowerCase() === code.toLowerCase());
      if (!asset) throw new Error('Kode aset tidak ditemukan.');

      if(['Dipinjam','Diarsipkan'].includes(asset.status))throw new Error('Aset dipinjam atau diarsipkan.');
      const toLocation = String(data.toLocation || '').trim();
      if (!toLocation) throw new Error('Lokasi tujuan wajib diisi.');
      const ts = nowIso();

      const rec = {
        id: generateId('MUT'),
        date: formatCellDate(data.date) || todayIso(),
        assetCode: asset.assetCode,
        assetName: asset.assetName,
        fromLocation: asset.location,
        toLocation: toLocation,
        officer: String(data.officer || actorName),
        status: 'Selesai',
        notes: String(data.notes || ''),
        createdAt: ts
      };
      appendObject(SHEETS.MUTATIONS, rec);
      updateRowById(SHEETS.ASSETS, asset.id, Object.assign({}, asset, { location: toLocation, updatedAt: ts }));
      appendAudit(actorName, 'Mutasi', 'CREATE_MUTATION', 'Mutasi ' + asset.assetCode + ' dari ' + asset.location + ' ke ' + toLocation, 'Sukses');
      return { ok: true, mutation: rec };
    }
  }

  // 11. SAVE LOAN
  if (action === 'saveLoan') {
    {
      const code = String(data.assetCode || '').trim();
      const assets = sheetToObjects(SHEETS.ASSETS);
      const asset = assets.find((a) => String(a.assetCode).toLowerCase() === code.toLowerCase());
      if (!asset) throw new Error('Kode aset tidak ditemukan.');

      const toLocation = String(data.toLocation || '').trim();
      if (!readiness(asset) || sheetToObjects('Loans').some(l=>l.assetCode===asset.assetCode&&l.status==='Dipinjam')) throw new Error('Aset tidak tersedia atau belum memenuhi kriteria kesiapan.');
      const borrower = String(data.borrower || '').trim();
      if (!toLocation || !borrower) throw new Error('Lokasi tujuan dan nama peminjam wajib diisi.');
      const ts = nowIso();

      const rec = {
        id: generateId('LON'),
        date: formatCellDate(data.date) || todayIso(),
        assetCode: asset.assetCode,
        assetName: asset.assetName,
        fromLocation: asset.location,
        toLocation: toLocation,
        borrower: borrower,
        returnDate: '',
        status: 'Dipinjam',
        notes: String(data.notes || ''),
        createdAt: ts
      };
      appendObject(SHEETS.LOANS, rec);
      updateRowById(SHEETS.ASSETS, asset.id, Object.assign({}, asset, { status: 'Dipinjam', location:toLocation, updatedAt: ts }));
      appendAudit(actorName, 'Peminjaman', 'CREATE_LOAN', 'Peminjaman ' + asset.assetCode + ' oleh ' + borrower + ' ke ' + toLocation, 'Sukses');
      return { ok: true, loan: rec };
    }
  }

  // 12. RETURN LOAN
  if (action === 'returnLoan') {
    {
      const id = String(data.id || '').trim();
      const loans = sheetToObjects(SHEETS.LOANS);
      const loan = loans.find((l) => String(l.id) === id);
      if (!loan || loan.status!=='Dipinjam') throw new Error('Peminjaman aktif tidak ditemukan.');

      const ts = nowIso();
      const retDate = todayIso();
      updateRowById(SHEETS.LOANS, id, Object.assign({}, loan, { status: 'Dikembalikan', returnDate: retDate }));

      const assets = sheetToObjects(SHEETS.ASSETS);
      const asset = assets.find((a) => String(a.assetCode).toLowerCase() === String(loan.assetCode).toLowerCase());
      if (asset) {
        updateRowById(SHEETS.ASSETS, asset.id, Object.assign({}, asset, {
          location: loan.fromLocation || asset.location,
          status: asset.status==='Dipinjam' ? 'Perlu Verifikasi' : asset.status,
          updatedAt: ts
        }));
      }
      appendAudit(actorName, 'Peminjaman', 'RETURN_LOAN', 'Pengembalian aset ' + loan.assetCode + ' dari ' + loan.borrower, 'Sukses');
      return { ok: true };
    }
  }

  // 13. IMPORT ASSETS BATCH
  if (action === 'importAssetsBatch') {
    {
      const records = Array.isArray(data.records) ? data.records : [];
      const fileName = String(data.fileName || 'Import_File');
      if (!records.length) throw new Error('Tidak ada record yang dikirim.');

      
      const existingList = sheetToObjects(SHEETS.ASSETS);
      const byCode = Object.create(null); const seen=new Set();
      existingList.forEach((a, idx) => {
        byCode[String(a.assetCode || '').trim().toLowerCase()] = { rowIdx: idx + 2, item: a };
      });

      const ts = nowIso();
      let inserted = 0;
      let updated = 0;
      const toAppend = [];

      records.forEach((rec) => {
        const code = String(rec.assetCode || '').trim();
        const name = String(rec.assetName || '').trim();
        if (!code || !name) return;
        const key = code.toLowerCase(); if(seen.has(key))throw new Error('Kode duplikat dalam impor: '+code);seen.add(key); if(rec.status&&!['Berfungsi','Dalam Perbaikan','Butuh Kalibrasi','Dipinjam','Rusak Berat','Perlu Verifikasi','Diarsipkan'].includes(rec.status))throw new Error('Status aset tidak valid: '+code); if(rec.purchasePrice!==undefined&&rec.purchasePrice!==''&&(!Number.isFinite(Number(rec.purchasePrice))||Number(rec.purchasePrice)<0))throw new Error('Nilai perolehan tidak valid: '+code);

        if(rec.status==='Diarsipkan')throw new Error('Gunakan menu Arsip Aset untuk mengarsipkan: '+code);
        if (byCode[key]) {
          const entry = byCode[key];
          if(entry.item.status==='Diarsipkan')throw new Error('Aset '+code+' berada dalam arsip. Pulihkan melalui menu Arsip Aset sebelum impor.');
          const merged = Object.assign({}, entry.item, {
            assetCode: code,
            assetName: name,
            brandModel: rec.brandModel !== undefined && rec.brandModel !== '' ? String(rec.brandModel) : entry.item.brandModel,
            serialNumber: rec.serialNumber !== undefined && rec.serialNumber !== '' ? String(rec.serialNumber) : entry.item.serialNumber,
            category: rec.category !== undefined && rec.category !== '' ? String(rec.category) : entry.item.category,
            location: rec.location !== undefined && rec.location !== '' ? String(rec.location) : entry.item.location,
            purchaseDate: rec.purchaseDate ? formatCellDate(rec.purchaseDate) : entry.item.purchaseDate,
            purchasePrice: rec.purchasePrice !== undefined && rec.purchasePrice !== '' ? Number(rec.purchasePrice) : entry.item.purchasePrice,
            vendor: rec.vendor !== undefined && rec.vendor !== '' ? String(rec.vendor) : entry.item.vendor,
            condition: rec.condition !== undefined && rec.condition !== '' ? String(rec.condition) : entry.item.condition,
            status: rec.status !== undefined && rec.status !== '' ? String(rec.status) : entry.item.status,
            lastCalibration: rec.lastCalibration ? formatCellDate(rec.lastCalibration) : entry.item.lastCalibration,
            nextCalibration: rec.nextCalibration ? formatCellDate(rec.nextCalibration) : entry.item.nextCalibration,
            calibrationStatus: rec.calibrationStatus !== undefined && rec.calibrationStatus !== '' ? String(rec.calibrationStatus) : entry.item.calibrationStatus,
            notes: rec.notes !== undefined && rec.notes !== '' ? String(rec.notes) : entry.item.notes,
            updatedAt: ts
          });
          updateRowById('Assets',entry.item.id,merged);
          updated++;
        } else {
          const newObj = {
            id: generateId('AST'),
            assetCode: code,
            assetName: name,
            brandModel: String(rec.brandModel || ''),
            serialNumber: String(rec.serialNumber || ''),
            category: String(rec.category || 'Medis Anestesi'),
            location: String(rec.location || 'OK 1'),
            purchaseDate: formatCellDate(rec.purchaseDate),
            purchasePrice: rec.purchasePrice === '' || rec.purchasePrice === undefined ? '' : Number(rec.purchasePrice),
            vendor: String(rec.vendor || ''),
            condition: String(rec.condition || 'Baik'),
            status: String(rec.status || 'Berfungsi'),
            lastCalibration: formatCellDate(rec.lastCalibration),
            nextCalibration: formatCellDate(rec.nextCalibration),
            calibrationStatus: String(rec.calibrationStatus || 'Terjadwal'),
            notes: String(rec.notes || ''),
            photoUrl: '',
            docName: String(rec.docName || ''),
            createdAt: ts,
            updatedAt: ts
          };
          if (toAppend.some(r=>String(r.assetCode).toLowerCase()===key)) throw new Error("Kode duplikat dalam impor: "+code);
          toAppend.push(newObj);
          inserted++;
        }
      });

      if (toAppend.length) {
        toAppend.forEach(a=>appendObject('Assets',a));
      }

      const summary = inserted + ' aset baru, ' + updated + ' diperbarui';
      appendObject(SHEETS.MIGRATIONS, {
        id: generateId('MIG'),
        date: todayIso(),
        fileName: fileName,
        recordCount: inserted + updated,
        operator: actorName,
        status: 'Berhasil',
        summary: summary
      });
      appendAudit(actorName, 'Migrasi Data', 'IMPORT_BATCH', 'Migrasi dari ' + fileName + ': ' + summary, 'Sukses');
      return { ok: true, inserted: inserted, updated: updated };
    }
  }

  // 15. SAVE SETTINGS
  if (action === 'saveSettings') {
    
    const map = getSettingsMap();
    if (data.hospitalName !== undefined) map.hospitalName = String(data.hospitalName).trim();
    if (data.departmentName !== undefined) map.departmentName = String(data.departmentName).trim();
    if (data.calibrationAlertDays !== undefined) map.calibrationAlertDays = String(data.calibrationAlertDays).trim();
    if (data.defaultLocations !== undefined) map.defaultLocations = String(data.defaultLocations).trim();

    Object.keys(map).forEach(key=>{const rec={key,value:map[key]};if(!updateRowById('Settings',key,rec))appendObject('Settings',rec);});
    appendAudit(actorName, 'Pengaturan', 'UPDATE_SETTINGS', 'Memperbarui konfigurasi sistem AAMS RSUA', 'Sukses');
    return { ok: true };
  }

  return { ok: false, error: 'Aksi API tidak dikenali: ' + action };
}


 return {rows,changes:()=>Array.from(changes.values()),run:(action,data={})=>handleApiAction(action,data,session?'authenticated':''),permitted:(action,data={})=>!!session&&permitted(session,action,data),appendObject,updateRowById,deleteRowById,generateId,nowIso,todayIso,appendAudit,approval:(action,target,detail)=>approval(session,action,target,detail),incidentActivity};
}
