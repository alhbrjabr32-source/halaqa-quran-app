const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'halaqa.db');
const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('teacher', 'student', 'parent')),
      phone TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS circles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      level TEXT NOT NULL DEFAULT 'متوسط',
      teacher_id INTEGER NOT NULL,
      schedule_days TEXT DEFAULT 'الأحد، الثلاثاء، الخميس',
      schedule_time TEXT DEFAULT 'بعد العصر (4:00 - 5:30 م)',
      room TEXT DEFAULT 'القاعة الرئيسية',
      description TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      parent_id INTEGER,
      circle_id INTEGER,
      full_name TEXT NOT NULL,
      age INTEGER DEFAULT 12,
      level TEXT NOT NULL DEFAULT 'مبتدئ',
      guardian_name TEXT DEFAULT '',
      guardian_phone TEXT DEFAULT '',
      total_juz_memorized REAL DEFAULT 0,
      current_surah TEXT DEFAULT 'سورة النبأ',
      current_ayah INTEGER DEFAULT 1,
      points INTEGER DEFAULT 0,
      notes TEXT DEFAULT '',
      joined_at TEXT NOT NULL DEFAULT (date('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (parent_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (circle_id) REFERENCES circles(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      circle_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('present', 'absent', 'late', 'excused')),
      note TEXT DEFAULT '',
      recorded_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(student_id, date),
      FOREIGN KEY (circle_id) REFERENCES circles(id) ON DELETE CASCADE,
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
      FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS recitations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      circle_id INTEGER,
      date TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('hifz', 'revision_near', 'revision_far', 'tilawah')),
      surah_number INTEGER NOT NULL,
      surah_name TEXT NOT NULL,
      ayah_from INTEGER NOT NULL,
      ayah_to INTEGER NOT NULL,
      grade TEXT NOT NULL CHECK(grade IN ('excellent', 'very_good', 'good', 'needs_review')),
      score INTEGER NOT NULL DEFAULT 95,
      mistakes_count INTEGER NOT NULL DEFAULT 0,
      hesitations_count INTEGER NOT NULL DEFAULT 0,
      notes TEXT DEFAULT '',
      recorded_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
      FOREIGN KEY (circle_id) REFERENCES circles(id) ON DELETE SET NULL,
      FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('hifz', 'revision', 'tilawah')),
      surah_from TEXT NOT NULL,
      surah_to TEXT NOT NULL,
      daily_target TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      progress_percent INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK(status IN ('active', 'completed', 'paused')) DEFAULT 'active',
      notes TEXT DEFAULT '',
      created_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS exams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      circle_id INTEGER,
      title TEXT NOT NULL,
      scope TEXT NOT NULL,
      exam_date TEXT NOT NULL,
      exam_time TEXT DEFAULT '4:30 م',
      max_score INTEGER NOT NULL DEFAULT 100,
      status TEXT NOT NULL CHECK(status IN ('scheduled', 'completed')) DEFAULT 'scheduled',
      notes TEXT DEFAULT '',
      created_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (circle_id) REFERENCES circles(id) ON DELETE SET NULL,
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS exam_results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      score REAL NOT NULL,
      grade TEXT NOT NULL,
      feedback TEXT DEFAULT '',
      recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(exam_id, student_id),
      FOREIGN KEY (exam_id) REFERENCES exams(id) ON DELETE CASCADE,
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS certificates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      reason TEXT NOT NULL,
      surah_or_juz TEXT DEFAULT '',
      issued_date TEXT NOT NULL,
      issued_by INTEGER,
      teacher_name TEXT DEFAULT '',
      circle_name TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
      FOREIGN KEY (issued_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS monthly_reports (
      circle_id INTEGER NOT NULL,
      month TEXT NOT NULL,
      data TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (circle_id, month),
      FOREIGN KEY (circle_id) REFERENCES circles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_id INTEGER NOT NULL,
      recipient_id INTEGER NOT NULL,
      student_id INTEGER,
      subject TEXT DEFAULT 'رسالة جديدة',
      body TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'admin',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS schedule_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL CHECK(kind IN ('lesson', 'activity')),
      circle_id INTEGER,
      title TEXT NOT NULL,
      date TEXT NOT NULL,
      place TEXT NOT NULL DEFAULT '',
      target_count INTEGER,
      participants_count INTEGER,
      status TEXT NOT NULL CHECK(status IN ('planned', 'done', 'postponed', 'cancelled')) DEFAULT 'planned',
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (circle_id) REFERENCES circles(id) ON DELETE CASCADE
    );
  `);

  // أعمدة أضيفت لاحقاً: قواعد البيانات القائمة تحتفظ بسجلاتها كما هي.
  const addColumns = (table, definitions) => {
    const existing = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    Object.entries(definitions)
      .filter(([name]) => !existing.includes(name))
      .forEach(([name, type]) => db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`));
  };
  addColumns('exam_results', { hifz: 'REAL', tilawah: 'REAL', ahkam: 'REAL', discipline: 'REAL', approved: 'INTEGER NOT NULL DEFAULT 1' });
  addColumns('users', { is_admin: 'INTEGER NOT NULL DEFAULT 0' });
  addColumns('recitations', { completion: 'TEXT' });
  addColumns('notifications', {
    student_id: 'INTEGER REFERENCES students(id) ON DELETE CASCADE',
    audience: "TEXT NOT NULL DEFAULT 'user'",
    tone: "TEXT NOT NULL DEFAULT 'info'",
    event_date: 'TEXT',
    dedupe_key: 'TEXT',
    ref: 'TEXT',
    deliver_at: 'TEXT', // فارغ للإشعارات القديمة، فلا تُعاد إلى الهاتف.
    pushed: 'INTEGER NOT NULL DEFAULT 0',
    shortfall: 'INTEGER NOT NULL DEFAULT 0',
  });

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS notifications_dedupe ON notifications(user_id, dedupe_key);

    CREATE TABLE IF NOT EXISTS daily_misses (
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('hifz', 'revision')),
      PRIMARY KEY (student_id, date, kind)
    );
    CREATE TABLE IF NOT EXISTS notification_prefs (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      enabled INTEGER NOT NULL,
      PRIMARY KEY (user_id, category)
    );
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      endpoint TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      data TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS broadcasts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      audience TEXT NOT NULL,
      circle_id INTEGER REFERENCES circles(id) ON DELETE CASCADE,
      student_id INTEGER REFERENCES students(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      send_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled', 'sent', 'cancelled')),
      recipient_count INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS issued_reports (
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      month TEXT NOT NULL,
      data TEXT NOT NULL,
      issued_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (student_id, month)
    );
  `);

  // تصنيفات الإشعارات القديمة.
  db.exec(`
    UPDATE notifications SET category = CASE category
      WHEN 'recitation' THEN 'hifz' WHEN 'plan' THEN 'hifz' WHEN 'certificate' THEN 'motivation'
      ELSE 'admin' END
    WHERE category IN ('recitation', 'plan', 'certificate', 'message', 'general')
  `);

  // أول حساب معلم هو حساب الإدارة.
  db.exec(`
    UPDATE users SET is_admin = 1
    WHERE id = (SELECT MIN(id) FROM users WHERE role = 'teacher')
      AND NOT EXISTS (SELECT 1 FROM users WHERE is_admin = 1)
  `);
}

initSchema();

module.exports = {
  db,
  DB_PATH,
};
