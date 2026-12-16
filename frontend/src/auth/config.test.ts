import assert from 'node:assert/strict';
import test from 'node:test';
import { apiConfigurationIssue, authConfigurationIssue, JALA_MUTU_SUPABASE_URL } from './config';

test('login accepts only the Jala-Mutu project with a publishable key', () => {
  assert.equal(authConfigurationIssue(JALA_MUTU_SUPABASE_URL, 'sb_publishable_test-key'), '');
  for (const url of [
    'https://yehwlrlbtcxtlogenahw.supabase.co', // Admin Sandbox
    'https://production.supabase.co',
    'https://vnvknmwcidberkjwtqjx.supabase.co.evil.test',
  ]) {
    assert.ok(authConfigurationIssue(url, 'sb_publishable_test-key'), `${url} should be rejected`);
  }
  assert.ok(authConfigurationIssue(JALA_MUTU_SUPABASE_URL, 'sb_secret_test-key'));
  assert.ok(authConfigurationIssue(JALA_MUTU_SUPABASE_URL, 'service_role_test-key'));
  assert.ok(authConfigurationIssue(JALA_MUTU_SUPABASE_URL, ''));
});

test('API base accepts /api, local backend port 5000, or an https backend at /api', () => {
  assert.equal(apiConfigurationIssue(undefined), '');
  assert.equal(apiConfigurationIssue('/api'), '');
  assert.equal(apiConfigurationIssue('http://127.0.0.1:5000/api'), '');
  assert.equal(apiConfigurationIssue('http://localhost:5000/api'), '');
  assert.ok(apiConfigurationIssue('http://localhost:5001/api'));
  assert.equal(apiConfigurationIssue('https://jalamutu-api.onrender.com/api'), '');
  assert.ok(apiConfigurationIssue('http://jalamutu-api.onrender.com/api'));
  assert.ok(apiConfigurationIssue('https://jalamutu-api.onrender.com/'));
  assert.ok(apiConfigurationIssue('https://user:pw@jalamutu-api.onrender.com/api'));
  assert.ok(apiConfigurationIssue('https://jalamutu-api.onrender.com/api?x=1'));
});

test('local P1 preview accepts only loopback Supabase and local API proxy',()=>{
  const key='sb_publishable_test-key';
  assert.equal(authConfigurationIssue('http://127.0.0.1:54321',key,true),'');
  assert.ok(authConfigurationIssue(JALA_MUTU_SUPABASE_URL,key,true));
  assert.ok(authConfigurationIssue('http://127.0.0.1:54321','sb_secret_test',true));
  const jwt=(role:string)=>`header.${Buffer.from(JSON.stringify({role})).toString('base64url')}.signature`;
  assert.equal(authConfigurationIssue('http://127.0.0.1:54321',jwt('anon'),true),'');
  assert.ok(authConfigurationIssue('http://127.0.0.1:54321',jwt('service_role'),true));
  assert.equal(apiConfigurationIssue('/api',true),'');
  assert.ok(apiConfigurationIssue('https://production.example/api',true));
});
