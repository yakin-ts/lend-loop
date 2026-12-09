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

## Borrowing rules

Loan requests use inclusive UTC calendar dates in YYYY-MM-DD format. A request can start today and a one-day loan is valid. Pending requests may overlap. Approval rechecks availability and rejects a request whose entire date range has passed. Two approved loans for the same tool cannot share a calendar day. The overlap read and status update run in one Convex mutation.

Only the listing's lender can move a pending loan to approved or declined, or an approved loan to returned. Returning a tool releases its reservation. Archiving a listing closes it to new requests and approvals. Existing requests can still be declined and approved loans can still be returned. Each participant can read their own paginated history, including the original tool name.

Run `node scripts/check-loans.mjs` against your configured development deployment to exercise these rules, including racing approvals. The check creates synthetic participants and archives its test listing. Its loan records remain available for history verification.

### Two-session browser check

Start the app on port 3107, or set `APP_ORIGIN` to its local URL. With a Clerk development instance and Edge installed, run `node --env-file=.env.local scripts/check-loan-ui.mjs`. Set `BROWSER_CHANNEL=chrome` to use Chrome. The check creates two temporary development accounts, uses separate browser contexts for the borrower and lender, and drives listing creation, request, approval, conflict feedback and return through the UI. It archives the listing and deletes the temporary accounts after the run.

## Provision a development administrator

1. Sign in to LendLoop with the reviewer's Clerk development account. Copy its exact Clerk user ID (`user_�`) from the Clerk Dashboard, or from **Development checks ? Convex identity** in the app.
2. As a Convex project developer, open the **development deployment** in the Convex Dashboard. Under **Functions**, select the internal mutation `admin:setAccess` and run it with the arguments below, replacing the example ID.

   ```json
   { "clerkUserId": "user_REPLACE_WITH_REVIEWER_ID", "enabled": true }
   ```

3. Open **Moderation** in the navigation or visit `/admin`. Removing a listing archives it and preserves its loans. Trust applies to the lender across their listings and gives them a member-visible badge. Use **Trusted lenders → Revoke trust** to remove the badge across all listings for that lender, even after their last listing is archived. Admin access is a separate grant.
4. To revoke access, run the same internal mutation with the same ID and `"enabled": false`. The account returns to ordinary member access.

Run `node scripts/check-admin.mjs` with developer CLI access to your development deployment to verify all three moderation operations. The script calls Convex directly as a signed-out caller, ordinary members and a temporary admin. It archives its test listing and revokes the temporary grant. The test loan remains in history.

