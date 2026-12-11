import assert from 'node:assert/strict';
import test from 'node:test';
import { ensureServerPackage, setServerAttachmentTransport } from './serverAttachments';
import { readLendutanPeriod, saveLendutanPeriod } from './lendutanPeriod';

const PIC = 'PIC Balai / Pengguna Jasa' as const;

test('logged in: Lendutan period values go to the server in order, quick edits merged', async () => {
  const puts: Array<{ lingkup: string; data: { values: Record<string, string> } }> = [];
  setServerAttachmentTransport({
    async json<T>(path: string, init?: RequestInit) {
      if (!init?.method) return { data: { lampiran: [], tautan: [{ lingkup: '14:lendutan-period:periodic14', data: { values: { total: '10' }, history: [] } }] } } as T;
      puts.push(JSON.parse(String(init.body)));
      return { data: {} } as T;
    },
    async blob() { return new Blob(); },
  });
  await ensureServerPackage('14');
  assert.equal(readLendutanPeriod('14', 'periodic14').values.total, '10');
  const first = saveLendutanPeriod('14', 'periodic14', PIC, 'sample', '2');
  saveLendutanPeriod('14', 'periodic14', PIC, 'sample', '23');
  const last = saveLendutanPeriod('14', 'periodic14', PIC, 'sample', '3');
  assert.equal(readLendutanPeriod('14', 'periodic14').values.sample, '3', 'shown at once');
  await Promise.all([first, last]);
  assert.deepEqual(puts.map(p => [p.lingkup, p.data.values.sample]), [['14:lendutan-period:periodic14', '2'], ['14:lendutan-period:periodic14', '3']]);
  assert.equal(readLendutanPeriod('14', 'periodic14').values.sample, '3');
  assert.throws(() => saveLendutanPeriod('14', 'periodic14', 'Penyedia Jasa / Ketua Tim', 'sample', '1'), /kewenangan/);
  setServerAttachmentTransport(null);
});

test('P3 Lendutan period 2 writes to its own server scope, not browser storage',async()=>{
 const writes:Array<{lingkup:string;data:{values:Record<string,string>}}>=[];
 setServerAttachmentTransport({async json<T>(path:string,init?:RequestInit){if(!init?.method)return {data:{lampiran:[],tautan:[{lingkup:'14:lendutan-period:periodic14',data:{values:{total:'10'},history:[]}}]}} as T;assert.equal(path,'/paket/14/lampiran-tautan');writes.push(JSON.parse(String(init.body)));return {data:{}} as T;},async blob(){return new Blob();}});
 try{await ensureServerPackage('14');assert.equal(readLendutanPeriod('14::period-2','periodic14').values.total,undefined);await saveLendutanPeriod('14::period-2','periodic14',PIC,'total','20');assert.equal(writes[0].lingkup,'14::period-2:lendutan-period:periodic14');assert.equal(readLendutanPeriod('14::period-2','periodic14').values.total,'20');assert.equal(readLendutanPeriod('14','periodic14').values.total,'10');assert.throws(()=>saveLendutanPeriod('foreign','periodic14',PIC,'total','1'));}finally{setServerAttachmentTransport(null);}
});
