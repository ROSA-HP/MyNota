# Auth setup: Google sign-in and verification emails

This checklist finishes the Supabase and Google Cloud setup so Google sign-in and cross-device email confirmation work reliably in both development and production.

## 1. Google Cloud OAuth 2.0 client

1. Open Google Cloud Console › **APIs & Services › OAuth consent screen**.
   - Choose **External** (or Internal for Workspace testing) and enter the app name (**MyNota**), support email, and developer contact email.
   - Add scopes `openid`, `.../auth/userinfo.email`, and `.../auth/userinfo.profile`.
   - Under **Audience / Publishing status**, add your test Gmail accounts while the app is in Testing, or publish the consent screen for public students.
2. Open **APIs & Services › Credentials › Create Credentials › OAuth client ID**.
   - Application type: **Web application**.
   - **Authorized JavaScript origins**: add your app URLs (for example `http://localhost:3000` and `https://your-production-domain`).
   - **Authorized redirect URIs**: add your Supabase callback URL:
     `https://<your-project-ref>.supabase.co/auth/v1/callback`
3. Copy the **Client ID** and **Client Secret**.

## 2. Enable Google provider in Supabase

1. Open Supabase Dashboard › **Authentication › Sign In / Providers › Google**.
2. Turn **Enable Sign in with Google** on.
3. Paste the **Client ID** and **Client Secret** from Google Cloud and save.

## 3. Configure Supabase URLs & redirects

1. Open Supabase Dashboard › **Authentication › URL Configuration**.
2. Set **Site URL** to your primary app origin (for example `https://your-production-domain`, or `http://localhost:3000` during local testing).
3. Add all valid **Redirect URLs**:
   - `http://localhost:3000/auth/callback`
   - `http://localhost:3000/auth/confirm`
   - `http://localhost:3000/reset-password`
   - `https://your-production-domain/auth/callback`
   - `https://your-production-domain/auth/confirm`
   - `https://your-production-domain/reset-password`
   - Any preview/staging URL wildcard if used (e.g. `https://*-yourteam.vercel.app/**`).
4. Optional: set `VITE_SITE_URL` in your `.env` (never commit secrets) if developing behind a proxy host so auth emails use your canonical domain.

## 4. Custom SMTP (recommended for reliable delivery)

Supabase's built-in email sender is strictly rate-limited and often goes to spam.
1. Open Supabase Dashboard › **Project Settings › Authentication › SMTP Settings** (or Integrations › Resend / Postmark / SendGrid).
2. Enable **Custom SMTP** and enter your verified sender email, host, port, username, and password/API key.
3. Send a test email from Supabase or sign up with a real email address and confirm delivery.

## 5. Email templates (cross-device links + 6-digit OTP code)

Because MyNota uses PKCE by default, Supabase's `{{ .ConfirmationURL }}` only completes in the **same browser** where sign-up started. Updating the templates to point at `/auth/confirm` with `token_hash` makes confirmation links work across devices (e.g., signing up on desktop and opening email on phone), and including `{{ .Token }}` lets users enter the 6-digit code directly on `/check-email`.

Open **Authentication › Emails › Templates** and update:

### Confirm signup
- **Subject:** `Confirm your MyNota account`
- **Body:**
```html
<h2>Confirm your MyNota account</h2>
<p>Click the button below to verify your email address:</p>
<p>
  <a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=signup">
    Confirm email address
  </a>
</p>
<p>Or enter this 6-digit verification code on the confirmation screen:</p>
<p style="font-size:24px;font-weight:bold;letter-spacing:4px;">{{ .Token }}</p>
```

### Reset password
- **Subject:** `Reset your MyNota password`
- **Body:**
```html
<h2>Reset your password</h2>
<p>Click the link below to choose a new password for MyNota:</p>
<p>
  <a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery">
    Reset password
  </a>
</p>
```

### Magic link / Email change
- **Magic link URL:** `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=magiclink`
- **Change email URL:** `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email_change`

## 6. Embedded preview iframe note

Google blocks `accounts.google.com` inside iframes (`X-Frame-Options: DENY`). When MyNota detects it is running inside an iframe, the **Continue with Google** button opens a centered sign-in popup (`mynota-google-signin`) instead of navigating inside the frame, and shows an explicit **Open Google sign-in in a new tab** button if pop-ups are blocked.

## 7. Verify end-to-end

1. Sign up with email in browser A, open the confirmation link in browser B (different browser or phone) → `/auth/confirm` verifies the token and signs you into `/home`.
2. Sign up with email, stay on `/check-email`, refresh the page (email stays filled), enter the 6-digit `{{ .Token }}` code → signs into `/home`.
3. Click **Continue with Google** inside an embedded preview or normal tab → account chooser opens, signs in, and returns to `/home`.
