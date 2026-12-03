const http = require('http');
const fs = require('fs');
const path = require('path');

try {
  require('dotenv').config();
} catch (_err) {
  // dotenv is optional if running before npm install or with system env vars.
}

const shortenHandler = require('./api/shorten');
const redirectHandler = require('./api/redirect');
const statsHandler = require('./api/stats');
const { getStorageMode } = require('./lib/db');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function serveStaticFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Not Found');
      return;
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', contentType);
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = parsedUrl.pathname;

  req.query = Object.fromEntries(parsedUrl.searchParams.entries());

  if (pathname === '/api/shorten') {
    await shortenHandler(req, res);
    return;
  }

  if (pathname === '/api/stats') {
    await statsHandler(req, res);
    return;
  }

  if (pathname === '/api/redirect') {
    await redirectHandler(req, res);
    return;
  }

  if (pathname === '/' || pathname === '/index.html') {
    serveStaticFile(res, path.join(PUBLIC_DIR, 'index.html'));
    return;
  }

  if (pathname === '/favicon.ico') {
    res.statusCode = 204;
    res.end();
    return;
  }

  // Check if a matching static file exists in public/
  const safeRelative = path
    .normalize(pathname)
    .replace(/^(\.\.[/\\])+/, '');
  const candidateStatic = path.join(PUBLIC_DIR, safeRelative);
  if (
    candidateStatic.startsWith(PUBLIC_DIR) &&
    fs.existsSync(candidateStatic) &&
    fs.statSync(candidateStatic).isFile()
  ) {
    serveStaticFile(res, candidateStatic);
    return;
  }

  // Route single-segment short codes (e.g., /lab-demo) to redirect handler
  const singleSegmentMatch = pathname.match(/^\/([a-zA-Z0-9_-]+)$/);
  if (singleSegmentMatch) {
    req.query.code = singleSegmentMatch[1];
    await redirectHandler(req, res);
    return;
  }

  // Fallback to redirect handler so unknown paths render the styled 404 page
  req.query.code = pathname.replace(/^\/+/, '');
  await redirectHandler(req, res);
});

server.listen(PORT, () => {
  const { modeLabel } = getStorageMode();
  console.log('');
  console.log('====================================================');
  console.log('  Serverless URL Shortener & Click Analytics');
  console.log(`  Local URL : http://localhost:${PORT}`);
  console.log(`  Database  : ${modeLabel}`);
  console.log('====================================================');
  console.log('');
});
