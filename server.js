const express = require('express');
const fs = require('fs');
const path = require('path');
const os = require('os');

const app = express();
const PORT = process.env.PORT || 3456;

const SESSIONS_ROOT = path.join(
  os.homedir(),
  'Library',
  'Application Support',
  'Claude',
  'local-agent-mode-sessions'
);

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Browse: list org-level directories
app.get('/api/browse', (req, res) => {
  try {
    const entries = fs.readdirSync(SESSIONS_ROOT, { withFileTypes: true });
    const orgs = entries
      .filter(e => e.isDirectory() && !e.name.startsWith('.'))
      .map(e => {
        // Count sub-directories (users)
        let userCount = 0;
        try {
          const subs = fs.readdirSync(path.join(SESSIONS_ROOT, e.name), { withFileTypes: true });
          userCount = subs.filter(s => s.isDirectory() && !s.name.startsWith('.')).length;
        } catch {}
        return { name: e.name, userCount };
      });
    res.json({ root: SESSIONS_ROOT, orgs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Browse: list user-level directories within an org
app.get('/api/browse/:orgId', (req, res) => {
  try {
    const orgDir = path.join(SESSIONS_ROOT, req.params.orgId);
    const entries = fs.readdirSync(orgDir, { withFileTypes: true });
    const users = entries
      .filter(e => e.isDirectory() && !e.name.startsWith('.'))
      .map(e => {
        // Count sessions
        let sessionCount = 0;
        try {
          const subs = fs.readdirSync(path.join(orgDir, e.name));
          sessionCount = subs.filter(s => s.startsWith('local_') && s.endsWith('.json')).length;
        } catch {}
        return { name: e.name, sessionCount };
      });
    res.json({ orgId: req.params.orgId, users });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Browse: list sessions within an org/user
app.get('/api/browse/:orgId/:userId', (req, res) => {
  try {
    const userDir = path.join(SESSIONS_ROOT, req.params.orgId, req.params.userId);
    const entries = fs.readdirSync(userDir);
    const sessionFiles = entries.filter(e => e.startsWith('local_') && e.endsWith('.json'));

    const sessions = sessionFiles.map(f => {
      const sessionId = f.replace('.json', '');
      try {
        const raw = fs.readFileSync(path.join(userDir, f), 'utf-8');
        const meta = JSON.parse(raw);
        return {
          sessionId,
          title: meta.title || null,
          processName: meta.processName || null,
          model: meta.model || null,
          createdAt: meta.createdAt || null,
          lastActivityAt: meta.lastActivityAt || null,
          isArchived: meta.isArchived || false,
        };
      } catch {
        return { sessionId, title: null, processName: null, model: null, createdAt: null, lastActivityAt: null, isArchived: false };
      }
    });

    // Sort by createdAt descending (newest first)
    sessions.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    res.json({ orgId: req.params.orgId, userId: req.params.userId, sessions });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Load full session data
app.post('/api/session', (req, res) => {
  const { folderPath } = req.body;
  if (!folderPath) {
    return res.status(400).json({ error: 'folderPath is required' });
  }

  const cleanPath = folderPath.trim();
  const auditPath = path.join(cleanPath, 'audit.jsonl');
  const metadataPath = cleanPath + '.json';

  // Read metadata
  let metadata = null;
  try {
    const metaRaw = fs.readFileSync(metadataPath, 'utf-8');
    metadata = JSON.parse(metaRaw);
  } catch (err) {
    console.error('Error reading metadata:', err.message);
  }

  // Read audit events
  let events = [];
  try {
    const auditRaw = fs.readFileSync(auditPath, 'utf-8');
    const lines = auditRaw.split('\n').filter(l => l.trim());
    events = lines.map((line, i) => {
      try {
        return JSON.parse(line);
      } catch (e) {
        console.error(`Error parsing line ${i + 1}:`, e.message);
        return null;
      }
    }).filter(Boolean);
  } catch (err) {
    return res.status(404).json({ error: `Cannot read audit.jsonl: ${err.message}` });
  }

  res.json({ metadata, events });
});

// Load session by route params (for URL-based navigation)
app.get('/api/session/:orgId/:userId/:sessionId', (req, res) => {
  const { orgId, userId, sessionId } = req.params;
  const folderPath = path.join(SESSIONS_ROOT, orgId, userId, sessionId);
  const auditPath = path.join(folderPath, 'audit.jsonl');
  const metadataPath = folderPath + '.json';

  let metadata = null;
  try {
    const metaRaw = fs.readFileSync(metadataPath, 'utf-8');
    metadata = JSON.parse(metaRaw);
  } catch (err) {
    console.error('Error reading metadata:', err.message);
  }

  let events = [];
  try {
    const auditRaw = fs.readFileSync(auditPath, 'utf-8');
    const lines = auditRaw.split('\n').filter(l => l.trim());
    events = lines.map((line, i) => {
      try {
        return JSON.parse(line);
      } catch (e) {
        console.error(`Error parsing line ${i + 1}:`, e.message);
        return null;
      }
    }).filter(Boolean);
  } catch (err) {
    return res.status(404).json({ error: `Cannot read audit.jsonl: ${err.message}` });
  }

  res.json({ metadata, events });
});

// SPA fallback - serve index.html for all non-API routes
app.get('/{*path}', (req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Not found' });
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Cowork Trace Visualizer running at http://localhost:${PORT}`);
});
