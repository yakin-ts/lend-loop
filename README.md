# LendLoop

LendLoop is a neighborhood tool board. A lender lists a drill, a borrower requests dates, and the lender approves and records its return. Clerk handles sign-in, Convex enforces booking rules, and n8n delivers mock notifications and daily reminders.

**First run:** [Local development](#local-development) → [Development webhook](#development-webhook) → [Reviewer walkthrough](#reviewer-walkthrough). The seed supplies three accounts, one available drill and a separate overdue loan.

## Reviewer walkthrough

Complete **Local development** and **Development webhook** below, including publication of the reminders workflow and configuration of the current tunnel URL. Keep Docker and the app running. From the project root, provision the reviewer fixtures and open the three roles in isolated Edge browser sessions:

```powershell
node --env-file=.env.local scripts/reviewer-demo.mjs seed
node --env-file=.env.local scripts/reviewer-demo.mjs open
```

The seed reuses three dedicated Clerk development accounts and their Convex listings. Only the reviewer admin gets a grant. The launcher signs each account in using a short-lived ticket. It defaults to http://localhost:3000; set `APP_ORIGIN` for a different local port or `BROWSER_CHANNEL=chrome` for Chrome. Press Enter in the launcher terminal to close the sessions.

1. **Public board.** In a signed-out window, find **Reviewer cordless drill** under Power tools. The separate **Reviewer folding ladder** already has an approved loan due two UTC days before initial seeding.
2. **Borrower.** On the tool board, request the drill for tomorrow. In **My requests**, it should be pending.
3. **Lender.** Open **Incoming requests** and approve the drill. Watch the borrower’s status change to approved and the drill disappear from the public board. Expand **Recent automation activity** on the loan to see its request and approval notifications.
4. **Admin.** In **Moderation → Loans**, find the drill and ladder. The other two sessions have member access.
5. **Daily reminders.** Run **LendLoop daily overdue reminders** twice in the n8n editor. The ladder loan’s activity should contain one reminder for today. Confirm its return in the lender session and run the workflow again. The returned loan receives no further reminder.
6. **Return and restore.** Confirm the drill return as the lender. It becomes publicly available again. Rerun `seed` to prepare another overdue loan while preserving completed loan history. If a rehearsal stops with the drill reserved, use `open` to finish its return first.

For an automated rehearsal against these same seeded accounts, run `node --env-file=.env.local scripts/reviewer-demo.mjs verify`. It returns both tools and restores an overdue fixture on success.

| Focused check | Command |
| --- | --- |
| Cross-user denials, racing approvals and invalid returns | `node scripts/check-loans.mjs` |
| Direct member/admin access boundaries and revocation | `node scripts/check-admin.mjs` |
| Invalid webhook and callback signatures | `$webhookUrl = pnpm exec convex env get N8N_WEBHOOK_URL`, then `node --env-file=.env.local scripts/check-webhook-signatures.mjs $webhookUrl` |
| Duplicate reminders, lost acknowledgment and return during a run | `node --env-file=.env.local scripts/check-reminders.mjs` |

## Local development

Prerequisites for the verified Windows setup are Node.js 26, pnpm 12.16.1, Docker Desktop running Linux containers, and development accounts for Clerk and Convex. Edge or Chrome is needed for the automated browser walkthrough.

1. From a fresh clone run `pnpm install --frozen-lockfile` and `Copy-Item .env.example .env.local` in PowerShell.
2. In your Clerk development application, activate the Convex integration. Copy the publishable key and secret key into the matching entries in `.env.local`.
3. Run `pnpm exec convex dev` and select your development deployment. The CLI writes its deployment name and URL to `.env.local`. Set `CLERK_JWT_ISSUER_DOMAIN` in that deployment's environment settings to the full Clerk Frontend API URL, including HTTPS. Wait for the functions to sync.
4. In a second terminal run `pnpm dev`. Open http://localhost:3000 and sign in. Expand **Development checks** below the board to see the Clerk user ID returned by the protected Convex query.
5. Run `pnpm exec convex run identity:current '{}'` against the same deployment. This call has no user identity and should fail with `UNAUTHENTICATED`.

## Development webhook

The signed-in **Send development event** button calls `events:trigger`. Convex creates an event, signs its payload, and POSTs it to the published n8n webhook. n8n verifies the event, signs a receipt containing the same event ID, and calls the Convex HTTP action. The button shows success after Convex reads the stored confirmation. A duplicate valid receipt preserves the original confirmation time.

1. In the ignored `.env.local`, set `NEXT_PUBLIC_CONVEX_SITE_URL` to your deployment's HTTPS **.convex.site** URL. Generate two separate keys with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` run twice. Save them as `EVENT_SIGNING_SECRET` and `CALLBACK_SIGNING_SECRET`. Set the same two variables in your Convex development deployment's environment settings.
2. Start Docker Desktop's Linux engine and run `docker compose --env-file .env.local up -d`. The editor listens at http://localhost:5678. The tunnel forwards to an nginx container that exposes only `/webhook/lendloop-events`. n8n receives only its two workflow keys and the callback URL from the app configuration. Use this instance for trusted workflows since its Code nodes can access these variables.
3. On a fresh Docker volume, open http://localhost:5678, finish the local owner setup if prompted, and wait until `(Invoke-WebRequest -UseBasicParsing http://localhost:5678/healthz/readiness).StatusCode` returns **200**. This allows database migrations to finish before the import CLI accesses the volume. Import and publish the three workflows, then restart n8n to register its production webhook. The named volume retains the published workflow. Reimport and republish after changing the export.

   ```powershell
   docker compose --env-file .env.local exec -T n8n n8n import:workflow --input=/workflows/errors.json
   docker compose --env-file .env.local exec -T n8n n8n publish:workflow --id=lendLoopErrors01
   docker compose --env-file .env.local exec -T n8n n8n import:workflow --input=/workflows/events.json
   docker compose --env-file .env.local exec -T n8n n8n publish:workflow --id=lendLoopEvents01
   docker compose --env-file .env.local exec -T n8n n8n import:workflow --input=/workflows/reminders.json
   docker compose --env-file .env.local exec -T n8n n8n publish:workflow --id=lendLoopRemind01
   docker compose --env-file .env.local restart n8n
   ```

4. **Give hosted Convex the address of your local n8n webhook.** From the project folder in PowerShell, find the public address Cloudflare assigned when the current tunnel started.

   ```powershell
   $container = docker compose --env-file .env.local ps -q tunnel
   $started = docker inspect --format '{{.State.StartedAt}}' $container
   docker compose --env-file .env.local logs --since $started tunnel | Select-String 'https://[a-z0-9-]+\.trycloudflare\.com'
   ```

   Copy the full address beginning with `https://` and ending in `.trycloudflare.com`. If the container ID is empty, run the Compose startup command in step 2. If the tunnel just started and the address hasn't appeared, rerun the logs command.

   ```powershell
   $origin = Read-Host 'Paste the HTTPS tunnel address'
   $webhookUrl = $origin.Trim().TrimEnd('/') + '/webhook/lendloop-events'
   pnpm exec convex env set N8N_WEBHOOK_URL $webhookUrl
   pnpm exec convex env get N8N_WEBHOOK_URL
   ```

   The last command should print your tunnel address followed by `/webhook/lendloop-events`. This is where **Convex sends events to n8n**. Repeat step 4 whenever restarting the quick tunnel gives it a new address. A named tunnel can provide a stable hostname by forwarding to `http://ingress:8080` with the same webhook path.

   For **n8n’s reply to Convex**, Docker Compose already builds the callback URL from `NEXT_PUBLIC_CONVEX_SITE_URL` in `.env.local`, appending `/webhooks/n8n`. Only the trip from Convex into Docker needs the tunnel.

5. **Send one real event.** In the project folder, run the following commands and leave the app running.

   ```powershell
   pnpm exec convex dev --once
   pnpm dev
   ```

   Open the local URL printed by Next.js, sign in, expand **Development checks** below the board, and click **Send development event**. Look for **Callback verified for event** followed by an ID. In the Convex Dashboard, select the same development deployment, open **Data → workflowEvents**, and find the row whose `_id` matches. Its `type` should be `development.ping` and `confirmedAt` should contain a timestamp. That timestamp is written when Convex verifies n8n’s signed reply.

6. **Check that both receivers reject an invalid signature.** Open a second PowerShell terminal in the project folder. Read back the URL saved in step 4 and pass it to the check.

   ```powershell
   $webhookUrl = pnpm exec convex env get N8N_WEBHOOK_URL
   node --env-file=.env.local scripts/check-webhook-signatures.mjs $webhookUrl
   ```

   A passing run prints both lines below. HTTP 401 is the expected result because the script deliberately signs each request incorrectly.

   ```text
   n8n event: rejected invalid HMAC (401)
   Convex callback: rejected invalid HMAC (401)
   ```

   Finally, run `pnpm exec convex run events:trigger` in that terminal. The CLI call has no Clerk user session, even while your browser is signed in. It should exit with `UNAUTHENTICATED`, confirming that a signed-out caller cannot trigger an event.

### Reusing the transport

Future event producers can call `sendEvent(eventId, type)` in a Convex action and extend the n8n workflow's verified event dispatch before **Sign callback**. Both endpoints accept a JSON envelope with a string field named `payload`. The signature header is `X-LendLoop-Signature`, the lowercase hex HMAC-SHA256 over the exact UTF-8 bytes of that string. Each direction uses its own key. Receivers allow five minutes of clock skew. Route each new event type to its handler and complete its work before sending the receipt.

## Loan notifications

A request atomically queues a lender notification. Approval and decline queue borrower notifications. The signed n8n envelope contains the stable event ID, event type, recipient identifier and signing timestamp. The loan ID stays in Convex. A verified callback marks that same event delivered and records its first confirmation time. That row is the durable mock notification log.

Convex schedules up to three attempts, initially immediately, then 15 and 60 seconds after the preceding attempt. After a final 180-second acknowledgment window, an unconfirmed event appears under **Moderation → Failed notifications**. A late valid receipt reconciles the event to delivered. The recipient can see their ten most recent delivered events in the notification bell beside their account menu. The linked n8n error workflow records the failed execution and node for diagnosis.

With the webhook running, execute `node scripts/check-notifications.mjs` against the development deployment to check recipient isolation, all three transitions and duplicate confirmation.

## Daily overdue reminders

Publish the reminder workflow using the import commands above. Leave n8n running for its **09:00 UTC** daily schedule, or open **LendLoop daily overdue reminders** in the n8n editor and execute it manually. It uses the existing signed connection from Docker to the Convex HTTP site.

The workflow fetches approved loans due before the current UTC day in pages of 50. It sends a signed result for each loan. Convex checks the loan again and writes a borrower-visible mock reminder in the same transaction as the duplicate check. The key is the loan ID and UTC reminder day. A repeat write returns the original event ID, including after a lost acknowledgment. A loan returned before its first write is skipped. HTTP nodes try up to three times and route failed workflow executions to the shared error workflow.

With the development services running and the workflow imported, run `node --env-file=.env.local scripts/check-reminders.mjs`. It appends temporary overdue loans, runs the exported n8n workflow twice, discards one successful response, retries concurrent writes and checks a return between fetch and write. The check returns its fixtures and archives the listing. Reminder entries remain in history.

## Borrowing rules

Loan requests use inclusive UTC calendar dates in YYYY-MM-DD format. A request can start today and a one-day loan is valid. Pending requests may overlap. Approval rechecks availability and rejects a request whose entire date range has passed. Two approved loans for the same tool cannot share a calendar day. The overlap read and status update run in one Convex mutation.

Only the listing's lender can move a pending loan to approved or declined, or an approved loan to returned. Returning a tool releases its reservation. Archiving a listing closes it to new requests and approvals. Existing requests can still be declined and approved loans can still be returned. Each participant can read their own paginated history, including the original tool name.

Run `node scripts/check-loans.mjs` against your configured development deployment to exercise these rules, including racing approvals. The check creates synthetic participants and archives its test listing. Its loan records remain available for history verification.

### Two-session browser check

Start the app on port 3107, or set `APP_ORIGIN` to its local URL. With a Clerk development instance and Edge installed, run `node --env-file=.env.local scripts/check-loan-ui.mjs`. Set `BROWSER_CHANNEL=chrome` to use Chrome. The check creates two temporary development accounts, uses separate browser contexts for the borrower and lender, and drives listing creation, request, approval, conflict feedback and return through the UI. It archives the listing and deletes the temporary accounts after the run.

## Provision a development administrator

1. Sign in to LendLoop with the reviewer's Clerk development account. Copy its exact Clerk user ID (`user_...`) from the Clerk Dashboard, or from **Development checks → Convex identity** in the app.
2. As a Convex project developer, open the **development deployment** in the Convex Dashboard. Under **Functions**, select the internal mutation `admin:setAccess` and run it with the arguments below, replacing the example ID.

   ```json
   { "clerkUserId": "user_REPLACE_WITH_REVIEWER_ID", "enabled": true }
   ```

3. Open **Moderation** in the navigation or visit `/admin`. Removing a listing archives it and preserves its loans. Trust applies to the lender across their listings and gives them a member-visible badge. Use **Trusted lenders → Revoke trust** to remove the badge across all listings for that lender, even after their last listing is archived. Admin access is a separate grant.
4. To revoke access, run the same internal mutation with the same ID and `"enabled": false`. The account returns to ordinary member access.

Run `node scripts/check-admin.mjs` with developer CLI access to your development deployment to verify all three moderation operations. The script calls Convex directly as a signed-out caller, ordinary members and a temporary admin. It archives its test listing and revokes the temporary grant. The test loan remains in history.

## Architecture and privacy

| Boundary | Responsibility and data |
| --- | --- |
| Browser → Clerk → Convex | Clerk authenticates the session. Convex verifies the issuer and audience and derives ownership from the verified identity. Every privileged operation checks its caller on the server. |
| Public board → Convex | A dedicated query projects just tool name and category. Owner identifiers, loan history and descriptions stay out of the public response. |
| Loan mutation → n8n | Convex reserves dates and queues the event in the transaction that updates the loan. The signed event carries its ID, type, recipient identifier and timestamp. Tool descriptions, email addresses and borrower profiles stay out of the payload. |
| n8n → Convex | Signed callbacks confirm mock delivery. The overdue workflow pages through loan IDs, then Convex checks the loan again and derives the borrower before recording a reminder. Borrowers and lenders can inspect recent activity on their own loans. |

### Configuration ownership

Keep local values in the ignored `.env.local`. Set deployment values in the **development** environment in Convex Dashboard → Settings → Environment Variables.

| Setting | Where it belongs |
| --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Local app. The reviewer launcher also uses the development secret to mint short-lived role sessions. |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex deployment. Use the HTTPS Frontend API URL for the same Clerk instance. |
| `CONVEX_DEPLOYMENT`, `NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_CONVEX_SITE_URL` | Local app and CLI. The site URL hosts HTTP actions; the client URL serves the reactive database API. |
| `EVENT_SIGNING_SECRET`, `CALLBACK_SIGNING_SECRET` | Set each key to the same value on both ends of its direction: Convex deployment and local Compose environment. Generate two independent keys. |
| `N8N_WEBHOOK_URL` | Convex deployment. Use the public tunnel URL plus the published workflow path. |

Docker passes only the workflow keys and callback URL to n8n from the application configuration. The exported workflows reference environment variables. The n8n error workflow records workflow, execution and failed-node identifiers for troubleshooting.

## Known limitations and production changes

- **Delivery.** A delivered event represents a logged mock notification. Before adding email or SMS, pass the stable event ID as the provider idempotency key, track provider receipts, and alert on exhausted deliveries. Add an audited redelivery action that preserves the original ID.
- **Hosting.** The quick tunnel changes address after a restart, and the daily schedule requires n8n to be running. Use stable HTTPS ingress, a private editor, persistent storage with tested backups, pinned container versions and monitoring for missed schedules.
- **Secrets and access.** Use separate production Clerk and Convex instances, managed secrets and a tested signing-key rotation procedure. Restrict workflow editing and runner access because the development Code nodes can read their environment. Exclude reviewer provisioning from the production deployment and audit moderation grants and changes.
- **Data and scale.** Loan history survives listing removal and the demo keeps workflow records. Define retention periods for application records and execution logs, paginate the main tool board, and monitor indexed query load. Dates use inclusive UTC calendar days; a regional rollout should explicitly define the lending timezone.
