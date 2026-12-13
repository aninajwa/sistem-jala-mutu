import test from 'node:test';
import assert from 'node:assert/strict';
import {documentCategoriesForKey as categories} from './documentCategory';
const ids=['raw','clean','quality'], names=['Raw','Clean','Quality'];
test('exact legacy slots retain correct category including additional files',()=>{assert.deepEqual(categories('12:raw',[],'12',ids,names,false),['Raw']);assert.deepEqual(categories('12:clean:additional:x',[],'12',ids,names,false),['Clean']);});
test('foreign package and ambiguous names are not inferred',()=>{for(const key of ['123:raw','12:raw-other','12:documents:raw'])assert.deepEqual(categories(key,[],'12',ids,names,false),[]);});
test('explicit links override legacy assignments including deliberate empty categories',()=>{assert.deepEqual(categories('12:raw',['Quality'],'12',ids,names,true),['Quality']);assert.deepEqual(categories('12:raw',[],'12',ids,names,true),[]);});
