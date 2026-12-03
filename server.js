import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {
  loadQuestions,
  persistQuestions,
  resetQuestions,
} from './questions-store.js';
import {
  addApplicationRecord,
  deleteApplicationRecord,
  loadApplications,
  updateApplicationRecord,
} from './applications-store.js';
import {
  cleanEnv,
  dispatchToTargets,
  parseChatIds,
} from './telegram-client.js';

// Load .env manually without external dependencies
const envPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf-8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    const val = trimmed.slice(idx + 1).trim();
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

const PORT = Number(process.env.PORT || 3001);
const BOT_TOKEN = cleanEnv(process.env.TELEGRAM_BOT_TOKEN);
const CHAT_IDS = parseChatIds(process.env.TELEGRAM_CHAT_IDS);

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(body || '{}'));
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

const server = http.createServer(async (req, res) => {
  // CORS Configuration
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const urlPath = (req.url || '/').split('?')[0].replace(/\/+$/, '') || '/';

  // Health check endpoint
  if (req.method === 'GET' && (urlPath === '/' || urlPath === '/health' || urlPath === '/api/send-telegram')) {
    return sendJson(res, 200, {
      status: 'online',
      service: 'EMS ONTOP Telegram Proxy Backend',
      botConfigured: Boolean(BOT_TOKEN),
      targetChatsCount: CHAT_IDS.length,
      questionsCount: loadQuestions().length,
      applicationsCount: loadApplications().length,
      timestamp: new Date().toISOString(),
    });
  }

  // Get shared interview questions
  if (req.method === 'GET' && urlPath === '/api/questions') {
    const questions = loadQuestions();
    return sendJson(res, 200, { ok: true, questions });
  }

  // Update shared interview questions (supports PUT or POST)
  if ((req.method === 'PUT' || req.method === 'POST') && urlPath === '/api/questions') {
    try {
      const parsed = await readJsonBody(req);
      if (!Array.isArray(parsed.questions)) {
        return sendJson(res, 400, { error: 'Expected questions array' });
      }
      const saved = persistQuestions(parsed.questions);
      return sendJson(res, 200, { ok: true, questions: saved });
    } catch (err) {
      return sendJson(res, 400, { error: err.message || 'Failed to update questions' });
    }
  }

  // Reset shared interview questions to defaults
  if (req.method === 'POST' && urlPath === '/api/questions/reset') {
    try {
      const defaults = resetQuestions();
      return sendJson(res, 200, { ok: true, questions: defaults });
    } catch (err) {
      return sendJson(res, 500, { error: err.message || 'Failed to reset questions' });
    }
  }

  // Applications endpoints (GET, POST, PUT/PATCH, DELETE)
  if (req.method === 'GET' && urlPath === '/api/applications') {
    return sendJson(res, 200, { ok: true, applications: loadApplications() });
  }

  if (req.method === 'POST' && urlPath === '/api/applications') {
    try {
      const parsed = await readJsonBody(req);
      if (parsed.action === 'delete' && parsed.id) {
        const updated = deleteApplicationRecord(parsed.id);
        return sendJson(res, 200, { ok: true, applications: updated });
      }
      const payload = parsed.application || parsed;
      if (!payload?.nameAndId) {
        return sendJson(res, 400, { error: 'Missing application payload' });
      }
      const record = addApplicationRecord(payload);
      return sendJson(res, 200, { ok: true, application: record });
    } catch (err) {
      return sendJson(res, 400, { error: err.message || 'Failed to save application' });
    }
  }

  if ((req.method === 'PUT' || req.method === 'PATCH') && urlPath.startsWith('/api/applications')) {
    try {
      const parsed = await readJsonBody(req);
      const pathId = urlPath.replace('/api/applications', '').replace(/^\/+/, '');
      const id = parsed.id || pathId;
      if (!id) {
        return sendJson(res, 400, { error: 'Missing application id' });
      }
      const patch = parsed.patch || {};
      if (parsed.status) patch.status = parsed.status;
      if (parsed.telegramStatus) patch.telegramStatus = parsed.telegramStatus;
      if (parsed.telegramError !== undefined) patch.telegramError = parsed.telegramError;
      const { updatedItem } = updateApplicationRecord(id, patch);
      if (!updatedItem) {
        return sendJson(res, 404, { error: 'Application not found' });
      }
      return sendJson(res, 200, { ok: true, application: updatedItem });
    } catch (err) {
      return sendJson(res, 400, { error: err.message || 'Failed to update application' });
    }
  }

  if (req.method === 'DELETE' && urlPath.startsWith('/api/applications')) {
    try {
      const pathId = urlPath.replace('/api/applications', '').replace(/^\/+/, '');
      const parsed = await readJsonBody(req).catch(() => ({}));
      const id = parsed.id || pathId;
      if (!id) {
        return sendJson(res, 400, { error: 'Missing application id' });
      }
      const updated = deleteApplicationRecord(id);
      return sendJson(res, 200, { ok: true, applications: updated });
    } catch (err) {
      return sendJson(res, 400, { error: err.message || 'Failed to delete application' });
    }
  }

  // Send Telegram endpoint
  if (req.method === 'POST' && urlPath === '/api/send-telegram') {
    try {
      if (!BOT_TOKEN) {
        return sendJson(res, 500, { error: 'TELEGRAM_BOT_TOKEN is not configured on server' });
      }

      const parsed = await readJsonBody(req);
      const message = parsed.message;
      if (!message) {
        return sendJson(res, 400, { error: 'Missing message payload' });
      }

      const parsedChatIds = parseChatIds(parsed.chatId);
      const targets = CHAT_IDS.length > 0 ? CHAT_IDS : parsedChatIds;
      if (targets.length === 0) {
        return sendJson(res, 400, { error: 'No target Telegram chat IDs configured' });
      }

      const result = await dispatchToTargets(BOT_TOKEN, targets, message);
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, 502, { error: err.message || 'Failed to dispatch Telegram message' });
    }
  }

  // Fallback 404
  return sendJson(res, 404, { error: 'Route not found' });
});

server.listen(PORT, () => {
  console.log(`EMS ONTOP Backend Server running on http://localhost:${PORT}`);
});
