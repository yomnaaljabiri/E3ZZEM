// Deletes expired Ramadan Moments for real: photo files first (Storage API), then rows.
// Deploy: supabase functions deploy purge-moments --no-verify-jwt
// Secrets: supabase secrets set CRON_SECRET=<same value as app.cron_secret>
import { createClient } from 'npm:@supabase/supabase-js@2';

Deno.serve(async (req) => {
  if (req.headers.get('x-cron-secret') !== Deno.env.get('CRON_SECRET')) return new Response('forbidden', { status: 403 });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  let purged = 0;
  for (;;) {
    const { data, error } = await admin.from('moments').select('id, storage_path').lte('expires_at', new Date().toISOString()).limit(500);
    if (error) return new Response(error.message, { status: 500 });
    if (!data?.length) break;
    const rm = await admin.storage.from('moments').remove(data.map((m) => m.storage_path));
    if (rm.error) return new Response(rm.error.message, { status: 500 });
    const del = await admin.from('moments').delete().in('id', data.map((m) => m.id));
    if (del.error) return new Response(del.error.message, { status: 500 });
    purged += data.length;
  }
  return Response.json({ purged });
});
