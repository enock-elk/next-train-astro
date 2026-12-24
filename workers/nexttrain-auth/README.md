# nexttrain-auth

Serves the Firebase Auth helper on `nexttrain.co.za`, so an iPhone Google redirect can finish on the same host as the app.

Routes:

- `nexttrain.co.za/__/auth/*`
- `nexttrain.co.za/__/firebase/init.json`

The worker forwards those requests to `metrorail-next-train.firebaseapp.com`. It does not follow redirects. A `Location` that points back at Firebase Hosting is rewritten to `https://nexttrain.co.za`.

## Deploy

```bash
cd workers/nexttrain-auth
npx wrangler deploy
```

Google sign-in on this host also needs this authorized redirect URI on the Firebase web client:

`https://nexttrain.co.za/__/auth/handler`

Add that URI before the app build that sets `authDomain` to `nexttrain.co.za` is deployed. Until the URI is registered, Google answers `redirect_uri_mismatch`.
