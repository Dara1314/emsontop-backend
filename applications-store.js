import fs from 'node:fs';
import path from 'node:path';

const DATA_FILE = path.resolve(process.cwd(), 'data', 'applications.json');
let inMemoryApplications = null;

function persistToDisk(list) {
  inMemoryApplications = list;
  try {
    const dir = path.dirname(DATA_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(DATA_FILE, JSON.stringify(list, null, 2), 'utf-8');
  } catch {
    // On read-only serverless platforms, keep in-memory copy without failing
  }
}

export function loadApplications() {
  if (inMemoryApplications) {
    return inMemoryApplications;
  }

  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        inMemoryApplications = parsed;
        return inMemoryApplications;
      }
    }
  } catch {
    // Fallback to empty list if file read fails
  }

  inMemoryApplications = [];
  return inMemoryApplications;
}

export function addApplicationRecord(app) {
  const existing = loadApplications();
  const id = app?.id || `EMS-${Date.now().toString(36).toUpperCase()}`;
  const filtered = existing.filter((item) => item.id !== id);
  const record = {
    ...app,
    id,
    status: app?.status || 'NEW',
    submittedAt: app?.submittedAt || new Date().toISOString(),
  };
  const updated = [record, ...filtered];
  persistToDisk(updated);
  return record;
}

export function updateApplicationRecord(id, patch) {
  const existing = loadApplications();
  let updatedItem = null;
  const updated = existing.map((item) => {
    if (item.id === id) {
      updatedItem = { ...item, ...patch };
      return updatedItem;
    }
    return item;
  });
  if (updatedItem) {
    persistToDisk(updated);
  }
  return { updated, updatedItem };
}

export function deleteApplicationRecord(id) {
  const existing = loadApplications();
  const updated = existing.filter((item) => item.id !== id);
  persistToDisk(updated);
  return updated;
}
