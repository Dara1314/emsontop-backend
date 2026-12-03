import {
  cleanEnv,
  dispatchToTargets,
  parseChatIds,
} from '../telegram-client.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const BOT_TOKEN = cleanEnv(process.env.TELEGRAM_BOT_TOKEN);
  const CHAT_IDS = parseChatIds(process.env.TELEGRAM_CHAT_IDS);

  if (req.method === 'GET') {
    return res.status(200).json({
      status: 'online',
      service: 'EMS ONTOP Telegram Proxy Serverless Backend',
      botConfigured: Boolean(BOT_TOKEN),
      targetChatsCount: CHAT_IDS.length,
      timestamp: new Date().toISOString(),
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!BOT_TOKEN) {
    return res.status(500).json({ error: 'TELEGRAM_BOT_TOKEN is not configured in Environment Variables' });
  }

  try {
    const body = req.body || {};
    const message = body.message;

    if (!message) {
      return res.status(400).json({ error: 'Missing message payload' });
    }

    const targets = CHAT_IDS.length > 0 ? CHAT_IDS : parseChatIds(body.chatId);

    if (targets.length === 0) {
      return res.status(400).json({ error: 'No target Telegram chat IDs configured' });
    }

    const result = await dispatchToTargets(BOT_TOKEN, targets, message);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(502).json({ error: err.message || 'Failed to dispatch Telegram message' });
  }
}
