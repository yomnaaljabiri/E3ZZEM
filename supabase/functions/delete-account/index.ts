// Deletes the calling user's account. The user is identified from their JWT
// (never from the request body). The service-role key exists only here, as a
// function secret set by Supabase; it is never shipped to the app.
// Deploy: supabase functions deploy delete-account   (JWT verification ON)
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const auth = req.headers.get('Authorization') ?? '';
  const url = Deno.env.get('SUPABASE_URL')!;
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const { data: u, error: ue } = await asUser.auth.getUser();
  if (ue || !u.user) return new Response('unauthorized', { status: 401, headers: cors });
  const uid = u.user.id;

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  // 1) photo files (rows cascade with the user, files do not)
  const { data: files } = await admin.storage.from('moments').list(uid, { limit: 1000 });
  if (files?.length) await admin.storage.from('moments').remove(files.map((f) => `${uid}/${f.name}`));
  const { data: av } = await admin.storage.from('avatars').list(uid, { limit: 100 });
  if (av?.length) await admin.storage.from('avatars').remove(av.map((f) => `${uid}/${f.name}`));
  // 2) the auth user; every public table references auth.users on delete cascade
  const { error } = await admin.auth.admin.deleteUser(uid);
  if (error) return new Response(error.message, { status: 500, headers: cors });
  return Response.json({ deleted: true }, { headers: cors });
});
