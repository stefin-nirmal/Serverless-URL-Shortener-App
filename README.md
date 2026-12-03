# LinkPulse — Serverless URL Shortener with Click Analytics

A cloud-native, dual-mode URL shortener and real-time click analytics web application built with **HTML5 + Tailwind CSS + Vanilla JS**, **Node.js Vercel Serverless Functions**, and **Firebase Firestore** (with automatic zero-config **Local Demo Mode** fallback).

---

## Project Structure

```text
├── api/
│   ├── shorten.js       # POST /api/shorten — URL validation, code generation, persistence
│   ├── redirect.js      # GET  /[code]     — Lookup, click tracking, HTTP 302 redirect / 404 page
│   └── stats.js         # GET  /api/stats  — Summary metrics & live analytics table feed
├── lib/
│   ├── db.js            # Dual-mode database adapter (Cloud Firestore <-> Local JSON/Memory)
│   └── http.js          # Shared JSON/HTML response, CORS, and URL helpers
├── public/
│   └── index.html       # Responsive single-page dashboard UI (Tailwind CSS CDN + Vanilla JS)
├── server.js            # Local Node.js server wrapping the exact serverless handlers
├── vercel.json          # Vercel URL rewrite rules routing /:code to /api/redirect
├── package.json         # Project metadata & dependencies (firebase-admin, dotenv)
└── .env.example         # Environment variable template
```

---

## Step 1: Local Quick Start (Zero Config)

You can run and demonstrate the entire application immediately without creating any cloud accounts or `.env` files.

1. **Install dependencies** (requires Node.js 18+):
   ```bash
   npm install
   ```
2. **Start the local server**:
   ```bash
   npm start
   ```
