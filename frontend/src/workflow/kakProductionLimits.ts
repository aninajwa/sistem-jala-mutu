/** KAK 2026 Update_KAK_2026_Rev_7552.docx. Paragraph indices count all body paragraphs including tables, zero-based.
 * These are technical production-test limits, not road-condition grades or approval decisions. */
export const KAK_PRODUCTION_LIMITS = Object.freeze({
  iriA: Object.freeze({min:0.95,max:1.05,paragraph:509}),
  iriB: Object.freeze({min:-0.25,max:0.25,paragraph:509}),
  iriR2: Object.freeze({min:0.95,paragraph:509}),
  iriCV: Object.freeze({max:5,paragraph:510}),
  pciWithinFive: Object.freeze({exclusiveMin:50,paragraph:819}),
  pciAtLeastFifteen: Object.freeze({max:12,paragraph:820}),
  pciF1Before: Object.freeze({min:0.8,paragraph:703}),
  pciF1After: Object.freeze({min:0.9,paragraph:703}),
});
export function productionLimitReferences(survey:string):{label:string;value:string}[]{
 const l=KAK_PRODUCTION_LIMITS;
 const fmt=(n:number)=>String(n).replace('.',',');
 const ref=(value:string,p:number)=>`${value} — KAK 2026, paragraf ${p+1}`;
 if(survey==='IRI')return [
  {label:'Koefisien A',value:ref(`${fmt(l.iriA.min)} ≤ A ≤ ${fmt(l.iriA.max)}`,l.iriA.paragraph)},
  {label:'Koefisien B',value:ref(`${fmt(l.iriB.min)} ≤ B ≤ ${fmt(l.iriB.max)} m/km`,l.iriB.paragraph)},
  {label:'R²',value:ref(`≥ ${fmt(l.iriR2.min)}`,l.iriR2.paragraph)},
  {label:'CV pengulangan',value:ref(`≤ ${l.iriCV.max}%`,l.iriCV.paragraph)},
 ];
 if(survey==='PCI')return [
  {label:'Segmen selisih ≤5 poin (AI)',value:ref(`> ${l.pciWithinFive.exclusiveMin}%`,l.pciWithinFive.paragraph)},
  {label:'Segmen selisih ≥15 poin (AI)',value:ref(`≤ ${l.pciAtLeastFifteen.max}%`,l.pciAtLeastFifteen.paragraph)},
  {label:'F1 sebelum QA (AI)',value:ref(`≥ ${fmt(l.pciF1Before.min)}`,l.pciF1Before.paragraph)},
  {label:'F1 sesudah QA (AI)',value:ref(`≥ ${fmt(l.pciF1After.min)}`,l.pciF1After.paragraph)},
 ];
 return [];
}
