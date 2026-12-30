const express = require('express');
const { db } = require('./db');
const { requireAuth, requireRole, hashPassword } = require('./auth');
const notifications = require('./notifications');

const router = express.Router();
const teacher = [requireAuth, requireRole('teacher')];

function requireAdmin(req, res, next) {
  if (!req.user.is_admin) return res.status(403).json({ error: 'هذا الإجراء خاص بحساب الإدارة' });
  next();
}

router.get('/notifications', requireAuth, (req, res) => {
  res.json(notifications.listFor(req.user.id));
});

router.post('/notifications/read-all', requireAuth, (req, res) => {
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ? AND (deliver_at IS NULL OR deliver_at <= datetime('now'))`).run(req.user.id);
  res.json({ ok: true });
});

router.post('/notifications/:id/read', requireAuth, (req, res) => {
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`).run(req.params.id, req.user.id);
  res.json({ ok: true });
});

router.get('/notifications/prefs', requireAuth, (req, res) => {
  res.json(
    notifications.OPTIONAL.map((category) => ({
      category,
      label: notifications.CATEGORIES[category],
      enabled: notifications.isEnabled(req.user.id, category),
    }))
  );
});

router.put('/notifications/prefs', requireAuth, (req, res) => {
  const { category, enabled } = req.body || {};
  if (!notifications.OPTIONAL.includes(category)) return res.status(400).json({ error: 'لا يمكن تعديل هذا النوع' });
  db.prepare(
    `INSERT INTO notification_prefs (user_id, category, enabled) VALUES (?, ?, ?)
     ON CONFLICT(user_id, category) DO UPDATE SET enabled = excluded.enabled`
  ).run(req.user.id, category, enabled ? 1 : 0);
  res.json({ ok: true });
});

router.get('/push/key', requireAuth, (_req, res) => {
  res.json({ publicKey: notifications.vapidKeys().publicKey });
});

router.post('/push/subscribe', requireAuth, (req, res) => {
  const sub = req.body || {};
  if (!String(sub.endpoint || '').startsWith('https://') || !sub.keys?.p256dh || !sub.keys?.auth) {
    return res.status(400).json({ error: 'اشتراك غير صالح' });
  }
  // الجهاز الواحد يتبع آخر حساب فعّل الإشعارات عليه.
  db.prepare(
    `INSERT INTO push_subscriptions (endpoint, user_id, data) VALUES (?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, data = excluded.data`
  ).run(sub.endpoint, req.user.id, JSON.stringify(sub));
  res.json({ ok: true });
});

router.post('/push/unsubscribe', requireAuth, (req, res) => {
  db.prepare(`DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?`).run(String(req.body?.endpoint || ''), req.user.id);
  res.json({ ok: true });
});

router.get('/notification-settings', ...teacher, (_req, res) => {
  res.json(notifications.getSettings());
});

router.put('/notification-settings', ...teacher, requireAdmin, (req, res) => {
  const { send_from, send_to, reminder_time, timezone } = req.body || {};
  const isTime = (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v));
  if (![send_from, send_to, reminder_time].every(isTime) || send_from >= send_to || reminder_time < send_from || reminder_time >= send_to) {
    return res.status(400).json({ error: 'يجب أن يسبق وقت البداية وقت النهاية، وأن يقع وقت التذكير بينهما' });
  }
  try {
    new Intl.DateTimeFormat('en', { timeZone: String(timezone) });
  } catch {
    return res.status(400).json({ error: 'المنطقة الزمنية غير صحيحة' });
  }
  Object.entries({ send_from, send_to, reminder_time, timezone }).forEach(([k, v]) => notifications.writeSetting(k, v));
  // ما ينتظر الإرسال يتبع الأوقات الجديدة.
  db.prepare(`UPDATE notifications SET deliver_at = ? WHERE deliver_at > datetime('now')`).run(notifications.deliveryTime());
  res.json(notifications.getSettings());
});

// الإدارة تراسل الجميع؛ والمعلم يراسل حلقاته فقط.
function myCircles(user) {
  return user.is_admin
    ? db.prepare(`SELECT id, name FROM circles ORDER BY id`).all()
    : db.prepare(`SELECT id, name FROM circles WHERE teacher_id = ? ORDER BY id`).all(user.id);
}

router.get('/broadcast-targets', ...teacher, (req, res) => {
  const circles = myCircles(req.user);
  const students = db
    .prepare(`SELECT id, full_name, circle_id, user_id, parent_id FROM students ORDER BY full_name`)
    .all()
    .filter((s) => req.user.is_admin || circles.some((c) => c.id === s.circle_id));
  res.json({ circles, students, isAdmin: !!req.user.is_admin });
});

