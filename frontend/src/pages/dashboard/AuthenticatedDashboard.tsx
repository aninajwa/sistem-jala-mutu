import { aggregateServerCorrections, filterServerPackages, serverCorrectionEmptyCopy, summarizeServerStages, type ResourceState } from "../serverDashboard";
import { useServerDashboard } from "../useServerDashboard";
import { useServerPackageStages } from "../useServerPackageStages";
import { useState } from "react";
import { Link } from "wouter";
import { AlertTriangle, BarChart3, Building2, CheckCircle2, ClipboardCheck, Database, FileText, ShieldCheck, TrendingUp } from "lucide-react";
import { KPI, PageHeading, Section } from "../../components/app/AppComponents";
import { ROLE_HOME_LABELS } from "../../workflow/workflowConfig";
import { empty, Columns, Bars, Donut } from "./DashboardCharts";
import type { DashboardProps } from "./types";

export function ResourceMessage({state}:{state:ResourceState<unknown>}) {
 if(state.status==='loading')return <div className="panel-body subtle" role="status">Memuat data dari server…</div>;
 if(state.status==='error')return <div className="panel-body subtle" role="alert">Gagal memuat data: {state.message}</div>;
 if(state.status==='unavailable')return <div className="panel-body subtle" role="status">Belum tersedia dari server. {state.message}</div>;
 return <div className="panel-body subtle">Belum tersedia dari server.</div>;
}

export function DashboardEmpty({title,detail}:{title:string;detail:string}) {
 return <div className="panel-body ds-empty-state" role="status"><span className="ds-empty-icon"><CheckCircle2 size={19}/></span><div><strong>{title}</strong><p>{detail}</p></div></div>;
}

