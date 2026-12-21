import { ApiError, MutationOutcomeUnknown, apiRequest } from '../auth/client';
import type { ApiRequest } from './serverPreparation';
import { sourceDocument } from '../workflow/sourceDocumentModel';

const source=sourceDocument('Lendutan','acceptance')!;
export const lendutanSource={dokumen_id:source.id,sha256:source.sha256};
type MissingField={kunci:string;label:string};
export type LendutanForm={
 formulir_id:string;dokumen_id:string;sha256:string;versi:number;jawaban:Record<string,string>;
 lengkap:boolean;terkunci:boolean;belum_diisi:MissingField[];catatan_kurang:MissingField[];diubah_pada:string;
};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const path=(id:string)=>{
 if(!/^[1-9]\d{0,9}$/.test(id))throw new Error('Paket belum dapat dibaca.');
 return `/paket/${id}/tahap6-r28/formulir/LENDUTAN`;
};
function parse(form:LendutanForm){
 if(!form||!uuid.test(form.formulir_id)||!Number.isSafeInteger(form.versi)||form.versi<1||
  typeof form.dokumen_id!=='string'||typeof form.sha256!=='string'||typeof form.terkunci!=='boolean'||typeof form.lengkap!=='boolean'||
  !form.jawaban||Array.isArray(form.jawaban)||Object.values(form.jawaban).some(x=>typeof x!=='string')||
  ![form.belum_diisi,form.catatan_kurang].every(list=>Array.isArray(list)&&list.every(x=>typeof x?.kunci==='string'&&typeof x.label==='string')))
  throw new Error('Respons formulir penerimaan tidak sesuai dengan kontrak.');
 return form;
}
export async function readLendutanForms(id:string,signal?:AbortSignal,request:ApiRequest=apiRequest){
 const {data}=await request<{data:LendutanForm[]}>(path(id),{signal});
 if(!Array.isArray(data)||new Set(data.map(row=>row?.formulir_id)).size!==data.length)
  throw new Error('Daftar formulir penerimaan tidak valid.');
 return data.map(parse);
}
const sorted=(values:Record<string,string>)=>Object.entries(values).sort(([a],[b])=>a.localeCompare(b));
export async function mutateLendutanForm(id:string,formId:string,version:number,answers:Record<string,string>|null,request:ApiRequest=apiRequest){
 if(!uuid.test(formId)||!Number.isSafeInteger(version)||version<0||(answers===null&&version===0))
  throw new Error('Formulir atau versi tidak valid.');
 const url=`${path(id)}/${formId}`;
 let failure:unknown, acknowledged=false;
 try{
  if(answers===null){
   const {data}=await request<{data:{formulir_id:string}}>(`${url}?versi=${version}`,{method:'DELETE'});
   acknowledged=data?.formulir_id===formId;
  }else{
   const {data}=await request<{data:LendutanForm}>(url,{method:'PUT',body:JSON.stringify({
    expected_version:version,...lendutanSource,jawaban:answers,
   })});
   const saved=parse(data);
   acknowledged=saved.formulir_id===formId&&saved.versi===version+1;
  }
 }catch(error){
  if(!(error instanceof MutationOutcomeUnknown)&&!(error instanceof ApiError&&error.status===409))throw error;
  failure=error;
 }
 let forms:LendutanForm[];
 try{forms=await readLendutanForms(id,undefined,request);}
 catch{throw new Error('Hasil belum dapat dikonfirmasi. Muat ulang daftar sebelum menyimpan lagi.');}
 const found=forms.find(form=>form.formulir_id===formId);
 const confirmed=answers===null ? acknowledged&&!found : !!found&&found.versi===version+1&&
   found.dokumen_id===lendutanSource.dokumen_id&&found.sha256===lendutanSource.sha256&&
   JSON.stringify(sorted(found.jawaban))===JSON.stringify(sorted(answers));
 return {forms,confirmed,message:confirmed?'':failure instanceof ApiError?failure.message:
  'Hasil perubahan belum terkonfirmasi. Periksa versi terbaru sebelum mencoba kembali.'};
}
