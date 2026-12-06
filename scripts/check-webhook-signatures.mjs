import assert from "node:assert/strict";

const [eventUrl] = process.argv.slice(2);
if (!eventUrl || !process.env.NEXT_PUBLIC_CONVEX_SITE_URL) {
  throw new Error("Pass the public n8n webhook URL and load .env.local");
}
const callbackUrl = new URL("/webhooks/n8n", process.env.NEXT_PUBLIC_CONVEX_SITE_URL);
for (const [name, url, type] of [
  ["n8n event", eventUrl, "development.ping"],
  ["Convex callback", callbackUrl, "workflow.completed"],
]) {
  const payload = JSON.stringify({ eventId: "signature-check", type, issuedAt: Date.now() });
  const response = await fetch(url, {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json", "X-LendLoop-Signature": "0".repeat(64) },
    body: JSON.stringify({ payload }),
  });
  assert.equal(response.status, 401, name);
  console.log(`${name}: rejected invalid HMAC (401)`);
}
