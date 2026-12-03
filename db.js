const fs = require('fs');
const os = require('os');
const path = require('path');

const COLLECTION_NAME = 'links';

/**
 * In-memory fallback cache used when running in Local Demo Mode
 * (and if filesystem writes are unavailable).
 */
let memoryStore = {};

/**
 * Checks whether all required Firebase Admin environment variables are configured.
 */
function isFirestoreConfigured() {
  const projectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const privateKey = (process.env.FIREBASE_PRIVATE_KEY || '').trim();
  return Boolean(projectId && clientEmail && privateKey);
}

/**
 * Returns the active database mode and user-facing badge label.
 */
function getStorageMode() {
  if (isFirestoreConfigured()) {
    return {
      mode: 'firestore',
      modeLabel: 'Cloud Firestore Mode',
    };
  }
  return {
    mode: 'local',
    modeLabel: 'Local Demo Mode',
  };
}

/**
 * Lazily initializes and returns the Firebase Admin SDK & Firestore instance.
 */
function getFirestoreClient() {
  const admin = require('firebase-admin');
  if (!admin.apps.length) {
    const privateKey = process.env.FIREBASE_PRIVATE_KEY.trim()
      .replace(/^["']|["']$/g, '')
      .replace(/\\n/g, '\n');

    admin.initializeApp({
      credential: admin.credential.cert({
        projectId: process.env.FIREBASE_PROJECT_ID.trim(),
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL.trim(),
        privateKey,
      }),
    });
  }
  return { admin, db: admin.firestore() };
}

/**
 * Resolves a writable JSON file path for Local Demo Mode.
 * Uses ./data/links.json locally and /tmp on read-only serverless filesystems.
 */
function getLocalStorePath() {
  if (process.env.VERCEL) {
    return path.join(os.tmpdir(), 'url-shortener-links.json');
  }
  return path.join(process.cwd(), 'data', 'links.json');
}

function readLocalStore() {
  const filePath = getLocalStorePath();
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        memoryStore = parsed;
      }
    }
  } catch (_err) {
    // Fall back to existing in-memory store if disk read fails.
  }
  return memoryStore;
}

function writeLocalStore(store) {
  memoryStore = store;
  const filePath = getLocalStorePath();
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(store, null, 2), 'utf8');
  } catch (_err) {
    // In-memory store remains updated even if disk write is restricted.
  }
}

/**
 * Looks up a shortened link record by its short code.
 * @param {string} code
 * @returns {Promise<object|null>}
 */
async function getLinkByCode(code) {
  if (isFirestoreConfigured()) {
    const { db } = getFirestoreClient();
    const doc = await db.collection(COLLECTION_NAME).doc(code).get();
    return doc.exists ? doc.data() : null;
  }

  const store = readLocalStore();
  return store[code] || null;
}

/**
 * Creates a new shortened link record. Throws an Error with `err.code === 'ALREADY_EXISTS'`
 * if the short code is already taken.
 * @param {{ code: string, originalUrl: string }} params
 * @returns {Promise<object>}
 */
async function createLink({ code, originalUrl }) {
  const record = {
    code,
    originalUrl,
    clicks: 0,
    createdAt: new Date().toISOString(),
    lastClickedAt: null,
    userAgent: null,
  };

  if (isFirestoreConfigured()) {
    const { db } = getFirestoreClient();
    const docRef = db.collection(COLLECTION_NAME).doc(code);
    try {
      await docRef.create(record);
      return record;
    } catch (err) {
      // Firestore gRPC ALREADY_EXISTS error code is 6
      if (err && (err.code === 6 || /already exists/i.test(err.message || ''))) {
        const conflictError = new Error('Short code already exists.');
        conflictError.code = 'ALREADY_EXISTS';
        throw conflictError;
      }
      throw err;
    }
  }

  const store = readLocalStore();
  if (store[code]) {
    const conflictError = new Error('Short code already exists.');
    conflictError.code = 'ALREADY_EXISTS';
    throw conflictError;
  }

  store[code] = record;
  writeLocalStore(store);
  return record;
}

/**
 * Atomically increments the click counter and records lastClickedAt and userAgent.
 * @param {string} code
 * @param {string} userAgent
 * @returns {Promise<object|null>}
 */
async function recordClick(code, userAgent) {
  const now = new Date().toISOString();
  const safeAgent = (userAgent || 'Unknown').slice(0, 300);

  if (isFirestoreConfigured()) {
    const { admin, db } = getFirestoreClient();
    const docRef = db.collection(COLLECTION_NAME).doc(code);
    await docRef.update({
      clicks: admin.firestore.FieldValue.increment(1),
      lastClickedAt: now,
      userAgent: safeAgent,
    });
    const updated = await docRef.get();
    return updated.exists ? updated.data() : null;
  }

  const store = readLocalStore();
  if (!store[code]) {
    return null;
  }

  store[code] = {
    ...store[code],
    clicks: (store[code].clicks || 0) + 1,
    lastClickedAt: now,
    userAgent: safeAgent,
  };
  writeLocalStore(store);
  return store[code];
}

/**
 * Lists all shortened link records ordered newest first.
 * @returns {Promise<Array<object>>}
 */
async function listLinks() {
  if (isFirestoreConfigured()) {
    const { db } = getFirestoreClient();
    const snapshot = await db
      .collection(COLLECTION_NAME)
      .orderBy('createdAt', 'desc')
      .limit(100)
      .get();

    return snapshot.docs.map((doc) => doc.data());
  }

  const store = readLocalStore();
  return Object.values(store).sort((a, b) => {
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

module.exports = {
  getStorageMode,
  getLinkByCode,
  createLink,
  recordClick,
  listLinks,
};
