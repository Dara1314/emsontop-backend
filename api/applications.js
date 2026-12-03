import {
  addApplicationRecord,
  deleteApplicationRecord,
  loadApplications,
  updateApplicationRecord,
} from '../applications-store.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method === 'GET') {
    return res.status(200).json({ ok: true, applications: loadApplications() });
  }

  try {
    const body = req.body || {};

    if (req.method === 'POST') {
      if (body.action === 'delete' && body.id) {
        const updated = deleteApplicationRecord(body.id);
        return res.status(200).json({ ok: true, applications: updated });
      }
      if (!body.application && !body.nameAndId) {
        return res.status(400).json({ error: 'Missing application payload' });
      }
      const record = addApplicationRecord(body.application || body);
      return res.status(200).json({ ok: true, application: record });
    }

    if (req.method === 'PUT' || req.method === 'PATCH') {
      const id = body.id;
      if (!id) {
        return res.status(400).json({ error: 'Missing application id' });
      }
      const patch = body.patch || {};
      if (body.status) patch.status = body.status;
      if (body.telegramStatus) patch.telegramStatus = body.telegramStatus;
      if (body.telegramError !== undefined) patch.telegramError = body.telegramError;
      const { updatedItem } = updateApplicationRecord(id, patch);
      if (!updatedItem) {
        return res.status(404).json({ error: 'Application not found' });
      }
      return res.status(200).json({ ok: true, application: updatedItem });
    }

    if (req.method === 'DELETE') {
      const id = body.id || req.query?.id;
      if (!id) {
        return res.status(400).json({ error: 'Missing application id' });
      }
      const updated = deleteApplicationRecord(id);
      return res.status(200).json({ ok: true, applications: updated });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Applications API error' });
  }
}
