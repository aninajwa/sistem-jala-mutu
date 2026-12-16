import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPagedPackageRows } from './serverPackageList';
const rows=(...ids:number[])=>ids.map(paket_id=>({paket_id}));
test('multiple pages retain all rows',async()=>assert.deepEqual(await loadPagedPackageRows(async page=>({data:page===1?rows(1,2):rows(3),page_size:2})),rows(1,2,3)));
test('exact limit is accepted only if next page is empty',async()=>{let pages:number[]=[];assert.deepEqual(await loadPagedPackageRows(async page=>{pages.push(page);return {data:page===1?rows(1,2):[],page_size:2}},1),rows(1,2));assert.deepEqual(pages,[1,2]);});
test('additional rows beyond limit are rejected instead of truncated',async()=>{await assert.rejects(loadPagedPackageRows(async page=>({data:rows(page),page_size:1}),2),/batas pemuatan/);});
test('duplicate rows and malformed page sizes are rejected',async()=>{await assert.rejects(loadPagedPackageRows(async()=>({data:rows(1),page_size:1}),2),/berubah/);await assert.rejects(loadPagedPackageRows(async()=>({data:rows(1),page_size:0})),/kontrak/);});
