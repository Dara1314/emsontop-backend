import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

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
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const CHAT_IDS = (process.env.TELEGRAM_CHAT_IDS || '')
  .split(',')
  .map((id) => id.trim())
  .filter(Boolean);

async function sendToTelegramChat(chatId, text) {
  const url = `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`;
  const postMessage = async (useMarkdown) => {
    const payload = { chat_id: chatId, text };
    if (useMarkdown) payload.parse_mode = 'Markdown';
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    return { res, data };
  };

  let { res, data } = await postMessage(true);
  // Fallback to plain text if Telegram fails to parse Markdown entities (e.g., underscores in names)
  if ((!res.ok || !data.ok) && String(data?.description || '').toLowerCase().includes('parse entities')) {
    ({ res, data } = await postMessage(false));
  }

  if (!res.ok || !data.ok) {
    throw new Error(data.description || `Telegram HTTP ${res.status}`);
  }
  return data;
}

const server = http.createServer(async (req, res) => {
  // CORS Configuration
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const urlPath = (req.url || '/').split('?')[0].replace(/\/+$/, '') || '/';

  // Health check endpoint
  if (req.method === 'GET' && (urlPath === '/' || urlPath === '/health' || urlPath === '/api/send-telegram')) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        status: 'online',
        service: 'EMS ONTOP Telegram Proxy Backend',
        botConfigured: Boolean(BOT_TOKEN),
        targetChatsCount: CHAT_IDS.length,
        timestamp: new Date().toISOString(),
      })
    );
    return;
  }

  // Send Telegram endpoint
  if (req.method === 'POST' && urlPath === '/api/send-telegram') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', async () => {
      try {
        if (!BOT_TOKEN) {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'TELEGRAM_BOT_TOKEN is not configured on server' }));
          return;
        }

        const parsed = JSON.parse(body || '{}');
        const message = parsed.message;
        if (!message) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Missing message payload' }));
          return;
        }

        const parsedChatIds = String(parsed.chatId || '')
          .split(',')
          .map((id) => id.trim())
          .filter(Boolean);
        const targets = CHAT_IDS.length > 0 ? CHAT_IDS : parsedChatIds;
        if (targets.length === 0) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'No target Telegram chat IDs configured' }));
          return;
        }

        const results = await Promise.all(
          targets.map((chatId) => sendToTelegramChat(chatId, message))
        );

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, deliveredTo: targets, count: results.length }));
      } catch (err) {
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message || 'Failed to dispatch Telegram message' }));
      }
    });
    return;
  }

  // Fallback 404
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Route not found' }));
});

server.listen(PORT, () => {
  console.log(`EMS ONTOP Backend Server running on http://localhost:${PORT}`);
});
