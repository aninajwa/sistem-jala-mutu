import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSupabaseConfiguration } from './supabase';
const env={P1_LOCAL_QA:'true',SUPABASE_URL:'http://127.0.0.1:54321',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test-key',PORT:'5001'};
test('local QA fails closed on cloud URL, wrong port, service key and incompatible QA mode',()=>{
  assert.doesNotThrow(()=>validateSupabaseConfiguration(env));
  for(const patch of [{SUPABASE_URL:'https://example.supabase.co'},{PORT:'5000'},{SUPABASE_PUBLISHABLE_KEY:'sb_secret_key'},{ADMIN_SANDBOX_QA:'true'}])assert.throws(()=>validateSupabaseConfiguration({...env,...patch}));
});
test('local QA rejects service-role JWT and accepts anon JWT shape only',()=>{
  const jwt=(role:string)=>`header.${Buffer.from(JSON.stringify({role})).toString('base64url')}.signature`;
  assert.doesNotThrow(()=>validateSupabaseConfiguration({...env,SUPABASE_PUBLISHABLE_KEY:jwt('anon')}));
  assert.throws(()=>validateSupabaseConfiguration({...env,SUPABASE_PUBLISHABLE_KEY:jwt('service_role')}));
});
