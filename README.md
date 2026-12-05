# LendLoop

## Local development

1. Install dependencies with `pnpm install` and copy `.env.example` to `.env.local`.
2. In your Clerk development application, activate the Convex integration. Copy the publishable key and secret key into the matching entries in `.env.local`.
3. Run `pnpm exec convex dev` and select your development deployment. The CLI writes its deployment name and URL to `.env.local`. Set `CLERK_JWT_ISSUER_DOMAIN` in that deployment's environment settings to the full Clerk Frontend API URL, including HTTPS. Wait for the functions to sync.
4. In a second terminal run `pnpm dev`. Open http://localhost:3000 and sign in. The home page displays the Clerk user ID returned by the protected Convex query.
5. Run `pnpm exec convex run identity:current '{}'` against the same deployment. This call has no user identity and should fail with `UNAUTHENTICATED`.

For the n8n editor run `docker compose up -d` and open http://localhost:5678. Docker persists editor data in a named volume and mounts workflow exports from `n8n/workflows/` at `/workflows`.