3. **Open the app in your browser**:
   Visit [http://localhost:3000](http://localhost:3000).
4. **Verify Demo Mode**:
   - The top-right status badge displays **Local Demo Mode**.
   - Links and click analytics are stored locally in `data/links.json` (with an in-memory fallback).
   - Try shortening a URL (for example `https://developer.mozilla.org` with optional alias `lab-demo`), click **Copy Link**, visit `http://localhost:3000/lab-demo`, and click **Refresh Stats** to see the click count and `lastClickedAt` timestamp update.

---

## Step 2: Connecting Firebase Firestore (Cloud Database)

Follow these steps to switch from Local Demo Mode to **Cloud Firestore Mode**:

### A. Create a Free Firestore Database (Test Mode)
1. Go to the [Firebase Console](https://console.firebase.google.com/) and sign in with your Google account.
2. Click **Add project** (or **Create a project**), enter a project name (e.g., `cloud-url-shortener`), disable Google Analytics if not needed, and click **Create project**.
3. In the left sidebar, click **Build** → **Firestore Database**.
4. Click **Create database**.
5. Choose a nearby Cloud Firestore location (e.g., `asia-south1` or `us-central1`) and click **Next**.
6. Select **Start in test mode** and click **Create**.
   > **Note:** Test Mode allows reads/writes for 30 days during development. Because our backend uses the Firebase Admin SDK (service account credentials), server-side writes continue working securely regardless of client security rules.

### B. Generate a Service Account JSON Key
1. In the Firebase Console, click the **Gear icon (⚙️)** next to **Project Overview** → **Project settings**.
2. Open the **Service accounts** tab.
3. Ensure **Node.js** is selected and click **Generate new private key** → **Generate key**.
4. A `.json` file will download to your computer. Open it in a text editor and locate these three fields:
   - `project_id`
   - `client_email`
   - `private_key`

### C. Populate `.env`
1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
   *(On Windows PowerShell: `Copy-Item .env.example .env`)*
2. Fill in the three values from your downloaded Service Account JSON:
   ```env
   FIREBASE_PROJECT_ID=your-project-id
   FIREBASE_CLIENT_EMAIL=firebase-adminsdk-xxxxx@your-project-id.iam.gserviceaccount.com
   FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nYOUR_KEY_LINES_HERE\n-----END PRIVATE KEY-----\n"
   PORT=3000
   ```
   > **Important:** Keep `FIREBASE_PRIVATE_KEY` wrapped in double quotes with `\n` newline escapes intact.
3. Restart the server (`npm start`). Refresh [http://localhost:3000](http://localhost:3000) — the badge will now display **Cloud Firestore Mode**, and created links will appear in your Firestore `links` collection.

---

## Step 3: Deploying to Vercel (Cloud Hosting)

### Option A: Deploy via Vercel CLI
1. Run the Vercel CLI from the project folder:
   ```bash
   npx vercel
   ```
2. Log in when prompted and accept the default project settings (Framework Preset: **Other**, Output Directory: default).
3. Add your Firebase environment variables to Vercel (or via Dashboard in Option B below):
   ```bash
   npx vercel env add FIREBASE_PROJECT_ID production
   npx vercel env add FIREBASE_CLIENT_EMAIL production
   npx vercel env add FIREBASE_PRIVATE_KEY production
   ```
4. Deploy to production:
   ```bash
   npx vercel --prod
   ```

### Option B: Deploy via GitHub Import
1. Push this project to a GitHub repository.
2. Go to [vercel.com/new](https://vercel.com/new), import your repository, and keep the default settings (**Other**).
3. Expand **Environment Variables** and add:
   - `FIREBASE_PROJECT_ID`
   - `FIREBASE_CLIENT_EMAIL`
   - `FIREBASE_PRIVATE_KEY`
4. Click **Deploy**.

### Testing the Live `.vercel.app` Link
1. Open your deployed URL (e.g., `https://your-project.vercel.app`).
2. Confirm the header badge says **Cloud Firestore Mode**.
3. Shorten a URL with a custom alias (e.g., `viva-test`), copy the generated `https://your-project.vercel.app/viva-test` URL, and open it in a new tab.
4. Confirm you are redirected (`HTTP 302`) to the destination URL and the click count increments in the dashboard.
5. Visit a non-existent code (e.g., `/does-not-exist`) to verify the styled **HTTP 404** error page.

---

## Step 4: Lab Viva & Architecture Summary

Use these key points during your Cloud Application Development practical viva:

1. **Serverless Request Lifecycle:**
   - Static frontend assets (`public/index.html`) are served directly from Vercel's edge CDN.
   - API requests (`/api/shorten`, `/api/stats`) invoke isolated Node.js Serverless Functions on demand.
   - Short-link visits (`GET /:code`) are intercepted by `vercel.json` rewrite rules and forwarded to `/api/redirect?code=:code`, which logs analytics before issuing the redirect.

2. **Stateless Function Execution:**
   - Each serverless function invocation is **stateless** — no reliable long-lived server RAM or persistent local disk exists across separate invocations or regions.
   - Therefore, state (shortened URLs and click counters) is externalized to **Cloud Firestore** (`lib/db.js`). In `api/redirect.js`, we `await recordClick(...)` *before* sending the HTTP response so the serverless runtime does not freeze before the database write completes.

3. **NoSQL Document Structure (`links` collection):**
   - Each short link is stored as a document in the `links` collection keyed by its `code` (enabling fast $O(1)$ direct document lookup via `db.collection('links').doc(code).get()`):
     ```json
     {
       "code": "lab-demo",
       "originalUrl": "https://firebase.google.com/docs",
       "clicks": 4,
       "createdAt": "2026-12-03T01:15:00.000Z",
       "lastClickedAt": "2026-12-03T01:18:42.120Z",
       "userAgent": "Mozilla/5.0 ..."
     }
     ```
   - Click counts are updated atomically using `FieldValue.increment(1)` to prevent race conditions under concurrent requests.

4. **HTTP `302` Redirection vs. `301`:**
   - The redirect endpoint intentionally returns **`302 Found` (Temporary Redirect)** with `Cache-Control: no-store, no-cache, must-revalidate` instead of `301 Moved Permanently`.
   - Browsers aggressively cache `301` redirects and bypass the server on repeat visits, which would break click tracking. Using `302` with `no-store` ensures every click hits `/api/redirect` and updates analytics accurately.
