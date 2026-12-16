import test from 'node:test';
import assert from 'node:assert/strict';
import {attachmentCategories,historicalFields} from './p5EditorPolicy.ts';
test('both upload entry points use survey-specific requirements first',()=>{assert.deepEqual(attachmentCategories({scopeAttachmentRequirements:{IRI:['raw']},attachmentRequirements:['general']},'IRI',[]),['raw']);assert.deepEqual(attachmentCategories({attachmentRequirements:['general']},'PCI',[]),['general']);});
test('fallback categories are unique and only evidence fields',()=>assert.deepEqual(attachmentCategories({},'IRI',[{label:'Lampiran A'},{label:'Lampiran A'},{label:'Nama'}]),['Lampiran A']));
test('historical export isolates stored fields from current draft',()=>{const old={templateHash:'a',fields:{name:'old'}};const result=historicalFields('a',{name:'new'},old);assert.deepEqual(result,{name:'old'});result.name='changed';assert.equal(old.fields.name,'old');});
test('historical export rejects mismatched hash',()=>assert.throws(()=>historicalFields('b',{}, {templateHash:'a',fields:{}}),/historis/));
test('current export uses current fields',()=>assert.deepEqual(historicalFields('a',{name:'current'}),{name:'current'}));
