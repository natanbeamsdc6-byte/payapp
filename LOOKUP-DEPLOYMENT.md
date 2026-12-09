# Enable live PayPal.Me lookup on GitHub Pages

GitHub Pages only hosts static files. It cannot run the TypeScript/Node lookup
server in `lookup-backend/`, so the page needs a small hosted API. This package
adds a Cloudflare Worker API in `lookup-worker/` and points the page at it.

## 1. Deploy the API (free Cloudflare Workers plan is enough for testing)

1. Create/sign in to a Cloudflare account.
2. Install Node.js, then open a terminal in `lookup-worker/`.
3. Run:

   ```bash
   npx wrangler login
   npx wrangler deploy
   ```

4. Cloudflare prints a URL similar to
   `https://payapp-username-lookup.YOUR-SUBDOMAIN.workers.dev`.

## 2. Connect the GitHub Pages app

Open `index.html` and find `window.PAYAPP_LOOKUP_API`. Replace the placeholder
with your deployed URL plus `/lookup`, for example:

```js
window.PAYAPP_LOOKUP_API = 'https://payapp-username-lookup.YOUR-SUBDOMAIN.workers.dev/lookup';
```

Commit and push the change. Wait for GitHub Pages to publish, then test a
known public PayPal.Me handle in the recipient search.

## 3. Check the API

Open `https://YOUR-WORKER-URL/health`. It should return:

```json
{"status":"ok"}
```

The API accepts `POST /lookup` with JSON `{"username":"PayPalHandle"}`.
It only reads publicly visible PayPal.Me profile pages; it does not search
PayPal accounts by real name, email, phone, or partial username.

## Important limits

- PayPal does not provide a public username-directory API. This verifies an
  exact PayPal.Me handle and extracts only details PayPal exposes publicly.
- PayPal may change its page markup, rate-limit requests, or block automated
  requests from Cloudflare. If that happens, the Worker will report a lookup
  error; this cannot be made 100% reliable by GitHub Pages itself.
- The Worker allows HTTPS GitHub Pages origins (`*.github.io`). If you use a
  custom domain for Pages, add that domain to `allowedOrigin()` in
  `lookup-worker/src/index.js`.
- Do not use this as a real payment/identity verification service. A displayed
  profile is not proof that a recipient owns an account or that a payment was
  made.
