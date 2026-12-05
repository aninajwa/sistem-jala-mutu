import test from 'node:test';
import assert from 'node:assert/strict';
import {moduleAreas,moduleAccess} from './moduleAccess';
import {adminAccessRoles} from './accessPolicy';
test('ERD module coverage and read/write/approve flags',()=>{
 assert.equal(moduleAreas.length,10);
 for(const role of adminAccessRoles) for(const [id] of moduleAreas){const a=moduleAccess(role,id); assert.equal(typeof a.baca,'boolean'); assert.ok(!a.setujui||a.baca); assert.ok(!a.tulis||a.baca);}
});
test('Admin has no technical approval or technical data entry',()=>{
 for(const [id] of moduleAreas) assert.equal(moduleAccess('Admin',id).setujui,false);
 for(const id of ['entry','kalibrasi','verval','audit','perbaikan','dokumen'] as const) assert.equal(moduleAccess('Admin',id).tulis,false);
});
test('Audit scopes distinguish internal, Balai, Directorate',()=>{
 assert.match(moduleAccess(adminAccessRoles[0],'audit').scope,/internal/);
 assert.match(moduleAccess(adminAccessRoles[1],'audit').scope,/Audit 2/);
 assert.equal(moduleAccess(adminAccessRoles[2],'audit').scope,'Audit 3');
 assert.equal(moduleAccess(adminAccessRoles[2],'kalibrasi').setujui,false);
});

import {canAccessRoute} from '../workflow/workflowConfig';
import {canPerformAction} from '../workflow/workflowPermissions';
test('four roles match administration route and core action boundaries',()=>{
 for(const role of adminAccessRoles){
  assert.equal(canAccessRoute(role,'/audit'),role==='Admin');
  assert.equal(moduleAccess(role,'analisis').baca,canAccessRoute(role,'/compliance'));
  assert.equal(moduleAccess(role,'entry').tulis,canPerformAction(role,'daily.record'));
  assert.equal(moduleAccess(role,'verval').setujui,canPerformAction(role,'periodic.approve'));
  assert.equal(moduleAccess(role,'kalibrasi').setujui,canPerformAction(role,'calibration.review'));
 }
 assert.equal(canPerformAction(adminAccessRoles[0],'audit.balai'),false);
 assert.equal(canPerformAction(adminAccessRoles[1],'audit.directorate'),false);
 assert.equal(canPerformAction(adminAccessRoles[2],'audit.balai'),false);
});

test('correction proposal approval is Balai only; technical retest is not proposal approval',()=>{for(const role of adminAccessRoles)assert.equal(moduleAccess(role,'perbaikan').setujui,role==='PIC Balai / Pengguna Jasa');assert.match(moduleAccess('Direktorat / Pusat','perbaikan').scope,/Audit 3/);});
test('document local review is conditional even for provider-owned BA',()=>{assert.equal(moduleAccess(adminAccessRoles[0],'dokumen').setujui,true);assert.match(moduleAccess(adminAccessRoles[0],'dokumen').scope,/lokal/);assert.equal(moduleAccess('Admin','dokumen').setujui,false);});
