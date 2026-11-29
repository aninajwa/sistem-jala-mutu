/** Opens an isolated, ephemeral Playwright browser. No writes to the user's normal browser. */
import {createServer} from 'vite';
import {chromium} from 'playwright';
import {notificationManualFixture} from './notificationManualFixture';
import {PACKAGE_STORE_KEY} from '../src/workflow/packageStore';
import {fileURLToPath} from 'node:url';
process.env.VITE_NOTIFICATION_DEMO='true';
const data=notificationManualFixture();
const server=await createServer({configFile:fileURLToPath(new URL('../vite.config.ts',import.meta.url)),server:{host:'127.0.0.1',port:5174,strictPort:true}});
let browser:Awaited<ReturnType<typeof chromium.launch>>|undefined;
try {
 await server.listen();
 browser=await chromium.launch({headless:false});
 const context=await browser.newContext({viewport:null});
 await context.addInitScript(({data,key})=>{
  if(location.origin!=='http://127.0.0.1:5174'||localStorage.getItem('jala-notification-manual-init'))return;
  localStorage.setItem(key,JSON.stringify(data.before));
  localStorage.setItem('jala-local-assignments-v1',JSON.stringify(data.assignments));
  localStorage.setItem('jala-notification-config-v1',JSON.stringify({revision:1,config:data.config}));
  localStorage.setItem('jala-mutu-demo-session-v1','active');
  localStorage.setItem('jala-notification-manual-init','1');
 },{data,key:PACKAGE_STORE_KEY});
 const page=await context.newPage();
 await page.goto('http://127.0.0.1:5174/notifications?testRoles=1',{waitUntil:'domcontentloaded',timeout:60000});
 await page.locator('.notif-page').waitFor({timeout:60000});
 await page.evaluate(async data=>{
  const {packageRepository}=await import('/src/workflow/repository/packageRepository.ts' as string);
  const {documentRepository}=await import('/src/workflow/ba/documentRepository.ts' as string);
  const loaded=packageRepository.load();
  packageRepository.save({...loaded,packages:{...loaded.packages,...data.store.packages}});
  const submit={actor:'Penyedia Jasa / Ketua Tim',templateHash:'fixture-manual',status:'submitted-local',fields:{}};
  documentRepository.addVersion(data.submitted,submit);
  documentRepository.addVersion(data.returned,submit);
  documentRepository.addVersion(data.returned,{...submit,actor:'PIC Balai / Pengguna Jasa',status:'revision-requested-local',reviewNote:'Lengkapi referensi pemeriksaan.',basedOnVersion:1});
 },data);
 await page.reload({waitUntil:'domcontentloaded',timeout:60000});
 await page.locator('.notif-page').waitFor({timeout:60000});
 console.log('Browser uji terisolasi siap. Gunakan menu Akun untuk berganti role. Tutup jendela Chromium untuk mengakhiri sesi.');
 console.log('Jangan membuka URL di browser biasa untuk mengharapkan data fixture ini.');
 await new Promise<void>(resolve=>{if(!browser!.isConnected())resolve();else{browser!.once('disconnected',()=>resolve());context.once('close',()=>resolve());page.once('close',()=>resolve());}});
}finally{await browser?.close();await server.close();}
