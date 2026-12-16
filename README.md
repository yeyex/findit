# FindIt: Campus Lost-and-Found App

Free stack: **Vercel** (hosting + API) · **Supabase** (database + Google sign-in) · **Google AI Studio** (free embeddings).
Menu names on these websites change sometimes, so look for the closest match.

---

## PART 1: Set it up (do these in order, about 30 minutes)

### Step 1. Create the database (Supabase)
1. Go to supabase.com, sign in, click **New project**. Pick any name and password. Wait until it finishes.
2. Left menu: **SQL Editor** > **New query**.
3. Open the file `supabase-setup.sql` from this folder, copy everything, paste it, click **Run**. You should see "Success".
4. Left menu: **Project Settings** > **API** (or **API Keys**). Keep this page open. You need three things:
   - **Project URL**
   - the public key (called *anon* or *publishable*)
   - the secret key (called *service_role* or *secret*). **Never share this one or post it online.**

### Step 2. Get the free AI key (Google AI Studio)
1. Go to aistudio.google.com, sign in with Google.
2. Click **Get API key** > **Create API key**. Copy it.

### Step 3. Put the project online (GitHub + Vercel)
1. Create a free account at github.com. Click **New repository**, name it `findit`, click **Create**.
2. Click **uploading an existing file**. Drag in everything inside this folder **except** the `node_modules` folder. Click **Commit changes**.
3. Go to vercel.com, sign up with GitHub. Click **Add New > Project**, pick `findit`.
4. Before clicking Deploy, open **Environment Variables** and add these 4 (names must match exactly):

| Name | Value |
|---|---|
| `SUPABASE_URL` | Project URL from Step 1 |
| `SUPABASE_ANON_KEY` | the public key |
| `SUPABASE_SERVICE_ROLE_KEY` | the secret key |
| `GEMINI_API_KEY` | key from Step 2 |

5. Click **Deploy**. When done, you get a link like `https://findit-xxxx.vercel.app`. **Copy it.**

### Step 4. Turn on Google sign-in
1. Go to console.cloud.google.com. Create a project (any name).
2. **APIs & Services > OAuth consent screen**: choose **External**, fill in app name and your email, save.
3. **APIs & Services > Credentials > Create credentials > OAuth client ID** > type **Web application**.
4. In Supabase: **Authentication > Sign In / Providers > Google**. Turn it on and copy the **Callback URL** shown there.
5. Back in Google, paste that callback URL under **Authorized redirect URIs**. Click **Create**. Copy the **Client ID** and **Client secret**.
6. Back in Supabase, paste the Client ID and secret into the Google provider. **Save**.
7. In Supabase: **Authentication > URL Configuration**. Set **Site URL** to your Vercel link from Step 3 and add the same link under **Redirect URLs**. **Save**.

Open your Vercel link. Click **Sign in with Google**. If your name appears at the top, it works.

> Google may show "app not verified" while the consent screen is in Testing mode. In the consent screen settings, add your and your partner's Gmail addresses under **Test users**.

---

## PART 2: Demo checklist (matches the brief)

1. **Install:** open the link in Chrome, click the install icon in the address bar (or "Add to Home screen" on phone).
2. **Smart search:** post "dark compact rain umbrella" (found), then search "black foldable umbrella". It should appear under *Best matches* with a % score.
3. **Offline browsing:** DevTools (F12) > **Network** tab > set to **Offline** > refresh. The list still loads.
4. **Offline posting:** while Offline, post an item (you will see "saved, will be sent"). Switch Network back to **No throttling**. It is sent automatically.
5. **Protections:** post 6 times quickly. The 6th gets a "Too many posts" message (HTTP 429, visible in DevTools > Network). In DevTools > Network > click the first request > **Headers** to show `Content-Security-Policy`. Show the **Delete my post** button on your own post.
6. **Explain the diagram** (below) and one trade-off.

---

## PART 3: What to say in the report

### Diagram
```
 Browser (installed PWA)
 ┌──────────────────────────────────────────────┐
 │ APP SHELL (index.html + app.js)  [M4]        │
 │   ├─ Browse micro-frontend (browse.js) [M4]  │
 │   └─ Post micro-frontend (post.js)     [M4]  │
 │ Service Worker (sw.js) [M5]                  │
 │   ├─ caches app files + latest item list     │
 │   └─ Background Sync <- IndexedDB outbox     │
 └───────────────┬──────────────────────────────┘
                 │ HTTPS + CSP header [M7]
        Vercel serverless API (api/*.js)
   rate limiter [M4] · circuit breaker [M4] · auth check [M7]
        │                       │                      │
 Supabase Postgres        Gemini embeddings      Supabase Auth
 + pgvector [M4, M6]          [M6]               (Google OIDC) [M7]
```

