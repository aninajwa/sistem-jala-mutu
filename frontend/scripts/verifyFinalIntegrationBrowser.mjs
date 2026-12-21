import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';

const app=`import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {PreparationItemRows} from '/src/workflow/PreparationItemRows.tsx';
import {editPreparationAnswer,preparationActions} from '/src/pages/serverPreparation.ts';
import {PREPARATION_SOURCE_REVIEWS} from '/src/workflow/model.ts';
import {blankPackageState} from '/src/workflow/packageStore.ts';
import {SurveyCsvPanel} from '/src/workflow/intake/SurveyCsvPanel.tsx';
import '/src/workflow/workflow.css';
const h=React.createElement;
const r=PREPARATION_SOURCE_REVIEWS[1], k='sourceReviews:'+r;
const base=blankPackageState();
const fixture={...base,project:{...base.project,id:'45',surveyTypes:['PCI']},
 serverPreparation:{version:27,itemIds:{[k]:2},gaps:[],answers:{[k]:{answer:null,note:''}},evidence:{}}};
const location={lokasi_id:1,paket_id:45,ruas_id:3,jenis_survei_id:4,nomor_ruas:'003',nama_ruas:'Ruas uji',kode_survei:'PCI',semester:1};
function App(){
 const [role,choose]=useState('Penyedia Jasa / Ketua Tim');
 const [state,setState]=useState(fixture),[payload,setPayload]=useState('');
 const editable=role==='Penyedia Jasa / Ketua Tim';
 return h(React.Fragment,null,
  h('label',null,'Peran uji',h('select',{value:role,onChange:e=>choose(e.target.value)},['Penyedia Jasa / Ketua Tim','PIC Balai / Pengguna Jasa','Direktorat / Pusat','Admin'].map(role=>h('option',{key:role},role)))),
  h(PreparationItemRows,{state,group:'sourceReviews',items:[r],editable,onSave:(label,value,note)=>{
    const next=editPreparationAnswer(state,'sourceReviews',label,value,note);
    setPayload(JSON.stringify(preparationActions(state,next)));
    setState({...next,serverPreparation:{...next.serverPreparation,version:state.serverPreparation.version+1}});
  }}),h('output',{'aria-label':'Request contoh'},payload),
  editable&&h(SurveyCsvPanel,{serverWrite:true,scope:{packageId:45,balaiId:2,locations:[location]}}));
}
createRoot(document.querySelector('#root')).render(h(App));`;
const mock=`export class ApiError extends Error {constructor(status,message,data){super(message);this.status=status;this.responseData=data;}}
export class MutationOutcomeUnknown extends Error {}
export const apiBlob=async()=>new Blob();
let saved=false;
export async function apiRequest(path,init){
 if(path!=='/paket/45/impor-csv-r28')throw new Error(path);
 if(!init?.method)return {data:saved?[{impor_id:7,nama_file:'uji.csv',jumlah_baris:1,diimpor_pada:'2026-12-17'}]:[]};
 const data=JSON.parse(init.body);
 if(data.kolom.ruas_id!==2||data.kolom.jenis_survei_id!==3)throw new Error('Pemetaan berubah');
 if(data.simpan)saved=true;
 return {data:{disimpan:saved,impor_id:saved?7:null,jumlah_baris:1,jumlah_bermasalah:0,masalah:[]}};
}`;
const cacheDir=mkdtempSync(join(tmpdir(),'jala-final-integration-vite-'));
const server=await createServer({cacheDir,optimizeDeps:{include:['react','react-dom/client']},server:{host:'127.0.0.1',port:5489,strictPort:true},plugins:[{
 name:'final-integration-fixture', resolveId(id){if(id==='/__integration.js')return id;}, load(id){if(id==='/__integration.js')return app;},
 configureServer(vite){vite.middlewares.use(async(req,res,next)=>{
  if(req.url!=='/__integration')return next();
  try{res.setHeader('Content-Type','text/html');res.end(await vite.transformIndexHtml(req.url,'<!doctype html><html lang="id"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/__integration.js"></script></html>'));}catch(error){next(error);}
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
  page.on("pageerror",error=>console.error(error.message));
  page.on("console",message=>{if(message.type()==="error")console.error(message.text());});
  page.setDefaultTimeout(15000);
  await page.goto(new URL('__integration',server.resolvedUrls.local[0]).href);
  await page.getByLabel(/^Jawaban/).selectOption('Tidak Ada');
  const note=page.getByLabel(/^Catatan/);
  assert.equal(await page.getByRole('button',{name:'Simpan jawaban dan catatan'}).isDisabled(),true);
  await note.fill('Arsip tahun sebelumnya belum tersedia');
  await page.getByRole('button',{name:'Simpan jawaban dan catatan'}).click();
  const payload=JSON.parse(await page.getByLabel('Request contoh').textContent());
  assert.equal(payload[0].expected_version,27);
  assert.equal(payload[0].jawaban[0].jawaban,'Tidak Ada');
  for(const role of ['PIC Balai / Pengguna Jasa','Direktorat / Pusat','Admin']){
   await page.getByLabel('Peran uji').selectOption(role);
   await page.getByText('Arsip tahun sebelumnya belum tersedia',{exact:true}).waitFor();
   assert.equal(await page.getByLabel(/^Jawaban/).count(),0);
  }
  await page.getByLabel('Peran uji').selectOption('Penyedia Jasa / Ketua Tim');
  await page.getByText('Periksa cakupan dari CSV',{exact:true}).click();
  await page.getByLabel('Berkas CSV UTF-8').setInputFiles({name:'uji.csv',mimeType:'text/csv',buffer:Buffer.from('paket_id,balai_id,ruas_id,jenis_survei_id\n45,2,3,4\n')});
  await page.getByText('Impor resmi dan riwayat server',{exact:true}).click();
  await page.getByRole('button',{name:'Periksa di server',exact:true}).click();
  await page.getByRole('button',{name:'Simpan berkas sebagai batch impor'}).click();
  await page.getByText(/Batch 7 · uji.csv/).waitFor();
  await page.getByText('Server mencatat batch 7.',{exact:true}).waitFor();
  console.log(`PASS ${width}px: empat peran, alasan satu request, cek CSV dan baca ulang batch melalui mock`);
  await context.close();
 }
}finally{await browser?.close();await server.close();rmSync(cacheDir,{recursive:true,force:true});}
