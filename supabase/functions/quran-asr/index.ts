// Proxy from the app to a Quran-tuned speech-to-text model, so the model token never
// ships in the app. Only signed-in users can call it (JWT verification ON).
//
// Model: any Hugging Face Inference Endpoint (or compatible server) running a Whisper
// model fine-tuned on Quran recitation, e.g. "tarteel-ai/whisper-base-ar-quran".
// Secrets:  supabase secrets set HF_ASR_URL=https://<your-endpoint>.endpoints.huggingface.cloud HF_TOKEN=hf_xxx
// Deploy:   supabase functions deploy quran-asr
// App:      EXPO_PUBLIC_QURAN_ASR_URL=https://<project-ref>.supabase.co/functions/v1/quran-asr
//
// Request: raw audio body (audio/webm, audio/wav, audio/mp4 …), max 1 MB (~30 s of opus).
// Response: { "text": "<Arabic transcript>" }. The app aligns it word by word; this function
// does not judge correctness and does not assess tajweed.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const MAX = 1_000_000;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405, headers: cors });

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: u } = await sb.auth.getUser();
  if (!u.user) return new Response('unauthorized', { status: 401, headers: cors });

  const target = Deno.env.get('HF_ASR_URL');
  const token = Deno.env.get('HF_TOKEN');
  if (!target || !token) return new Response(JSON.stringify({ error: 'ASR model not configured' }), { status: 503, headers: { ...cors, 'Content-Type': 'application/json' } });

  const audio = new Uint8Array(await req.arrayBuffer());
  if (audio.byteLength === 0) return new Response('empty audio', { status: 400, headers: cors });
  if (audio.byteLength > MAX) return new Response('audio too large', { status: 413, headers: cors });

  const res = await fetch(target, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': req.headers.get('Content-Type') ?? 'audio/webm' },
    body: audio,
  });
  if (!res.ok) {
    // 503 while a scaled-to-zero endpoint wakes up: the app shows a network error and retries on the next chunk
    return new Response(JSON.stringify({ error: `model ${res.status}` }), { status: 502, headers: { ...cors, 'Content-Type': 'application/json' } });
  }
  const j = await res.json();
  const text = Array.isArray(j) ? j[0]?.text : j?.text;
  return Response.json({ text: typeof text === 'string' ? text : '' }, { headers: cors });
});
