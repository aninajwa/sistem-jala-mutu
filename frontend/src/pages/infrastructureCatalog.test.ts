import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ApiError} from '../auth/client';
import {catalogKinds,infrastructureCatalogFailure,readInfrastructureCatalog} from './infrastructureCatalog';

test('four catalogue selectors use exactly the documented GET contract and preserve search text', async () => {
  const signal = new AbortController().signal;
  for (const kind of catalogKinds) {
    const rows = [{id:1,cells:['01','Uji',null,0]}];
    const result = await readInfrastructureCatalog(kind,2,'Ruas & A',signal,async <T>(path:string,init?:RequestInit) => {
      const url = new URL(path,'https://test.invalid');
      assert.equal(url.pathname,'/admin/data-master/infrastructure');
      assert.deepEqual(Object.fromEntries(url.searchParams),{kind,page:'2',q:'Ruas & A'});
      assert.equal(init?.method,undefined);
      assert.equal(init?.signal,signal);
      return {data:{rows,has_more:true}} as T;
    });
    assert.deepEqual(result.rows,rows);
  }
});

test('invalid cells cannot be mistaken for catalogue data; missing RPC and forbidden stay distinct',async () => {
  await assert.rejects(readInfrastructureCatalog('ruas',1,'',new AbortController().signal,
    async <T>() => ({data:{rows:[{id:1,cells:['01',{},null,0]}],has_more:false}} as T)),/Respons katalog/);
  const error = new ApiError(503,'Fungsi database p1_admin_infrastructure_catalog belum tersedia atau belum masuk schema cache Supabase');
  assert.equal(infrastructureCatalogFailure(error).detail,error.message);
  assert.notEqual(infrastructureCatalogFailure(error).message,infrastructureCatalogFailure(new ApiError(403,'Akses tidak dibenarkan')).message);
});
