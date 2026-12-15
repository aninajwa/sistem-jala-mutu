import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { DailySurveyRecord, SurveyType } from './model';
import { dailyChecks, dailyFields, evaluateDailySurvey } from './surveyStandards';

const samples: Array<{ survey:SurveyType; name:string; values:Record<string,string>; invalid:[string,string]; message:RegExp; tool?:string; }> = [
  {survey:'IRI',name:'profilometer',values:{iriClass:'Kelas 1',crew:'3',recorder:'petugas',targetSpeed:'40',actualSpeed:'41',longWarmup:'Tidak',warmup:'5'},invalid:['actualSpeed','43'],message:/±5%/,tool:'IRI Laser'},
  {survey:'PCI',name:'manual',values:{pciMethod:'Manual',pci:'50',sampleUnit:'uji',distressForm:'form'},invalid:['pci','101'],message:/PCI harus 0–100/},
  {survey:'PCI',name:'AI',values:{pciMethod:'AI',pci:'75',sampleUnit:'uji',distressForm:'form'},invalid:['sampleUnit',''],message:/unit sampel.*wajib/},
  {survey:'Lendutan',name:'FWD',values:{method:'FWD',station:'1',temperature:'30',drops:'2',load:'40',slope:'10',sensors:'7',geophones:'0 200 300 450 600 900 1200'},invalid:['slope','11'],message:/FWD:.*10%/,tool:'FWD'},
  {survey:'Lendutan',name:'LWD',values:{method:'LWD',station:'1',temperature:'30',drops:'5',load:'7',slope:'4',geophones:'0 200 400',repeatDifferenceMicrons:'19',repeatDifferencePercent:'10'},invalid:['repeatDifferenceMicrons','20'],message:/LWD: selisih/,tool:'LWD'},
  {survey:'Jembatan',name:'detail',values:{inspection:'Detail',condition:'3',elementForm:'form'},invalid:['condition','6'],message:/bulat 0–5/},
  {survey:'Lereng',name:'inventarisasi',values:{activity:'Inventarisasi baru',kmStart:'1',kmEnd:'2',middleCoordinate:'112,-7',endCoordinate:'112,-7',riskForm:'form'},invalid:['kmEnd','1'],message:/KM akhir/},
  {survey:'Drainase',name:'inspeksi cepat',values:{drainageObject:'Gorong-gorong',drainageCondition:'Baik',drainageForm:'form'},invalid:['drainageForm',''],message:/formulir inspeksi.*wajib/},
  {survey:'Lalu Lintas',name:'durasi pendek',values:{trafficMethod:'Durasi pendek',classification:'kelas',plannedMinutes:'60',maxGap:'3',logbook:'log'},invalid:['maxGap','7'],message:/tidak melebihi total/},
  {survey:'RNI',name:'STA decameter',values:{fromSta:'100',toSta:'200',laneCode:'L1',surfaceType:'AC',surfaceYear:'2025',laneWidth:'3',surfaceWidth:'6',inventoryForm:'form'},invalid:['toSta','201'],message:/STA dalam decameter/},
];
for (const sample of samples) {
  test(`QA ${sample.survey} ${sample.name}: nilai, daftar periksa dan referensi bukti`, () => {
    const record: DailySurveyRecord = {
      id:'fixture', date:'2025-12-03', time:'08:00', lane:'L1', road:'Ruas fixture', lengthKm:1, trafficDurationMinutes:55,
      surveyType:sample.survey, direction:'Normal', weather:'Cerah', surfaceDry:true, glareFree:true, speedAndLaneCompliant:true,
      tool:sample.tool??'Alat fixture', operator:'petugas', driver:'pengemudi', poi:'', disturbances:'', eventNotes:'',
      dailyToolCheck:{}, rawValue:'0', cleanedValue:'', cleaningReason:'', state:'Tercatat', slopeFailureType:'contoh',
      technicalData:{assetId:'referensi', longitude:'112', latitude:'-7', evidence:'form-sumber', ...sample.values},
    };
    record.dailyToolCheck = Object.fromEntries(dailyChecks(record).map(key=>[key,true]));
    assert.deepEqual(evaluateDailySurvey(record), []);
    assert.ok(dailyFields(record).find(field=>field.key===sample.invalid[0]));
    const [key,value] = sample.invalid;
    assert.match(evaluateDailySurvey({...record,technicalData:{...record.technicalData,[key]:value}}).join(' · '),sample.message);
    assert.match(evaluateDailySurvey({...record,dailyToolCheck:{}}).join(' · '),/Pemeriksaan harian/);
    assert.match(evaluateDailySurvey({...record,technicalData:{...record.technicalData,evidence:'',longitude:'0x70'}}).join(' · '),/angka valid.*Referensi.*wajib/);
  });
}
