async function sendToTelegramChat(botToken, chatId, text) {
  const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
  const postMessage = async (useMarkdown) => {
    const payload = { chat_id: chatId, text };
    if (useMarkdown) payload.parse_mode = 'Markdown';
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await resp.json();
    return { resp, data };
  };

  let { resp, data } = await postMessage(true);
  if ((!resp.ok || !data.ok) && String(data?.description || '').toLowerCase().includes('parse entities')) {
    ({ resp, data } = await postMessage(false));
  }

  if (!resp.ok || !data.ok) {
    throw new Error(data.description || `Telegram HTTP ${resp.status}`);
  }
  return data;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method === 'GET') {
    const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
    const CHAT_IDS = (process.env.TELEGRAM_CHAT_IDS || '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);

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

  const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
  const CHAT_IDS = (process.env.TELEGRAM_CHAT_IDS || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);

  if (!BOT_TOKEN) {
    return res.status(500).json({ error: 'TELEGRAM_BOT_TOKEN is not configured in Environment Variables' });
  }

  try {
    const body = req.body || {};
    const message = body.message;

    if (!message) {
      return res.status(400).json({ error: 'Missing message payload' });
    }

    const parsedChatIds = String(body.chatId || '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);
    const targets = CHAT_IDS.length > 0 ? CHAT_IDS : parsedChatIds;

    if (targets.length === 0) {
      return res.status(400).json({ error: 'No target Telegram chat IDs configured' });
    }

    const results = await Promise.all(
      targets.map((chatId) => sendToTelegramChat(BOT_TOKEN, chatId, message))
    );

    return res.status(200).json({ ok: true, deliveredTo: targets, count: results.length });
  } catch (err) {
    return res.status(502).json({ error: err.message || 'Failed to dispatch Telegram message' });
  }
}