### Where each Module is applied
| Module | Feature | File(s) |
|---|---|---|
| **M4** | Two micro-frontends in one shell | `public/app.js`, `public/modules/browse.js`, `post.js` |
| **M4** | Rate limiter (HTTP 429 after 5 posts/min per user) | `lib/ratelimit.js`, `api/items.js` |
| **M4** | Managed free database | Supabase, `supabase-setup.sql` |
| **M4** (extra) | Circuit breaker with keyword fallback | `lib/embed.js`, `api/search.js` |
| **M5** | Installable PWA (name, icon, standalone) | `public/manifest.webmanifest`, `public/icons/` |
| **M5** | Offline browsing | `public/sw.js` |
| **M5** | Offline posting with Background Sync | `public/sw.js`, `public/idb.js`, `modules/post.js` |
| **M6** | Embeddings + vector similarity search | `lib/embed.js`, `api/search.js`, `supabase-setup.sql` (`match_items`) |
| **M6** | Top 5 matches in similarity order | `modules/browse.js` (shows #rank and % match) |
| **M7** | Sign in with Google (OIDC) | `app.js`, Supabase Auth |
| **M7** | Content Security Policy | `vercel.json` |
| **M7** | Consent note + delete my post | `modules/browse.js`, `modules/post.js`, `api/contact.js`, `api/items.js` |
| **M7** (extra) | No public database access (Row Level Security), contact details hidden from the public list, text added safely (no `innerHTML`) | `supabase-setup.sql`, `api/*.js`, `modules/*.js` |

### Team roles (edit to match what you and your partner actually did)
- **Member A:** app shell, Browse Items screen, database, PWA and offline features.
- **Member B:** Post Item screen, rate limiter, smart matching, sign-in, security and privacy.

### Trade-offs you can mention (pick one)
- **Rate limit counted in the database, not in memory.** Serverless functions forget everything between requests, so memory would not work. The cost is one extra database query per post.
- **Public list is cached for offline use, contact details are not.** Privacy is more important than offline access to contact info.
- **If the AI service is down, posts are still saved** (without an embedding) and search falls back to keywords. The cost is that those posts will not appear in AI matches.

### Optional extras
- Done: **circuit breaker** with keyword fallback.
- Not done yet: push notifications, face-blur, passkey login. Ask Claude to add one after the core works.

---

## Troubleshooting
- **Sign-in button does nothing / "Sign-in is not ready":** the 4 Vercel variables are missing or wrong. Fix them in Vercel > Settings > Environment Variables, then **Redeploy**.
- **Google says "redirect_uri_mismatch":** the callback URL in Google (Step 4.5) does not match the one in Supabase.
- **Search shows "keyword search":** the `GEMINI_API_KEY` is missing or wrong, or Google's free limit was reached. Wait a minute and try again.
- **Offline test does not work the first time:** open the site once while online, wait a few seconds so the service worker installs, then test offline.
- **After changing code:** the browser keeps old files. In `public/sw.js` change `findit-v1` to `findit-v2`, redeploy, and refresh twice.


---

## Auto-delete after 30 days
Posts older than 30 days are hidden right away and deleted (with their photos) once a day by `/api/cleanup`, which Vercel runs by itself (see `crons` in `vercel.json`, about 2:00 AM Philippine time). To check it by hand, open `https://<your-site>/api/cleanup`. It shows how many expired posts it removed. The number of days is set in `lib/expiry.js`.

## Success stories (items returned to their owners)

- The owner of a post presses **Mark as returned** on Browse items and may add a short note (max 140 characters).
- The post leaves Browse and appears on the **Success stories** page with its photo, the note and the date. No names or contact details are shown.
- Stories are deleted automatically (with their photo) 90 days after they were marked as returned. Normal posts are still deleted after 30 days.
- The owner can remove their own story with **Remove my story**.
- Files: `api/return.js`, `api/stories.js`, `public/modules/stories.js`, `supabase-stories-update.sql` (run once in Supabase before pushing).
- Data Privacy Notice is now version 1.2.
