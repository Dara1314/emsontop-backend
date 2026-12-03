import {
  loadQuestions,
  persistQuestions,
  resetQuestions,
} from '../questions-store.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method === 'GET') {
    return res.status(200).json({ ok: true, questions: loadQuestions() });
  }

  if (req.method === 'PUT' || req.method === 'POST') {
    try {
      const body = req.body || {};
      if (body.action === 'reset') {
        return res.status(200).json({ ok: true, questions: resetQuestions() });
      }
      if (!Array.isArray(body.questions)) {
        return res.status(400).json({ error: 'Expected questions array' });
      }
      const saved = persistQuestions(body.questions);
      return res.status(200).json({ ok: true, questions: saved });
    } catch (err) {
      return res.status(400).json({ error: err.message || 'Failed to update questions' });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
