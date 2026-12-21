import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const entry=`
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {LendutanAcceptanceForms} from '/src/workflow/stages/LendutanAcceptanceForms.tsx';
import {AttachmentHistory} from '/src/workflow/AttachmentHistory.tsx';
import {Stage6MonitoringOverview} from '/src/workflow/stages/Stage6MonitoringOverview.tsx';
import {blankPackageState} from '/src/workflow/packageStore.ts';
import {setServerAttachmentTransport} from '/src/workflow/repository/serverAttachments.ts';
import {apiRequest,apiBlob} from '/src/auth/client.ts';
import '/src/workflow/workflow.css';
const h=React.createElement,pid='45';
const roles=['PIC Balai / Pengguna Jasa','Penyedia Jasa / Ketua Tim','Direktorat / Pusat','Admin'];
const initial=blankPackageState();
initial.project.id=pid;initial.project.surveyTypes=['Lendutan'];initial.serverAcceptance={version:1,fields:[]};
setServerAttachmentTransport({json:apiRequest,blob:apiBlob});
function App(){
 const [role,change]=useState(roles[0]),[view,setView]=useState('Formulir');
 const state={...initial,role};
 return h(React.Fragment,null,
  h('label',null,'Peran fixture',h('select',{value:role,onChange:e=>change(e.target.value)},roles.map(role=>h('option',{key:role},role)))),
  h('button',{onClick:()=>setView('Dokumen')},'Uji dokumen'),
  view==='Formulir'?h(LendutanAcceptanceForms,{state}):h(Stage6MonitoringOverview,{state,onNavigate:()=>{}}),
  h(AttachmentHistory,{packageId:pid}));
}
createRoot(document.querySelector('#root')).render(h(App));`;
const mock=`
export class ApiError extends Error{constructor(status,message){super(message);this.status=status;}}
export class MutationOutcomeUnknown extends Error{}
let rows=[];
export async function apiRequest(path,init){
 const base='/paket/45/tahap6-r28/formulir/LENDUTAN';
 if(path===base)return {data:rows};
 if(path.startsWith(base+'/')&&init?.method==='PUT'){
  const body=JSON.parse(init.body),id=path.split('/').at(-1),stored=rows.find(row=>row.formulir_id===id);
  if((stored?.versi??0)!==body.expected_version)throw new ApiError(409,'Versi basi');
  rows=[...rows.filter(row=>row.formulir_id!==id),{formulir_id:id,dokumen_id:body.dokumen_id,sha256:body.sha256,versi:body.expected_version+1,jawaban:body.jawaban,
   lengkap:false,terkunci:false,belum_diisi:[{kunci:'t48',label:'Rincian ruas'}],catatan_kurang:[]}];
  throw new MutationOutcomeUnknown();
 }
 if(path==='/paket/45/bukti-ba')throw new ApiError(503,'Riwayat bukti berita acara belum diaktifkan');
 if(path==='/paket/45/lampiran')return {data:{lampiran:[{kunci:'45:stage6-report:documents:r1',nama_file:'laporan.pdf',mime:'application/pdf',ukuran:3,sha256:'a',diunggah_pada:'2026-12-17',milik_saya:false}],tautan:[{lingkup:'45:stage6-report',versi:1,data:{'45:stage6-report:documents:r1':{category:'Laporan akhir',status:'Tersedia'}}}]}};
 if(path==='/paket/45/lampiran/riwayat')return {data:[{lampiran_id:8,kunci:'45:stage6-report:documents:r1',nama_file:'versi-lama.pdf',mime:'application/pdf',ukuran:3,sha256:'abc',alasan:'DIGANTI',pengganti:{lampiran_id:9,nama_file:'laporan.pdf',sha256:'xyz',diunggah_pada:'2026-12-18'},diunggah_pada:'2026-12-17',dihapus_pada:'2026-12-18',diunggah_oleh_peran:['penyedia_jasa'],dihapus_oleh_peran:['penyedia_jasa']}]};
 throw new Error(path);
}
export async function apiBlob(){return new Blob(['123'],{type:'application/pdf'});}
`;
const cacheDir=mkdtempSync(join(tmpdir(),'jala-addendum-vite-'));
const server=await createServer({cacheDir,server:{host:'127.0.0.1',port:5493,strictPort:true},
 optimizeDeps:{include:['react','react-dom/client']},plugins:[{
  name:'addendum-browser-fixture',
  resolveId(id){if(id==='/__addendum.js')return id;},
  load(id){if(id==='/__addendum.js')return entry;},
  configureServer(vite){vite.middlewares.use(async(req,res,next)=>{
   if(req.url!=='/__addendum')return next();
   try{res.setHeader('Content-Type','text/html');res.end(await vite.transformIndexHtml(req.url,
    '<!doctype html><html lang="id"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/__addendum.js"></script></html>'));}catch(error){next(error);}
  });},
 }]});
let browser;
try{
 await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 for(const width of [1440,390]){
  const context=await browser.newContext({viewport:{width,height:844}});
  await context.route(/\/src\/auth\/client\.ts(?:\?|$)/,route=>route.fulfill({contentType:'application/javascript',body:mock}));
  const page=await context.newPage();
  page.setDefaultTimeout(30000);
  page.on('pageerror',error=>console.error(error.message));
  await page.goto(new URL('__addendum',server.resolvedUrls.local[0]).href);
  await page.getByRole('button',{name:'Formulir baru'}).click();
  await page.getByLabel('Jenis Alat Uji Lendutan').selectOption('FWD');
  await page.getByRole('button',{name:'Simpan draf'}).click();
  await page.getByText('Formulir tersimpan dan terbaca kembali.',{exact:true}).waitFor();
  for(const role of ['Penyedia Jasa / Ketua Tim','Direktorat / Pusat','Admin']){
   await page.getByLabel('Peran fixture').selectOption(role);
   assert.equal(await page.getByRole('button',{name:'Simpan draf'}).count(),0);
   await page.getByRole('button',{name:/FWD.*versi 1/}).waitFor();
  }
  await page.getByText('Riwayat lampiran paket',{exact:true}).click();
  await page.getByText(/versi-lama.pdf/).waitFor();
  const download=page.waitForEvent('download');
  await page.getByRole('button',{name:'Unduh versi lama'}).click();
  assert.equal((await download).suggestedFilename(),'versi-lama.pdf');
  await page.getByLabel('Peran fixture').selectOption('Direktorat / Pusat');
  await page.getByRole('button',{name:'Uji dokumen'}).click();
  await page.getByTestId('stage6-monitor-tab-documents').click();
  const report=page.getByText('laporan.pdf',{exact:true});
  await report.waitFor();
  assert.equal(await page.getByRole('button',{name:'Unggah berkas'}).count(),0);
  console.log(`PASS ${width}px: empat peran, formulir Lendutan timeout/GET, unduh versi lama dan laporan akhir Direktorat baca saja (fixture).`);
  await context.close();
 }
}finally{await browser?.close();await server.close();rmSync(cacheDir,{recursive:true,force:true});}
