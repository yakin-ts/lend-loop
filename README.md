# LendLoop

## Local development

1. Install dependencies with `pnpm install` and copy `.env.example` to `.env.local`.
2. In your Clerk development application, activate the Convex integration. Copy the publishable key and secret key into the matching entries in `.env.local`.
3. Run `pnpm exec convex dev` and select your development deployment. The CLI writes its deployment name and URL to `.env.local`. Set `CLERK_JWT_ISSUER_DOMAIN` in that deployment's environment settings to the full Clerk Frontend API URL, including HTTPS. Wait for the functions to sync.
4. In a second terminal run `pnpm dev`. Open http://localhost:3000 and sign in. The home page displays the Clerk user ID returned by the protected Convex query.
5. Run `pnpm exec convex run identity:current '{}'` against the same deployment. This call has no user identity and should fail with `UNAUTHENTICATED`.

## Development webhook

The signed-in **Send development event** button calls `events:trigger`. Convex creates an event, signs its payload, and POSTs it to the published n8n webhook. n8n verifies the event, signs a receipt containing the same event ID, and calls the Convex HTTP action. The button shows success after Convex reads the stored confirmation. A duplicate valid receipt preserves the original confirmation time.

1. In the ignored `.env.local`, set `NEXT_PUBLIC_CONVEX_SITE_URL` to your deployment's HTTPS **.convex.site** URL. Generate two separate keys with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` run twice. Save them as `EVENT_SIGNING_SECRET` and `CALLBACK_SIGNING_SECRET`. Set the same two variables in your Convex development deployment's environment settings.
2. Start Docker Desktop's Linux engine and run `docker compose --env-file .env.local up -d`. The editor listens at http://localhost:5678. The tunnel forwards to an nginx container that exposes only `/webhook/lendloop-events`. n8n receives only its two workflow keys and the callback URL from the app configuration. Use this instance for trusted workflows since its Code nodes can access these variables.
3. Import and publish the workflow once, then restart n8n to register its production webhook. The named volume retains the published workflow. Reimport and republish after changing the export.

   ```powershell
   docker compose --env-file .env.local exec -T n8n n8n import:workflow --input=/workflows/events.json
   docker compose --env-file .env.local exec -T n8n n8n publish:workflow --id=lendLoopEvents01
   docker compose --env-file .env.local restart n8n
   ```

4. Read the HTTPS `trycloudflare.com` origin from `docker compose --env-file .env.local logs tunnel`. Set `N8N_WEBHOOK_URL` on Convex to that origin plus `/webhook/lendloop-events`. Refresh this setting whenever the quick tunnel restarts and gets a new origin. For a persistent setup, point a named tunnel hostname at `http://ingress:8080` with the same path. Docker sends callbacks directly to `https://<deployment>.convex.site/webhooks/n8n`.
5. Sync with `pnpm exec convex dev --once`, start the app with `pnpm dev`, sign in and press **Send development event**. Cross-check the displayed event ID and its `confirmedAt` in the Convex `workflowEvents` table.
6. Run `node --env-file=.env.local scripts/check-webhook-signatures.mjs <full-public-webhook-url>` to send a deliberately invalid HMAC to each receiver. Both must return HTTP 401. A signed-out `pnpm exec convex run events:trigger` must fail with `UNAUTHENTICATED`.

### Reusing the transport

Future event producers can call `sendEvent(eventId, type)` in a Convex action and extend the n8n workflow's verified event dispatch before **Sign callback**. Both endpoints accept a JSON envelope with a string field named `payload`. The signature header is `X-LendLoop-Signature`, the lowercase hex HMAC-SHA256 over the exact UTF-8 bytes of that string. Each direction uses its own key. Receivers allow five minutes of clock skew. Route each new event type to its handler and complete its work before sending the receipt.
