const crypto = require('crypto');
const { createLink, getStorageMode } = require('../lib/db');
const {
  sendJson,
  setCorsHeaders,
  getBaseUrl,
  readJsonBody,
} = require('../lib/http');

const ALPHANUMERIC =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const CODE_LENGTH = 6;
const MAX_GENERATION_ATTEMPTS = 5;

const RESERVED_CODES = new Set([
  'api',
  'shorten',
  'redirect',
  'stats',
  'index',
  'public',
  'lib',
  'health',
  'favicon',
]);

function generateShortCode() {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    code += ALPHANUMERIC[crypto.randomInt(0, ALPHANUMERIC.length)];
  }
  return code;
}

function validateTargetUrl(rawUrl) {
  if (typeof rawUrl !== 'string') {
    return { valid: false, error: 'Please provide a URL string.' };
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'Target URL is required.' };
  }

  if (!/^https?:\/\//i.test(trimmed)) {
    return {
      valid: false,
      error: 'URL must start with http:// or https://',
    };
  }

  if (trimmed.length > 2048) {
    return {
      valid: false,
      error: 'URL is too long (maximum 2048 characters).',
    };
  }

  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
      !parsed.hostname
    ) {
      return { valid: false, error: 'Please enter a valid HTTP/HTTPS URL.' };
    }
    return { valid: true, url: trimmed };
  } catch (_err) {
    return { valid: false, error: 'Please enter a valid URL.' };
  }
}

function validateCustomAlias(rawAlias) {
  if (rawAlias === undefined || rawAlias === null) {
    return { provided: false, alias: '' };
  }

  const cleaned = String(rawAlias).trim().replace(/^\/+/, '');
  if (!cleaned) {
    return { provided: false, alias: '' };
  }

  if (!/^[a-zA-Z0-9_-]{2,32}$/.test(cleaned)) {
    return {
      provided: true,
      error:
        'Custom alias must be 2-32 characters and contain only letters, numbers, hyphens, or underscores.',
    };
  }

  if (RESERVED_CODES.has(cleaned.toLowerCase())) {
    return {
      provided: true,
      error: `"${cleaned}" is a reserved route name. Please choose a different alias.`,
    };
  }

  return { provided: true, alias: cleaned };
}

module.exports = async function handler(req, res) {
  setCorsHeaders(res);

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
    return;
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    sendJson(res, 400, { error: err.message || 'Invalid JSON body.' });
    return;
  }

  const rawUrl = body.url ?? body.originalUrl;
  const urlCheck = validateTargetUrl(rawUrl);
  if (!urlCheck.valid) {
    sendJson(res, 400, { error: urlCheck.error });
    return;
  }

  const rawAlias = body.alias ?? body.customAlias;
  const aliasCheck = validateCustomAlias(rawAlias);
  if (aliasCheck.error) {
    sendJson(res, 400, { error: aliasCheck.error });
    return;
  }

  try {
    let created = null;

    if (aliasCheck.provided) {
      try {
        created = await createLink({
          code: aliasCheck.alias,
          originalUrl: urlCheck.url,
        });
      } catch (err) {
        if (err && err.code === 'ALREADY_EXISTS') {
          sendJson(res, 409, {
            error: `Custom alias "/${aliasCheck.alias}" is already in use. Please try another.`,
          });
          return;
        }
        throw err;
      }
    } else {
      for (let attempt = 0; attempt < MAX_GENERATION_ATTEMPTS; attempt += 1) {
        const candidateCode = generateShortCode();
        try {
          created = await createLink({
            code: candidateCode,
            originalUrl: urlCheck.url,
          });
          break;
        } catch (err) {
          if (err && err.code === 'ALREADY_EXISTS') {
            continue;
          }
          throw err;
        }
      }

      if (!created) {
        sendJson(res, 500, {
          error: 'Could not generate a unique short code. Please try again.',
        });
        return;
      }
    }

    const baseUrl = getBaseUrl(req);
    const shortUrl = `${baseUrl}/${created.code}`;

    sendJson(res, 201, {
      success: true,
      ...created,
      shortUrl,
      ...getStorageMode(),
    });
  } catch (err) {
    console.error('[api/shorten] Error:', err);
    sendJson(res, 500, {
      error: 'Internal server error while creating short link.',
    });
  }
};
