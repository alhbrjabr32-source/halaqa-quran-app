const express = require('express');
const path = require('path');
const { seedDatabase } = require('./src/seed');
const apiRoutes = require('./src/routes');

// Initialize & seed SQLite database on first launch
const seeded = seedDatabase();
if (seeded) {
  console.log('✓ تم تهيئة قاعدة البيانات SQLite وإضافة البيانات التجريبية بنجاح.');
}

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
  console.log(`🕌 تطبيق حلقة القرآن الكريم يعمل الآن على المنفذ ${PORT}`);
});
