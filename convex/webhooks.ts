const encoder = new TextEncoder();

export function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

async function key(secret: string) {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function sign(payload: string, secret: string) {
  const mac = await crypto.subtle.sign("HMAC", await key(secret), encoder.encode(payload));
  return Array.from(new Uint8Array(mac), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function verify(payload: string, signature: string, secret: string) {
  if (!/^[a-f0-9]{64}$/.test(signature)) return false;
  const bytes = Uint8Array.from(signature.match(/../g)!, pair => parseInt(pair, 16));
  return crypto.subtle.verify("HMAC", await key(secret), bytes, encoder.encode(payload));
}

export async function sendEvent(eventId: string, type: string, recipient?: string) {
  const payload = JSON.stringify({ eventId, type, recipient, issuedAt: Date.now() });
  const response = await fetch(required("N8N_WEBHOOK_URL"), {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json", "X-LendLoop-Signature": await sign(payload, required("EVENT_SIGNING_SECRET")) },
    body: JSON.stringify({ payload }),
  });
  if (!response.ok) throw new Error(`Webhook returned HTTP ${response.status}`);
}