export function AuthenticatedDashboard({p}:{p:DashboardProps}) {
 const role=p.workflow.role;
 const {data,reload}=useServerDashboard(true,role);
 const [balaiFilter,setBalaiFilter]=useState('Semua Balai');
 const [packageFilter,setPackageFilter]=useState('Semua paket');
 const [balaiLimit,setBalaiLimit]=useState('10');
 const packages=data.packages.status==='ready'?data.packages.data:[];
 const balaiOptions=[...new Set(packages.map(x=>x.balaiId).filter((x):x is number=>x!==null))].sort((a,b)=>a-b);
 const packageOptions=filterServerPackages(packages,balaiFilter,'Semua paket').sort((a,b)=>a.name.localeCompare(b.name));
 const filtered=filterServerPackages(packages,balaiFilter,packageFilter);
 const corrections=data.corrections.status==='ready'?data.corrections.data:{};
 const correctionMetrics=aggregateServerCorrections(filtered,corrections);
 const correctionEmptyCopy=serverCorrectionEmptyCopy(filtered.length,correctionMetrics.total,correctionMetrics.open);
 const rows=filtered.flatMap(pkg=>(corrections[pkg.id]??[]).map(item=>({packageId:pkg.id,packageName:pkg.name,...item})));
 const open=rows.filter(x=>x.status!=='Ditutup');
 const closed=rows.filter(x=>x.status==='Ditutup');
 const correctionReady=data.corrections.status==='ready';
 const filteredIds=new Set(filtered.map(pkg=>pkg.id));
 const errorForFiltered=Object.entries(data.correctionErrors).filter(([id])=>filteredIds.has(id));
 const correctionPartial=errorForFiltered.length>0;
 const stages=useServerPackageStages(true);
 const stageSummary=summarizeServerStages(filtered.map(x=>x.id),stages);
 const stageState:ResourceState<unknown>=stages?{status:'ready',data:stages}:{status:'loading'};
 const packageLabel=role==='Penyedia Jasa / Ketua Tim'?'Paket saya':role==='PIC Balai / Pengguna Jasa'?'Paket kewenangan':'Paket monitoring';
 const kpis:[[typeof FileText,string,ResourceState<unknown>],[typeof BarChart3,string,ResourceState<unknown>],[typeof AlertTriangle,string,ResourceState<unknown>],[typeof CheckCircle2,string,ResourceState<unknown>]]=[
   [FileText,packageLabel,data.packages],
   [BarChart3,'Rekaman survei',stageState],
   [AlertTriangle,'Koreksi terbuka',data.corrections],
   [CheckCircle2,'Penerimaan akhir',stageState],
 ];
 const valueFor=(label:string,resource:ResourceState<unknown>)=> {
   if(resource.status==='loading')return 'Memuat…';
   if(resource.status==='error')return 'Gagal';
   if(resource.status==='unavailable')return 'Tidak tersedia';
   if(label===packageLabel)return String(filtered.length);
   if(label==='Koreksi terbuka')return correctionReady?`${open.length}${correctionPartial?'*':''}`:'—';
   if(label==='Rekaman survei')return String(stageSummary.sessions);
   if(label==='Penerimaan akhir')return `${stageSummary.finished}/${filtered.length}`;
   return 'Belum tersedia';
 };
 const correctionUnavailable:ResourceState<unknown>=data.corrections;
 const balaiCounts=[...new Set(filtered.map(x=>x.balaiId).filter((x):x is number=>x!==null))].map(id=>({name:`Balai #${id}`,value:filtered.filter(x=>x.balaiId===id).length})).sort((a,b)=>b.value-a.value);
 const visibleBalai=balaiLimit==='Semua'?balaiCounts:balaiCounts.slice(0,Number(balaiLimit));
 return <>
  <PageHeading id="dashboard-main" label={ROLE_HOME_LABELS[role]} detail={`${role} · Data dashboard melalui API server berautentikasi`} action={<Link href={role==='Penyedia Jasa / Ketua Tim'?'/packages':role==='PIC Balai / Pengguna Jasa'?'/verification':'/packages'} className="btn primary">{role==='Penyedia Jasa / Ketua Tim'?'Buka paket saya':role==='PIC Balai / Pengguna Jasa'?'Buka review':'Buka monitoring'}</Link>}/>
  <div className="ds-filter-panel" aria-label="Filter ringkasan QA/QC"><div className="ds-filter-title"><strong>Cakupan ringkasan</strong><span>Statistik hanya merangkumi paket yang dibenarkan untuk peranan anda.</span></div><div className="ds-filter-fields">
   <label>Paket<select value={packageFilter} onChange={e=>setPackageFilter(e.target.value)}><option>Semua paket</option>{packageOptions.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
   <label>Wilayah Balai<select value={balaiFilter} onChange={e=>{setBalaiFilter(e.target.value);setPackageFilter('Semua paket')}}><option>Semua Balai</option>{balaiOptions.map(id=><option key={id} value={String(id)}>Balai #{id}</option>)}</select></label>
   <button className="btn sm" type="button" onClick={()=>{setPackageFilter('Semua paket');setBalaiFilter('Semua Balai')}}>Atur ulang</button>
   <button className="btn sm" type="button" onClick={reload}>Muat ulang</button>
  </div></div>
  <div className="kpi-grid ds-kpi-grid">{kpis.map(([Icon,label,resourceState])=>{const note=resourceState.status==='ready'&&label===packageLabel?'Hasil daftar paket server':resourceState.status==='ready'&&label==='Koreksi terbuka'?(correctionPartial?'Sebagian paket gagal dibaca':'Kasus server; selain Ditutup'):resourceState.status==='ready'&&label==='Rekaman survei'?'Sesi survei tercatat di server':resourceState.status==='ready'&&label==='Penerimaan akhir'?'Paket berstatus SELESAI':resourceState.status==='unavailable'?'Belum tersedia dari server':resourceState.status==='error'?'Gagal dimuat':'Sedang dimuat';return <KPI key={label} icon={Icon} label={label} value={valueFor(label,resourceState)} note={note} tone={label.includes('Koreksi')?'amber':'blue'} testId={`kpi-dashboard-${label.toLowerCase().replace(/[^a-z0-9]+/g,'-')}`}/>;})}</div>
  <div className="grid-two"><Section id="dashboard-compliance" title="Aktivitas survei menurut jenis" icon={BarChart3}>{!stages?<ResourceMessage state={stageState}/>:stageSummary.byType.length?<Bars rows={stageSummary.byType} unit="sesi"/>:<DashboardEmpty title="Belum ada sesi survei" detail="Belum ada sesi survei tercatat pada paket dalam cakupan."/>}</Section><Section title="Komposisi kasus koreksi" icon={AlertTriangle}>{correctionReady?(correctionPartial?<DashboardEmpty title="Komposisi belum lengkap" detail="Sebahagian paket gagal dibaca. Carta tidak dipaparkan supaya jumlah separa tidak disalah anggap sebagai jumlah keseluruhan."/>:rows.length?<Donut open={open.length} closed={closed.length}/>:<DashboardEmpty {...correctionEmptyCopy.composition!}/>):<ResourceMessage state={correctionUnavailable}/>}</Section></div>
  <div className="grid-two"><Section id="dashboard-trend" title="Tren pencatatan per bulan" icon={TrendingUp}>{!stages?<ResourceMessage state={stageState}/>:stageSummary.byMonth.length?<Columns rows={stageSummary.byMonth} unit="sesi"/>:<DashboardEmpty title="Belum ada pencatatan" detail="Belum ada sesi survei bertanggal pada paket dalam cakupan."/>}</Section><Section title="Koreksi terbuka menurut paket" icon={AlertTriangle}>{correctionReady?(correctionPartial?<DashboardEmpty title="Agihan belum lengkap" detail="Sebahagian paket gagal dibaca; agihan paket tidak dipaparkan sehingga semua respons tersedia."/>:open.length?<Bars rows={correctionMetrics.byPackage.filter(x=>x.open>0).map(x=>({name:x.name,value:x.open}))} unit="koreksi terbuka"/>:<DashboardEmpty {...correctionEmptyCopy.openByPackage!}/>):<ResourceMessage state={correctionUnavailable}/>}</Section></div>
  <div className="grid-two ds-overview-secondary"><Section title="Progres penyelesaian" icon={ShieldCheck}>{correctionReady&&!correctionPartial?<div className="panel-body ds-progress-summary"><div className="ds-progress-top"><div><span>Paket dalam cakupan</span><strong>{filtered.length}</strong></div><div><span>Audit tingkat 3 lulus</span><strong>{stages?stageSummary.audit3Passed:'Memuat…'}</strong></div><div><span>Penerimaan akhir</span><strong>{stages?stageSummary.finished:'Memuat…'}</strong></div></div><div className="ds-progress-meter"><div><span>Kasus koreksi ditutup</span><strong>{rows.length?`${Math.round(closed.length/rows.length*100)}%`:'—'}</strong></div><div className="ds-progress-track"><span style={{width:`${rows.length?closed.length/rows.length*100:0}%`}}/></div><small>{closed.length} dari {rows.length} kasus</small></div><p className="ds-chart-note">Audit dan penerimaan akhir dibaca dari tahap paket di server.</p></div>:<ResourceMessage state={correctionReady?{status:'unavailable',message:'Peratus penutupan tidak dipaparkan kerana sebahagian paket gagal dimuat.'}:correctionUnavailable}/>}</Section>
   <Section title="Langkah selanjutnya" icon={ClipboardCheck}><div className="panel-body ds-action-panel">{!stages?<p>Memuat tahap paket…</p>:stageSummary.next.length?<ul className="ds-next-steps">{stageSummary.next.slice(0,6).map(item=><li key={item.packageId}><strong>{filtered.find(x=>x.id===item.packageId)?.name??`Paket #${item.packageId}`}</strong><small>{item.text}</small></li>)}</ul>:<p>Semua paket dalam cakupan sudah selesai.</p>}<Link className="btn sm" href="/packages">Buka paket</Link></div></Section></div>
  {errorForFiltered.length>0&&<p className="panel-body ds-partial-warning" role="alert"><AlertTriangle size={17}/>Data koreksi belum lengkap: {errorForFiltered.length} daripada {filtered.length} paket gagal dibaca. KPI bertanda * ialah jumlah separa; carta jumlah disembunyikan.</p>}
  {data.packages.status==='ready'&&balaiCounts.length>0&&<Section title="Sebaran paket lintas Balai" icon={Building2}><div className="ds-ranking"><div className="ds-ranking-toolbar"><label>Jumlah Balai <select value={balaiLimit} onChange={e=>setBalaiLimit(e.target.value)}><option value="5">Top 5</option><option value="10">Top 10</option><option value="Semua">Semua</option></select></label><small>Data paket daripada server</small></div><Columns rows={visibleBalai} unit="paket"/></div></Section>}
  {data.packages.status!=='ready'&&<Section title="Data paket" icon={Database}><ResourceMessage state={data.packages}/></Section>}
  </>;
}
