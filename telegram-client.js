import dns from 'node:dns';
import https from 'node:https';

// Force IPv4 DNS resolution to prevent Node fetch/undici IPv6 'fetch failed' errors on cloud hosts
if (typeof dns.setDefaultResultOrder === 'function') {
  dns.setDefaultResultOrder('ipv4first');
}

export function cleanEnv(val) {
  return String(val || '')
    .trim()
    .replace(/^["']|["']$/g, '');
}

export function parseChatIds(raw) {
  return cleanEnv(raw)
    .split(',')
    .map((id) => cleanEnv(id))
    .filter(Boolean);
}

function httpsPostJson(hostname, path, payload, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const bodyStr = JSON.stringify(payload);
    const req = https.request(
      {
        hostname,
        port: 443,
        path,
        method: 'POST',
        family: 4,
        timeout: timeoutMs,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(bodyStr),
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          try {
            const data = JSON.parse(raw || '{}');
            resolve({ status: res.statusCode || 500, ok: res.statusCode >= 200 && res.statusCode < 300, data });
          } catch {
            reject(new Error(`Invalid response from Telegram (HTTP ${res.statusCode}): ${raw.slice(0, 200)}`));
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('Telegram API request timed out'));
    });

    req.on('error', (err) => {
      reject(new Error(err?.message || 'HTTPS connection to Telegram failed'));
    });

    req.write(bodyStr);
    req.end();
  });
}

export async function sendToTelegramChat(botToken, chatId, text) {
  const token = cleanEnv(botToken);
  const apiPath = `/bot${token}/sendMessage`;

  let { ok, status, data } = await httpsPostJson('api.telegram.org', apiPath, {
    chat_id: chatId,
    text,
    parse_mode: 'Markdown',
  });

  // Fallback to plain text if Telegram rejects Markdown entities (e.g. underscores in names)
  if ((!ok || !data.ok) && String(data?.description || '').toLowerCase().includes('parse entities')) {
    ({ ok, status, data } = await httpsPostJson('api.telegram.org', apiPath, {
      chat_id: chatId,
      text,
    }));
  }

  if (!ok || !data.ok) {
    throw new Error(data?.description || `Telegram HTTP ${status}`);
  }
  return data;
}

export async function dispatchToTargets(botToken, targets, message) {
  const settled = await Promise.allSettled(
    targets.map((chatId) => sendToTelegramChat(botToken, chatId, message))
  );

  const deliveredTo = [];
  const errors = [];

  settled.forEach((result, index) => {
    const chatId = targets[index];
    if (result.status === 'fulfilled') {
      deliveredTo.push(chatId);
    } else {
      errors.push(`${chatId}: ${result.reason?.message || 'Unknown error'}`);
    }
  });

  if (deliveredTo.length === 0) {
    throw new Error(errors.join(' | ') || 'Failed to deliver to all Telegram targets');
  }

  return {
    ok: true,
    deliveredTo,
    count: deliveredTo.length,
    partialErrors: errors.length > 0 ? errors : undefined,
  };
}
