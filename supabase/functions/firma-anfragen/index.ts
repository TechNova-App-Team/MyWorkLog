// Abgeloest am 25.12.2026: die Anfrage an die Firma verschickt jetzt der ai-proxy
// (POST /betrieb/firma-anfragen, Zoho). Hier lief der Versand ueber Brevo, dessen
// Schluessel nie gesetzt war, es ging also nie eine Mail raus.
//
// Der Name bleibt belegt, weil eine noch offene alte Seite ihn weiter aufruft: sie
// bekommt dieselbe Antwort wie bisher und bietet damit den Weg per E-Mail an.
// Kein Datenbankzugriff, kein Schluessel.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, content-type, apikey, x-client-info, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve((req) => req.method === 'OPTIONS'
  ? new Response('ok', { headers: CORS })
  : new Response(JSON.stringify({ ok: false, grund: 'versand_fehlt' }), {
    status: 503,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  }));