router.get('/broadcasts', ...teacher, (req, res) => {
  res.json(
    db
      .prepare(
        `SELECT b.*, c.name AS circle_name, s.full_name AS student_name FROM broadcasts b
         LEFT JOIN circles c ON c.id = b.circle_id LEFT JOIN students s ON s.id = b.student_id
         WHERE b.sender_id = ? ORDER BY b.id DESC LIMIT 50`
      )
      .all(req.user.id)
  );
});

router.post('/broadcasts', ...teacher, (req, res) => {
  const { audience, circle_id, student_id, send_at } = req.body || {};
  const title = String(req.body?.title || '').trim();
  const body = String(req.body?.body || '').trim();
  if (!title || !body) return res.status(400).json({ error: 'يرجى كتابة عنوان الإشعار ونصه' });

  const circles = myCircles(req.user).map((c) => c.id);
  let circleId = null;
  let studentId = null;
  if (audience === 'student' || audience === 'parent') {
    const student = db.prepare(`SELECT * FROM students WHERE id = ?`).get(Number(student_id));
    if (!student) return res.status(400).json({ error: 'يرجى اختيار الطالب' });
    if (!req.user.is_admin && !circles.includes(student.circle_id)) return res.status(403).json({ error: 'هذا الطالب ليس في حلقاتك' });
    if (!(audience === 'student' ? student.user_id : student.parent_id)) {
      return res.status(400).json({ error: audience === 'student' ? 'هذا الطالب غير مرتبط بحساب' : 'هذا الطالب غير مرتبط بحساب ولي أمر' });
    }
    studentId = student.id;
  } else if (audience === 'circle_students' || audience === 'circle_parents') {
    circleId = Number(circle_id);
    if (!circles.includes(circleId)) return res.status(403).json({ error: 'يرجى اختيار حلقة من حلقاتك' });
  } else if (audience === 'all') {
    if (!req.user.is_admin) return res.status(403).json({ error: 'الإعلانات العامة خاصة بحساب الإدارة' });
  } else {
    return res.status(400).json({ error: 'يرجى تحديد المستلمين' });
  }

  const when = send_at ? new Date(send_at) : new Date();
  if (Number.isNaN(when.getTime())) return res.status(400).json({ error: 'موعد الإرسال غير صحيح' });
  const result = db
    .prepare(`INSERT INTO broadcasts (sender_id, audience, circle_id, student_id, title, body, send_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(req.user.id, audience, circleId, studentId, title, body, notifications.sqlTime(when));
  const broadcast = db.prepare(`SELECT * FROM broadcasts WHERE id = ?`).get(Number(result.lastInsertRowid));
  const scheduled = when.getTime() > Date.now();
  const count = scheduled ? null : notifications.sendBroadcast(broadcast);
  // خارج أوقات الإرسال يُحفظ الإشعار ويصل مع بداية الفترة التالية.
  const deliverAt = notifications.deliveryTime(when);
  res.status(201).json({ id: broadcast.id, scheduled, count, deferred: deliverAt > notifications.sqlTime(when), deliverAt });
});

router.delete('/broadcasts/:id', ...teacher, (req, res) => {
  const result = db
    .prepare(`UPDATE broadcasts SET status = 'cancelled' WHERE id = ? AND sender_id = ? AND status = 'scheduled'`)
    .run(req.params.id, req.user.id);
  if (!result.changes) return res.status(404).json({ error: 'لا يوجد إشعار مجدول بهذا الرقم' });
  res.json({ ok: true });
});

router.post('/teachers', ...teacher, requireAdmin, (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!name || !email || password.length < 6) {
    return res.status(400).json({ error: 'يرجى إدخال الاسم والبريد وكلمة مرور من 6 أحرف على الأقل' });
  }
  if (db.prepare(`SELECT id FROM users WHERE LOWER(email) = ?`).get(email)) {
    return res.status(409).json({ error: 'هذا البريد الإلكتروني مسجل مسبقًا' });
  }
  db.prepare(`INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'teacher')`).run(name, email, hashPassword(password));
  res.status(201).json({ ok: true });
});

// التقرير الشهري كما صدر، لابن صاحب الحساب فقط.
router.get('/my-reports/:studentId/:month', requireAuth, (req, res) => {
  const student = db.prepare(`SELECT * FROM students WHERE id = ?`).get(Number(req.params.studentId));
  if (!student || req.user.role !== 'parent' || student.parent_id !== req.user.id) {
    return res.status(403).json({ error: 'غير مصرح بعرض هذا التقرير' });
  }
  const report = db.prepare(`SELECT * FROM issued_reports WHERE student_id = ? AND month = ?`).get(student.id, req.params.month);
  if (!report) return res.status(404).json({ error: 'لم يصدر التقرير بعد' });
  res.json({ name: student.full_name, month: report.month, values: JSON.parse(report.data) });
});

module.exports = router;
