const express = require('express');
const path = require('path');
require('./src/db'); // Initialize empty SQLite schema on first launch
const { startScheduler } = require('./src/notifications');
const apiRoutes = require('./src/routes');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '1mb' }));

// API routes
app.use('/api', apiRoutes);

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'halaqa-quran-app', time: new Date().toISOString() });
});

// Static assets
const publicDir = path.join(__dirname, 'public');
app.use(express.static(publicDir));

// SPA fallback
app.get('*', (_req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  startScheduler();
  console.log(`🕌 تطبيق حلقة القرآن الكريم يعمل الآن على المنفذ ${PORT}`);
});
