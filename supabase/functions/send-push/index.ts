// send-push: woken by pg_net (see the web_push migration) whenever a notice is due.
// It claims due notices, sends each to every device of its recipient and reports back.
// Deploy with: npx supabase functions deploy send-push --no-verify-jwt
// (pg_net calls carry the shared secret instead of a user's sign-in.)
import { createClient } from 'npm:@supabase/supabase-js@2';
import { noticeFor } from './messages.ts';
import { sendNotification, type VapidKeys } from './webpush.ts';

type Claimed = {
  id: number;
  kind: string;
  payload: Record<string, unknown>;
  subscriptions: { id: string; endpoint: string; p256dh: string; auth: string }[];
};
type Result = { id: number; sent: boolean; error?: string; delivered: string[]; gone: string[] };

function secret(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`The ${name} secret is missing`);
  return value;
}

/** Compare secrets without leaking how much of a guess was right. */
async function sameSecret(given: string, expected: string) {
  const digest = async (value: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}

async function deliver(notice: Claimed, vapid: VapidKeys): Promise<Result> {
  const message = noticeFor(notice.kind, notice.payload);
  const payload = JSON.stringify({ title: message.title, body: message.body, tag: message.tag, url: message.url });
  const result: Result = { id: notice.id, sent: false, delivered: [], gone: [] };
  const problems: string[] = [];
  await Promise.all(notice.subscriptions.map(async (device) => {
    try {
      const sent = await sendNotification(device, payload, { vapid, ttl: message.ttl, urgency: message.urgency, topic: message.tag });
      if (sent.ok) result.delivered.push(device.id);
      else if (sent.gone) result.gone.push(device.id);
      else problems.push(`Push service answered ${sent.status}`);
    } catch (error) {
      problems.push(error instanceof Error ? error.message : String(error));
    }
  }));
  // One working device is enough: retrying would repeat the notice there.
  result.sent = result.delivered.length > 0;
  if (!result.sent) result.error = problems[0] ?? 'No device could be reached';
  return result;
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const expected = Deno.env.get('PUSH_WEBHOOK_SECRET');
  if (!expected || !(await sameSecret(request.headers.get('x-push-secret') ?? '', expected))) {
    return new Response('Unauthorized', { status: 401 });
  }
  try {
    const vapid = { publicKey: secret('VAPID_PUBLIC_KEY'), privateKey: secret('VAPID_PRIVATE_KEY'), subject: secret('VAPID_SUBJECT') };
    const db = createClient(secret('SUPABASE_URL'), secret('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    let sent = 0, failed = 0;
    // Each batch holds up to 50 notices; a few rounds clear any backlog.
    for (let round = 0; round < 4; round++) {
      const { data, error } = await db.rpc('claim_push_batch');
      if (error) throw error;
      const batch = (data ?? []) as Claimed[];
      if (!batch.length) break;
      const results = await Promise.all(batch.map((notice) => deliver(notice, vapid)));
      const { error: reportError } = await db.rpc('finish_push_batch', { p_results: results });
      if (reportError) throw reportError;
      for (const result of results) result.sent ? sent++ : failed++;
    }
    return Response.json({ sent, failed });
  } catch (error) {
    console.error('send-push failed', error);
    return Response.json({ error: error instanceof Error ? error.message : 'send-push failed' }, { status: 500 });
  }
});
