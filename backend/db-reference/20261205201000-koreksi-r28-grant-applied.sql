-- Applied 2026-12-05 to Jala-Mutu (vnvknmwcidberkjwtqjx) as migration koreksi_r28_grant.
-- Fix for 20261205200000-koreksi-r28: the public wrappers run as the caller and call app_private,
-- so authenticated also needs execute on the app_private functions (GET returned 403 without it).
grant execute on function app_private.baca_koreksi_r28(integer) to authenticated;
grant execute on function app_private.simpan_koreksi_r28(integer, text, integer, jsonb) to authenticated;
