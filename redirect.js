const { getLinkByCode, recordClick } = require('../lib/db');
const { sendHtml } = require('../lib/http');

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderNotFoundHtml(code) {
  const safeCode = escapeHtml(code || 'unknown');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>404 — Short Link Not Found</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
      color: #f8fafc;
      padding: 1.5rem;
    }
    .card {
      max-width: 480px;
      width: 100%;
      background: rgba(30, 41, 59, 0.9);
      border: 1px solid rgba(148, 163, 184, 0.2);
      border-radius: 1rem;
      padding: 2.25rem;
      text-align: center;
      box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.45);
    }
    .badge {
      display: inline-block;
      font-size: 0.75rem;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #fda4af;
      background: rgba(244, 63, 94, 0.15);
      border: 1px solid rgba(244, 63, 94, 0.35);
      padding: 0.35rem 0.85rem;
      border-radius: 9999px;
      margin-bottom: 1.25rem;
    }
    h1 {
      font-size: 1.75rem;
      font-weight: 700;
      margin-bottom: 0.75rem;
      color: #ffffff;
    }
    p {
      font-size: 0.975rem;
      line-height: 1.6;
      color: #cbd5e1;
      margin-bottom: 1.5rem;
    }
    code {
      background: rgba(15, 23, 42, 0.8);
      color: #38bdf8;
      padding: 0.15rem 0.45rem;
      border-radius: 0.375rem;
      font-size: 0.9em;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      background: #6366f1;
      color: #ffffff;
      text-decoration: none;
      font-weight: 600;
      font-size: 0.95rem;
      padding: 0.75rem 1.4rem;
      border-radius: 0.65rem;
      transition: background 0.15s ease;
    }
    .btn:hover { background: #4f46e5; }
  </style>
</head>
<body>
  <main class="card">
    <div class="badge">HTTP 404 &bull; Not Found</div>
    <h1>Short link does not exist</h1>
    <p>
      We couldn't find any destination URL registered for
      <code>/${safeCode}</code>. It may have been mistyped or created in a different storage mode.
    </p>
    <a class="btn" href="/">&larr; Back to URL Shortener</a>
  </main>
</body>
</html>`;
}

function extractCode(req) {
  if (req.query && req.query.code) {
    return String(req.query.code).trim();
  }

  try {
    const parsedUrl = new URL(req.url, 'http://localhost');
    const queryCode = parsedUrl.searchParams.get('code');
    if (queryCode) {
      return queryCode.trim();
    }
    const cleanPath = parsedUrl.pathname.replace(/^\/+|\/+$/g, '');
    if (cleanPath && !cleanPath.startsWith('api/')) {
      return cleanPath;
    }
  } catch (_err) {
    // Ignore URL parse issues and fall through to 404.
  }

  return '';
}

module.exports = async function handler(req, res) {
  const code = extractCode(req);

  if (!code || !/^[a-zA-Z0-9_-]+$/.test(code)) {
    sendHtml(res, 404, renderNotFoundHtml(code));
    return;
  }

  try {
    const link = await getLinkByCode(code);
    if (!link || !link.originalUrl) {
      sendHtml(res, 404, renderNotFoundHtml(code));
      return;
    }

    const userAgent = req.headers['user-agent'] || 'Unknown';
    await recordClick(code, userAgent);

    res.statusCode = 302;
    res.setHeader('Location', link.originalUrl);
    res.setHeader(
      'Cache-Control',
      'no-store, no-cache, must-revalidate, proxy-revalidate'
    );
    res.end();
  } catch (err) {
    console.error('[api/redirect] Error:', err);
    sendHtml(
      res,
      500,
      '<!DOCTYPE html><html><body style="font-family:sans-serif;padding:2rem;"><h1>500 — Redirect Error</h1><p>An unexpected error occurred while resolving this short link.</p><a href="/">Return home</a></body></html>'
    );
  }
};
