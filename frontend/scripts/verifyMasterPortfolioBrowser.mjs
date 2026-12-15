import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const fixture = `import React, { useState } from 'react';
import {createRoot} from 'react-dom/client';
import {InfrastructureMaster} from '/src/pages/InfrastructureMaster.tsx';
import {PortfolioSurveyMap} from '/src/design/b/geo/PortfolioSurveyMap.tsx';
import {INITIAL_WORKFLOW} from '/src/workflow/model.ts';
import '/src/workflow/workflow.css';
const h = React.createElement;
const packages = Object.fromEntries([['2','Balai A'],['3','Balai B'],['4','Balai C']].map(([id,balai]) =>
  [id,{...INITIAL_WORKFLOW, project:{...INITIAL_WORKFLOW.project,id,balai,packageName:'Paket '+id}}]));
function App(){
 const [mode,setMode]=useState('Direktorat / Pusat');
 const [region,setRegion]=useState('Semua Balai');
 const [catalog,setCatalog]=useState('ruas');
 const [opened,setOpened]=useState('');
 return h(React.Fragment,null,
   h('button',{onClick:()=>{setMode('PIC Balai / Pengguna Jasa');setRegion('Semua Balai');}},'Uji sebagai PIC'),
   h(PortfolioSurveyMap,{principal:{id:mode,role:mode,source:'server',packageIds:mode.startsWith('PIC')?['3']:['2','3','4'],balaiIds:[]},
     packages,selected:region,onSelect:setRegion,openPackage:setOpened}),
   h('output',null,opened?'Paket dibuka: '+opened:''),
   h('select',{'aria-label':'Tab katalog fixture',value:catalog,onChange:e=>setCatalog(e.target.value)},
     ['ruas','jembatan','lereng','titik','provinsi','drainase'].map(k=>h('option',{key:k},k))),
   h(InfrastructureMaster,{key:catalog,kind:catalog}));
}
createRoot(document.querySelector('#root')).render(h(App));`;
const mock = `export class ApiError extends Error {constructor(status,message){super(message);this.status=status;}}
export async function apiRequest(path) {
 const url=new URL(path,'http://localhost');
 if(url.pathname==='/admin/data-master/infrastructure'){
   const kind=url.searchParams.get('kind');
   if(kind==='jembatan')throw new ApiError(503,'Fungsi database p1_admin_infrastructure_catalog belum tersedia atau belum masuk schema cache Supabase');
   if(kind==='titik')throw new ApiError(403,'Akses tidak dibenarkan');
   if(kind==='lereng')return {data:{rows:[],has_more:false}};
   if(kind==='ruas')return {data:{rows:[{id:1,cells:['R-01','Ruas fixture','Balai A',12]}],has_more:false}};
   throw new Error('Katalog tanpa kontrak tidak boleh diminta');
 }
 const id=Number(url.pathname.split('/')[2]);
 if(id===4)throw new ApiError(403,'Akses tidak dibenarkan');
 const loc={lokasi_id:5,paket_id:id,ruas_id:6,jenis_survei_id:7,semester:1,jembatan_id:null,lereng_id:null,nomor_ruas:'006',nama_ruas:'Ruas '+id,kode_survei:'IRI',nama_survei:'IRI',selectable:true};
 const obj={objek_id:8,lokasi_id:5,versi:1,aktif:true,linked:true,referensi_objek:'Objek '+id,referensi_sumber:'Kontrak fixture',varian:'Kelas 1'};
 if(path.endsWith('lokasi-pekerjaan'))return {data:[loc]};
 if(path.endsWith('objek-pekerjaan'))return {enabled:true,data:{paket_id:id,scope_version:1,locations:[loc],objects:[obj]}};
 return {data:[{sesi_id:9,ruas_id:6,jenis_kode:'IRI',data:{locationId:5,objectId:8,technicalData:{latitude:String(-7-id/10),longitude:String(110+id)}}}]};
}`;
const server = await createServer({
  server:{host:'127.0.0.1',port:Number(process.env.TEST_PORT || 5480),strictPort:true},
  optimizeDeps:{include:['react','react-dom/client']},
  plugins:[{name:'master-portfolio-fixture',
    resolveId(id){if(id==='/__master-entry.js')return id},
    load(id){if(id==='/__master-entry.js')return fixture},
    configureServer(vite){vite.middlewares.use(async(req,res,next)=>{
      if(req.url!=='/__master')return next();
      try {res.setHeader('Content-Type','text/html');res.end(await vite.transformIndexHtml('/__master',
        '<!doctype html><html lang="id"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/__master-entry.js"></script></html>'))} catch(error){next(error)}
    })}
  }],
});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE || undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
  for(const width of [1440,390]){
    const context=await browser.newContext({viewport:{width,height:844}});
    try{
      await context.route(/\/src\/auth\/client\.ts(?:\?|$)/,route=>route.fulfill({contentType:'application/javascript',body:mock}));
      const page=await context.newPage();page.setDefaultTimeout(15000);
      await page.goto(new URL('__master',server.resolvedUrls.local[0]).href);
      await page.getByText('Ruas fixture',{exact:true}).waitFor();
      await page.getByText('2 titik survei terhubung dalam cakupan pilihan.').waitFor();
      assert.equal(await page.locator('.leaflet-marker-icon').count(),2);
      await page.getByText('1 paket belum dapat dipetakan').waitFor();
      await page.getByLabel('Cakupan titik survei').selectOption('Balai B');
      await page.getByText('1 titik survei terhubung dalam cakupan pilihan.').waitFor();
      assert.equal(await page.locator('.leaflet-marker-icon').count(),1);
      await page.locator('.leaflet-marker-icon').click();
      const detail=page.getByRole('region',{name:'Detail titik survei'});
      await detail.getByText('Ruas: 006 Ruas 3 · Objek #8 · Sumber objek: Kontrak fixture',{exact:true}).waitFor();
      await detail.getByRole('button',{name:'Buka paket sumber'}).click();
      await page.getByText('Paket dibuka: 3',{exact:true}).waitFor();
      await page.getByRole('button',{name:'Uji sebagai PIC'}).click();
      await page.getByText('Cakupan penugasan Balai: Balai B').waitFor();
      await page.getByText('1 titik survei terhubung dalam cakupan pilihan.').waitFor();
      assert.equal(await page.getByLabel('Cakupan titik survei').count(),0);
      for(const [kind,label] of [
        ['jembatan','Katalog belum tersedia pada layanan Data Master.'],
        ['lereng','Belum ada referensi tersimpan.'],['titik','Akun ini tidak memiliki izin membaca katalog.'],
        ['provinsi','Katalog resmi untuk tab ini belum disediakan oleh layanan Data Master.'],
        ['drainase','Katalog resmi untuk tab ini belum disediakan oleh layanan Data Master.'],
      ]){
        await page.getByLabel('Tab katalog fixture').selectOption(kind);
        await page.getByText(label,{exact:true}).waitFor();
        if(kind==='jembatan'){
          await page.getByText('Rincian teknis',{exact:true}).click();
          await page.getByText(/Fungsi database p1_admin_infrastructure_catalog/).waitFor();
        }
      }
      console.log(`PASS ${width}px: katalog tersedia/kosong/503/403/tanpa kontrak; Direktorat lintas Balai/filter; PIC scoped; detail dan navigasi marker`);
    }finally{await context.close()}
  }
}finally{await browser?.close();await server.close()}
