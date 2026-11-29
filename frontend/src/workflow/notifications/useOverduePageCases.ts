import {useEffect,useState} from 'react';
import type {Principal} from '../repository/contracts';
import {advanceOverduePage,overduePageActor,overduePageCases,seedOverduePage} from './overduePageAdapter';
import type {DemoCase,DemoAction} from './demoOverdueWorkflow';
import {DEMO_OVERDUE_KEY} from './demoOverdueRepository';
const CHANGE='jala:overdue-page-change';
export function useOverduePageCases(p:Principal){
 const enabled=import.meta.env.DEV&&import.meta.env.VITE_NOTIFICATION_DEMO==='true';
 const actor=overduePageActor(p,enabled);
 const [cases,setCases]=useState<DemoCase[]>([]),[error,setError]=useState('');
 const identity=JSON.stringify(p);
 useEffect(()=>{
  if(!actor){setCases([]);setError('');return undefined;}
  let alive=true;
  const load=()=>{try{const next=overduePageCases(window.localStorage,p,enabled,new Date());if(alive){setCases(next);setError('');}}catch{if(alive){setCases([]);setError('Data kasus tidak dapat dimuat.');}}};
  const changed=(e:StorageEvent)=>{if(e.key===DEMO_OVERDUE_KEY||e.key===null)load();};
  window.addEventListener('storage',changed);window.addEventListener(CHANGE,load);
  load();void seedOverduePage(window.localStorage,p,enabled,new Date()).then(load,()=>{if(alive)setError('Data kasus tidak dapat disiapkan.');});
  return ()=>{alive=false;window.removeEventListener('storage',changed);window.removeEventListener(CHANGE,load);};
 },[identity,enabled,actor]);
 return {actor,cases:actor?cases:[],error:actor?error:'',advance:(id:string,action:DemoAction,note:string,reference?:string)=>{advanceOverduePage(window.localStorage,p,enabled,id,action,note,new Date(),reference);window.dispatchEvent(new Event(CHANGE));}};
}
