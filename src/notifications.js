// منطق الإشعارات: كل إشعار يُبنى من سجل فعلي أدخله المعلم أو من رسالة أرسلها بنفسه.
const webpush = require('web-push');
const { db } = require('./db');

const CATEGORIES = {
  attendance: 'الحضور',
  hifz: 'الحفظ والتسميع',
  revision: 'المراجعة',
  motivation: 'التحفيز',
  exam: 'الاختبارات',
  activity: 'الدروس والأنشطة',
  admin: 'الإدارية',
};
// لا يمكن تعطيل الحضور ولا رسائل الإدارة.
const OPTIONAL = ['hifz', 'revision', 'motivation', 'exam', 'activity'];

const DEFAULT_SETTINGS = { send_from: '07:00', send_to: '21:00', reminder_time: '19:00', timezone: 'Asia/Riyadh' };

function readSetting(key) {
  return db.prepare(`SELECT value FROM settings WHERE key = ?`).get(key)?.value;
}

function writeSetting(key, value) {
  db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(key, value);
}

function getSettings() {
  return Object.fromEntries(Object.entries(DEFAULT_SETTINGS).map(([k, v]) => [k, readSetting(k) || v]));
}

const sqlTime = (date) => date.toISOString().slice(0, 19).replace('T', ' ');
const toMinutes = (hm) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));

function localNow(now = new Date(), timeZone = getSettings().timezone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(now).map((p) => [p.type, p.value])
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

function addDays(date, days) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function inWindow(time, settings) {
  return time >= settings.send_from && time < settings.send_to;
}

// أقرب وقت مسموح بالإرسال (UTC).
function deliveryTime(now = new Date()) {
  const settings = getSettings();
  const { time } = localNow(now, settings.timezone);
  if (inWindow(time, settings)) return sqlTime(now);
  const wait = (toMinutes(settings.send_from) - toMinutes(time) + 1440) % 1440;
  const at = new Date(now.getTime() + wait * 60000);
  at.setUTCSeconds(0, 0);
  return sqlTime(at);
}

function isEnabled(userId, category) {
  if (!OPTIONAL.includes(category)) return true;
  const row = db.prepare(`SELECT enabled FROM notification_prefs WHERE user_id = ? AND category = ?`).get(userId, category);
  return row ? !!row.enabled : true;
}

// المفتاح `key` يمنع التكرار: الحالة نفسها لا تُرسل مرتين، وتصحيحها يحدّث الإشعار ذاته.
function notify({ userId, studentId = null, audience = 'user', category = 'admin', tone = 'info', title, body, eventDate, key = null, ref = null, shortfall = false }) {
  if (!userId || !isEnabled(userId, category)) return false;
  const date = eventDate || localNow().date;
  const existing = key
    ? db.prepare(`SELECT id, title, body FROM notifications WHERE user_id = ? AND dedupe_key = ?`).get(userId, key)
    : null;
  if (existing) {
    if (existing.title === title && existing.body === body) return false;
    db.prepare(
      `UPDATE notifications SET title = ?, body = ?, category = ?, tone = ?, event_date = ?, shortfall = ?,
         is_read = 0, pushed = 0, deliver_at = ?, created_at = datetime('now') WHERE id = ?`
    ).run(title, body, category, tone, date, shortfall ? 1 : 0, deliveryTime(), existing.id);
  } else {
    db.prepare(
      `INSERT INTO notifications (user_id, student_id, audience, category, tone, title, body, event_date, dedupe_key, ref, shortfall, deliver_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(userId, studentId, audience, category, tone, title, body, date, key, ref, shortfall ? 1 : 0, deliveryTime());
  }
  schedulePush();
  return true;
}

function getStudent(id) {
  return db.prepare(`SELECT * FROM students WHERE id = ?`).get(Number(id));
}

// `parent` و`student` نسختان مستقلتان من الإشعار، لكل منهما نصها.
function forStudent(studentId, { parent, student, ...common }) {
  const row = getStudent(studentId);
  if (!row) return;
  if (parent) notify({ ...common, ...parent, userId: row.parent_id, studentId: row.id, audience: 'parent' });
  if (student) notify({ ...common, ...student, userId: row.user_id, studentId: row.id, audience: 'student' });
}

function removeByKey(...keys) {
  keys.forEach((key) => db.prepare(`DELETE FROM notifications WHERE dedupe_key = ?`).run(key));
}

function removeByRef(ref) {
  db.prepare(`DELETE FROM notifications WHERE ref = ?`).run(ref);
}

function attendanceStatus(studentId, date) {
  return db.prepare(`SELECT status FROM attendance WHERE student_id = ? AND date = ?`).get(studentId, date)?.status;
}

function removeShortfalls(studentId, date) {
  db.prepare(`DELETE FROM notifications WHERE student_id = ? AND event_date = ? AND shortfall = 1`).run(studentId, date);
}

// ---------- الحضور ----------
const ATTENDANCE = {
  present: { tone: 'success', title: (today) => (today ? 'حضر ابنك اليوم إلى الحلقة.' : 'تم تسجيل حضور ابنك إلى الحلقة.') },
  absent: { tone: 'danger', title: (today) => (today ? 'نحيطك علماً بأن ابنك غائب اليوم.' : 'نحيطك علماً بتسجيل غياب ابنك.') },
  late: { tone: 'warning', title: () => 'حضر ابنك متأخراً عن موعد الحلقة.' },
  excused: { tone: 'info', title: (today) => (today ? 'تم تسجيل استئذان ابنك اليوم.' : 'تم تسجيل استئذان ابنك.') },
};

function attendanceRecorded(studentId, date, status, note = '') {
  const info = ATTENDANCE[status];
  if (!info) return;
  if (status === 'excused' || status === 'absent') removeShortfalls(studentId, date);
  forStudent(studentId, {
    category: 'attendance', eventDate: date, key: `att:${studentId}:${date}`,
    parent: { tone: info.tone, title: info.title(date === localNow().date), body: note || '' },
  });

  // كل خمسة أيام حضور متتالية.
  const history = db
    .prepare(`SELECT status FROM attendance WHERE student_id = ? AND date <= ? ORDER BY date DESC`)
    .all(studentId, date);
  let streak = 0;
  while (history[streak]?.status === 'present') streak += 1;
  if (streak && streak % 5 === 0) {
    forStudent(studentId, {
      category: 'motivation', eventDate: date, key: `streak:${studentId}:${date}`,
      student: { tone: 'success', title: 'حافظت على انتظامك في الحضور، بارك الله فيك.', body: `${streak} أيام حضور متتالية.` },
    });
  } else {
    removeByKey(`streak:${studentId}:${date}`);
  }
}

// ---------- التسميع والمراجعة ----------
const kindOf = (type) => (type.startsWith('revision') ? 'revision' : 'hifz');
const GRADES = { excellent: 'ممتاز', very_good: 'جيد جداً', good: 'جيد', needs_review: 'يحتاج إعادة' };

function recitationMessages(rec) {
  if (rec.type === 'tilawah') {
    return {
      parent: { tone: 'info', title: 'تم تسجيل تلاوة ابنك.' },
      student: { tone: 'success', title: 'أحسنت، تم تسجيل تلاوتك.' },
    };
  }
  const partial = rec.completion === 'partial';
  if (kindOf(rec.type) === 'hifz') {
    if (partial) {
      return {
        parent: { tone: 'warning', title: 'لم يكتمل تسميع المقدار المحدد لابنك.', shortfall: true },
        student: { tone: 'warning', title: 'لديك مقدار متبقٍ من خطتك اليومية.', shortfall: true },
      };
    }
    return {
      parent: { tone: 'success', title: 'أحسنت! لقد أتم ابنك تسميع المقدار اليومي.' },
      student: {
        tone: 'success',
        title: rec.grade === 'excellent' ? 'بارك الله فيك، أنجزت وردك اليوم بنجاح.' : 'أحسنت! لقد سمّعت مقدارك اليومي، استمر.',
      },
    };
  }
  if (partial) {
    return {
      parent: { tone: 'warning', title: 'لم تكتمل مراجعة ابنك اليوم.', shortfall: true },
      student: { tone: 'warning', title: 'لم تُكمل مراجعتك اليومية، فلا تنسَ مراجعة محفوظك.', shortfall: true },
    };
  }
  if (rec.grade === 'needs_review') {
    return {
      parent: { tone: 'warning', title: 'يحتاج ابنك إلى مزيد من الاهتمام بالمراجعة.' },
      student: { tone: 'warning', title: 'راجع ملاحظات المعلم، فمحفوظك يحتاج إلى مزيد من المراجعة.' },
    };
  }
  return {
    parent: { tone: 'success', title: 'أتم ابنك المراجعة اليومية بنجاح.' },
    student: { tone: 'success', title: 'ممتاز! لقد أتممت مراجعتك اليومية.' },
  };
}

const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const weekdayOf = (date) => new Date(`${date}T12:00:00Z`).getUTCDay();
const normalizeDays = (text) => String(text || '').replace(/[إأ]/g, 'ا');

function circleDays(circleId) {
  const days = normalizeDays(db.prepare(`SELECT schedule_days FROM circles WHERE id = ?`).get(circleId)?.schedule_days);
  return WEEKDAYS.map((name, i) => (days.includes(normalizeDays(name)) ? i : -1)).filter((i) => i >= 0);
}

function recitationRecorded(rec) {
  const { student_id: studentId, date } = rec;
  const kind = kindOf(rec.type);
  const key = rec.type === 'tilawah' ? `rec:tilawah:${studentId}:${date}` : `rec:${kind}:${studentId}:${date}`;
  if (rec.type !== 'tilawah') {
    db.prepare(`DELETE FROM daily_misses WHERE student_id = ? AND date = ? AND kind = ?`).run(studentId, date, kind);
    removeByKey(`remind:${kind}:${studentId}:${date}`);
  }
  const messages = recitationMessages(rec);
  const excused = attendanceStatus(studentId, date) === 'excused';
  const detail = `${rec.surah_name} (${rec.ayah_from}-${rec.ayah_to}) — التقدير: ${GRADES[rec.grade]} (${rec.score}%)${rec.notes ? ` — ملاحظة المعلم: ${rec.notes}` : ''}`;
  if (excused && messages.parent.shortfall) removeByKey(key);
  else {
    forStudent(studentId, {
      category: kind, eventDate: date, key,
      parent: { ...messages.parent, body: detail },
      student: { ...messages.student, body: detail },
    });
  }

  if (rec.completion === 'partial') return;
  const student = getStudent(studentId);

  if (rec.type === 'hifz' && rec.grade === 'excellent') {
    forStudent(studentId, {
      category: 'motivation', eventDate: date, key: `progress:${studentId}:${date}`,
      parent: { tone: 'success', title: 'حقق ابنك تقدماً جيداً في الحفظ.', body: detail },
      student: { tone: 'success', title: 'حققت تقدماً في حفظك، أحسنت.', body: detail },
    });
  }

  if (kind === 'revision') {
    const scores = db
      .prepare(`SELECT score FROM recitations WHERE student_id = ? AND type LIKE 'revision%' AND date <= ? ORDER BY date DESC, id DESC LIMIT 6`)
      .all(studentId, date)
      .map((r) => r.score);
    const avg = (list) => list.reduce((a, b) => a + b, 0) / list.length;
    if (scores.length === 6 && avg(scores.slice(0, 3)) - avg(scores.slice(3)) >= 5) {
      forStudent(studentId, {
        category: 'revision', eventDate: date, key: `improve:${studentId}:${date}`,
        parent: { tone: 'success', title: 'تحسن مستوى ابنك في مراجعة المحفوظات.', body: 'متوسط آخر ثلاث مراجعات أعلى من الثلاث التي قبلها.' },
        student: { tone: 'success', title: 'تقدم رائع، مستواك في المراجعة يتحسن.', body: 'متوسط آخر ثلاث مراجعات أعلى من الثلاث التي قبلها.' },
      });
    }
  }

  // الهدف الأسبوعي: المقدار اليومي مكتمل بعدد أيام الحلقة في الأسبوع (من الأحد إلى السبت).
  if (rec.type === 'hifz' && rec.completion === 'complete') {
    const target = circleDays(student.circle_id).length;
    const start = addDays(date, -weekdayOf(date));
    const done = db
      .prepare(`SELECT COUNT(DISTINCT date) AS cnt FROM recitations WHERE student_id = ? AND type = 'hifz' AND completion = 'complete' AND date BETWEEN ? AND ?`)
      .get(studentId, start, addDays(start, 6)).cnt;
    if (target >= 2 && done >= target) {
      forStudent(studentId, {
        category: 'motivation', eventDate: date, key: `week:${studentId}:${start}`,
        student: { tone: 'success', title: 'نبارك لك إكمال هدفك الأسبوعي.', body: `لقد أتممت المقدار المحدد لك لهذا الأسبوع (${done} من ${target} أيام).` },
      });
    }
  }
}

function recitationMissed(studentId, date, kind) {
  db.prepare(`INSERT OR IGNORE INTO daily_misses (student_id, date, kind) VALUES (?, ?, ?)`).run(studentId, date, kind);
  removeByKey(`remind:${kind}:${studentId}:${date}`);
  if (attendanceStatus(studentId, date) === 'excused') return false;
  const messages = kind === 'hifz'
    ? {
        parent: { title: date === localNow().date ? 'لم يتمكن ابنك من تسميع المقدار اليوم.' : 'لم يتمكن ابنك من تسميع المقدار.' },
        student: { title: 'لم تحقق هدفك اليوم، حاول تنظيم وقتك غداً.' },
      }
    : {
        parent: { title: date === localNow().date ? 'لم يتم تسجيل مراجعة ابنك اليوم.' : 'لم يتم تسجيل مراجعة لابنك.' },
        student: { title: 'لم تُكمل مراجعتك اليومية، فلا تنسَ مراجعة محفوظك.' },
      };
  forStudent(studentId, {
    category: kind, eventDate: date, key: `rec:${kind}:${studentId}:${date}`, shortfall: true, tone: 'warning', body: '', ...messages,
  });
  return true;
}

function recitationDeleted(rec) {
  const { student_id: studentId, date } = rec;
  const kind = kindOf(rec.type);
  const name = rec.type === 'tilawah' ? 'tilawah' : kind;
  removeByKey(`rec:${name}:${studentId}:${date}`, `progress:${studentId}:${date}`, `improve:${studentId}:${date}`);
  if (rec.type === 'hifz') removeByKey(`week:${studentId}:${addDays(date, -weekdayOf(date))}`);
  const remaining = db
    .prepare(`SELECT * FROM recitations WHERE student_id = ? AND date = ? ORDER BY id`)
    .all(studentId, date)
    .filter((r) => (r.type === 'tilawah' ? 'tilawah' : kindOf(r.type)) === name);
  if (remaining.length) recitationRecorded(remaining[remaining.length - 1]);
}

// ---------- الخطط والشهادات ----------
function planCreated(plan) {
  const body = `${plan.title} (${plan.surah_from} إلى ${plan.surah_to}) — الهدف اليومي: ${plan.daily_target}`;
  forStudent(plan.student_id, {
    category: plan.type === 'revision' ? 'revision' : 'hifz', key: `plan:${plan.id}:new`, ref: `plan:${plan.id}`, body,
    parent: { title: 'تمت إضافة خطة جديدة لابنكم.' },
    student: { title: 'لديك خطة جديدة، نسأل الله لك التوفيق.' },
  });
}

function planProgressed(plan, previous) {
  const pct = plan.progress_percent;
  if (pct < 100) removeByKey(`plan:${plan.id}:done`);
  if (pct <= previous) return;
  const { date } = localNow();
  const body = `${plan.title} — نسبة الإنجاز ${pct}%`;
  const common = { eventDate: date, ref: `plan:${plan.id}`, tone: 'success', body };
  if (pct >= 100) {
    const monthly = (new Date(plan.end_date) - new Date(plan.start_date)) / 86400000 >= 25;
    forStudent(plan.student_id, {
      ...common, category: 'motivation', key: `plan:${plan.id}:done`,
      parent: { title: 'أتم ابنك المقدار المحدد له في خطة الحفظ.' },
      student: { title: monthly ? 'أكملت هدفك الشهري، مبارك لك هذا الإنجاز.' : 'إنجاز جديد يُضاف إلى سجل تقدمك.' },
    });
  } else {
    forStudent(plan.student_id, {
      ...common, category: 'motivation', key: `plan:${plan.id}:progress:${date}`,
      parent: { title: 'حقق ابنك تقدماً جيداً في الحفظ.' },
      student: { title: pct >= 80 ? 'اقتربت من إكمال خطتك، واصل الاجتهاد.' : 'تقدم رائع، أنت تسير وفق خطتك.' },
    });
  }
}

function certificateIssued(cert) {
  forStudent(cert.student_id, {
    category: 'motivation', tone: 'success', key: `cert:${cert.id}`, ref: `cert:${cert.id}`, body: cert.title,
    parent: { title: 'حصل ابنكم على شهادة تقدير، مبارك لكم.' },
    student: { title: 'إنجاز جديد يُضاف إلى سجل تقدمك.' },
  });
}

// ---------- الاختبارات ----------
function studentsOfCircle(circleId) {
  return circleId
    ? db.prepare(`SELECT id FROM students WHERE circle_id = ?`).all(circleId)
    : db.prepare(`SELECT id FROM students`).all();
}

const examBody = (exam) => `${exam.title} — ${exam.scope} — ${exam.exam_date} الساعة ${exam.exam_time}`;

function examScheduled(exam) {
  studentsOfCircle(exam.circle_id).forEach(({ id }) =>
    forStudent(id, {
      category: 'exam', key: `exam:${exam.id}`, ref: `exam:${exam.id}`, eventDate: exam.exam_date, body: examBody(exam),
      parent: { title: 'نذكركم بموعد اختبار ابنكم القادم.' },
      student: { title: 'استعد جيداً لاختبار الحفظ والتلاوة.' },
    })
  );
}

function resultApproved(exam, result) {
  const pct = (result.score / 400) * 100;
  const marks = `الحفظ ${result.hifz} • التلاوة ${result.tilawah} • الأحكام ${result.ahkam} • الانضباط ${result.discipline} • المجموع ${result.score} من 400 (${result.grade})`;
  forStudent(result.student_id, {
    category: 'exam', tone: pct >= 70 ? 'success' : 'info', key: `result:${exam.id}:${result.student_id}`, ref: `exam:${exam.id}`,
    body: `${exam.title}: ${marks}${result.feedback ? ` — ملاحظة المعلم: ${result.feedback}` : ''}`,
    parent: { title: pct >= 85 ? 'حصل ابنكم على نتيجة مميزة، مبارك لكم.' : 'تم تسجيل نتيجة اختبار ابنكم.' },
    student: {
      title: pct >= 70
        ? 'أحسنت! لقد حققت نتيجة جيدة في اختبارك.'
        : result.feedback ? 'راجع ملاحظات المعلم لتحسين مستواك.' : 'تم اعتماد نتيجة اختبارك، يمكنك الاطلاع عليها.',
    },
  });
}

// ---------- الدروس والأنشطة ----------
const SCHEDULE_TEXT = {
  lesson: { parent: 'تم تحديد موعد درس جديد لابنكم.', student: 'لديك درس جديد ضمن خطة الحلقة.' },
  activity: { parent: 'نحيطكم علماً بوجود نشاط قادم للحلقة.', student: 'نذكرك بموعد النشاط القادم.' },
};

function schedulePlanSaved(plan, previous) {
  const ref = `sched:${plan.id}`;
  if (previous && previous.circle_id !== plan.circle_id) removeByRef(ref);
  db.prepare(`DELETE FROM notifications WHERE dedupe_key = ?`).run(`${ref}:soon`);
  if (plan.status === 'done') return;
  const changed = previous && ['title', 'date', 'place', 'status', 'circle_id'].some((k) => previous[k] !== plan[k]);
  if (previous && !changed) return;
  if (!previous && (plan.status !== 'planned' || plan.date < localNow().date)) return;

  const label = plan.kind === 'lesson' ? 'الدرس' : 'النشاط';
  let titles = SCHEDULE_TEXT[plan.kind];
  if (previous) titles = { parent: 'تم تحديث خطة الدروس والأنشطة.', student: 'تم تحديث جدول الدروس والأنشطة.' };
  const state = { postponed: ' — تم تأجيله', cancelled: ' — تم إلغاؤه' }[plan.status] || '';
  studentsOfCircle(plan.circle_id).forEach(({ id }) =>
    forStudent(id, {
      category: 'activity', key: ref, ref, eventDate: plan.date, tone: state ? 'warning' : 'info',
      body: `${label}: ${plan.title} — ${plan.date} — المكان: ${plan.place}${state}`,
      parent: { title: titles.parent },
      student: { title: titles.student },
    })
  );
}

function studentUpdated(before, after) {
  const changes = [
    before.level !== after.level && `المستوى: ${after.level}`,
    before.total_juz_memorized !== after.total_juz_memorized && `مقدار الحفظ: ${after.total_juz_memorized} جزء`,
    before.current_surah !== after.current_surah && `السورة الحالية: ${after.current_surah}`,
  ].filter(Boolean);
  if (!changes.length) return;
  forStudent(after.id, {
    category: 'admin', key: `update:${after.id}:${localNow().date}`,
    parent: { title: 'تم تحديث بيانات متابعة ابنكم.', body: changes.join(' • ') },
  });
}

function reportIssued(studentId, month) {
  forStudent(studentId, {
    category: 'admin', tone: 'success', key: `report:${studentId}:${month}:${Date.now()}`, ref: `report:${studentId}:${month}`,
    parent: { title: 'تم إصدار التقرير الشهري الخاص بابنكم.', body: `يمكنكم الاطلاع على مستوى ابنكم خلال شهر ${month}.` },
  });
}

// ---------- رسائل المعلم والإدارة ----------
function broadcastRecipients(b) {
  const students = b.audience === 'all'
    ? db.prepare(`SELECT * FROM students`).all()
    : b.audience.startsWith('circle_')
      ? db.prepare(`SELECT * FROM students WHERE circle_id = ?`).all(b.circle_id)
      : [getStudent(b.student_id)].filter(Boolean);
  const list = [];
  students.forEach((s) => {
    if (['all', 'student', 'circle_students'].includes(b.audience) && s.user_id) {
      list.push({ userId: s.user_id, studentId: s.id, audience: 'student' });
    }
    if (['all', 'parent', 'circle_parents'].includes(b.audience) && s.parent_id) {
      list.push({ userId: s.parent_id, studentId: s.id, audience: 'parent' });
    }
  });
  if (b.audience !== 'all') return list;
  // الإعلان العام يصل مرة واحدة لكل حساب، حتى من لم يُربط بطالب بعد.
  return db
    .prepare(`SELECT id FROM users WHERE role IN ('student', 'parent')`)
    .all()
    .map((u) => ({ userId: u.id }));
}

function sendBroadcast(b) {
  let count = 0;
  broadcastRecipients(b).forEach((r) => {
    const key = `broadcast:${b.id}:${r.studentId || 'all'}`;
    if (notify({ ...r, category: 'admin', title: b.title, body: b.body, key, ref: `broadcast:${b.id}` })) count += 1;
  });
  db.prepare(`UPDATE broadcasts SET status = 'sent', recipient_count = ? WHERE id = ?`).run(count, b.id);
  return count;
}

// ---------- المهام المجدولة ----------
function dailyReminders(date) {
  const students = db.prepare(`SELECT * FROM students WHERE circle_id IS NOT NULL`).all();
  students.forEach((s) => {
    const status = attendanceStatus(s.id, date);
    if (status === 'excused' || status === 'absent') return;
    const has = (kind) =>
      db.prepare(`SELECT 1 FROM recitations WHERE student_id = ? AND date = ? AND ${kind === 'hifz' ? "type = 'hifz'" : "type LIKE 'revision%'"}`).get(s.id, date) ||
      db.prepare(`SELECT 1 FROM daily_misses WHERE student_id = ? AND date = ? AND kind = ?`).get(s.id, date, kind);
    const attended = status === 'present' || status === 'late';
    const hasPlan = (type) =>
      db.prepare(`SELECT 1 FROM plans WHERE student_id = ? AND type = ? AND status = 'active' AND ? BETWEEN start_date AND end_date`).get(s.id, type, date);
    const expected = attended || circleDays(s.circle_id).includes(weekdayOf(date));
    const remind = (kind, messages) => {
      if (has(kind) || !expected || !(attended || hasPlan(kind))) return;
      forStudent(s.id, {
        category: kind, eventDate: date, key: `remind:${kind}:${s.id}:${date}`, shortfall: true, tone: 'warning', body: '', ...messages,
      });
    };
    remind('hifz', {
      student: { title: attended ? 'لم تسمّع مقدارك اليومي حتى الآن.' : 'نذكّرك بإنجاز ورد الحفظ اليوم.' },
    });
    remind('revision', {
      // ولي الأمر لا يُنبَّه إلا عن يوم سُجّل فيه حضور ابنه.
      parent: attended ? { title: 'لم يتم تسجيل مراجعة ابنك اليوم.' } : null,
      student: { title: 'لا تؤجل وردك، واجعل للقرآن نصيباً ثابتاً من يومك: راجع محفوظك.' },
    });
  });
}

function upcomingReminders(today) {
  const tomorrow = addDays(today, 1);
  db.prepare(`SELECT * FROM exams WHERE status = 'scheduled' AND exam_date = ?`).all(tomorrow).forEach((exam) =>
    studentsOfCircle(exam.circle_id).forEach(({ id }) =>
      forStudent(id, {
        category: 'exam', key: `exam:${exam.id}:soon`, ref: `exam:${exam.id}`, eventDate: today, tone: 'warning', body: examBody(exam),
        parent: { title: 'غداً موعد اختبار ابنكم.' },
        student: { title: 'نذكرك بأن موعد اختبارك قريب.' },
      })
    )
  );
  db.prepare(`SELECT * FROM schedule_plans WHERE status = 'planned' AND date = ?`).all(tomorrow).forEach((plan) => {
    const activity = plan.kind === 'activity';
    studentsOfCircle(plan.circle_id).forEach(({ id }) =>
      forStudent(id, {
        category: 'activity', key: `sched:${plan.id}:soon`, ref: `sched:${plan.id}`, eventDate: today,
        body: `${plan.title} — ${plan.date} — المكان: ${plan.place}`,
        parent: { title: activity ? 'نذكركم بموعد النشاط ومكان إقامته.' : 'نذكركم بموعد درس ابنكم غداً.' },
        student: { title: activity ? 'غداً يوجد نشاط خاص بالحلقة.' : 'غداً لديك درس ضمن خطة الحلقة.' },
      })
    );
  });
}

function tick(now = new Date()) {
  db.prepare(`SELECT * FROM broadcasts WHERE status = 'scheduled' AND send_at <= ?`).all(sqlTime(now)).forEach(sendBroadcast);
  const settings = getSettings();
  const { date, time } = localNow(now, settings.timezone);
  if (inWindow(time, settings)) {
    upcomingReminders(date);
    if (time >= settings.reminder_time) dailyReminders(date);
  }
  return deliverPush();
}

// ---------- الاطلاع ----------
// لا يظهر لأي حساب إلا إشعاراته، ولا ما يخص طالباً لم يعد مرتبطاً به.
const VISIBLE = `
  (n.deliver_at IS NULL OR n.deliver_at <= datetime('now'))
  AND (n.student_id IS NULL OR EXISTS (
    SELECT 1 FROM students s WHERE s.id = n.student_id
      AND ((n.audience = 'parent' AND s.parent_id = n.user_id) OR (n.audience = 'student' AND s.user_id = n.user_id))
  ))`;

function listFor(userId) {
  return db
    .prepare(
      `SELECT n.id, n.student_id, n.category, n.tone, n.title, n.body, n.event_date, n.ref, n.is_read,
              COALESCE(n.deliver_at, n.created_at) AS sent_at,
              (SELECT full_name FROM students WHERE id = n.student_id) AS student_name
       FROM notifications n WHERE n.user_id = ? AND ${VISIBLE}
       ORDER BY sent_at DESC, n.id DESC LIMIT 200`
    )
    .all(userId);
}

function unreadCount(userId) {
  return db.prepare(`SELECT COUNT(*) AS cnt FROM notifications n WHERE n.user_id = ? AND n.is_read = 0 AND ${VISIBLE}`).get(userId).cnt;
}

// ---------- إشعارات الهاتف (Web Push) ----------
function vapidKeys() {
  let keys = readSetting('vapid');
  if (!keys) {
    keys = JSON.stringify(webpush.generateVAPIDKeys());
    writeSetting('vapid', keys);
  }
  return JSON.parse(keys);
}

let pushing = null;
let pushTimer = null;

function schedulePush() {
  if (!pushTimer) {
    pushTimer = setTimeout(() => {
      pushTimer = null;
      deliverPush().catch((err) => console.error('push failed', err.message));
    }, 500);
    pushTimer.unref();
  }
}

function deliverPush(send = (...args) => webpush.sendNotification(...args)) {
  if (pushing) return pushing;
  pushing = (async () => {
    const due = db
      .prepare(
        `SELECT n.id, n.user_id, n.title, n.body, (SELECT full_name FROM students WHERE id = n.student_id) AS student_name
         FROM notifications n WHERE n.pushed = 0 AND n.is_read = 0 AND n.deliver_at IS NOT NULL AND ${VISIBLE}`
      )
      .all();
    if (!due.length) return;
    const { publicKey, privateKey } = vapidKeys();
    const options = {
      vapidDetails: {
        subject: process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : 'mailto:admin@example.com',
        publicKey,
        privateKey,
      },
      TTL: 86400,
      timeout: 10000,
    };
    for (const n of due) {
      db.prepare(`UPDATE notifications SET pushed = 1 WHERE id = ?`).run(n.id);
      const subs = db.prepare(`SELECT * FROM push_subscriptions WHERE user_id = ?`).all(n.user_id);
      const payload = JSON.stringify({
        title: n.title,
        body: [n.student_name, n.body].filter(Boolean).join(' — ').slice(0, 300),
        tag: `n${n.id}`,
      });
      await Promise.all(
        subs.map((sub) =>
          send(JSON.parse(sub.data), payload, options).catch((err) => {
            if ([404, 410].includes(err.statusCode)) {
              db.prepare(`DELETE FROM push_subscriptions WHERE endpoint = ?`).run(sub.endpoint);
            } else console.error('push failed', err.statusCode || err.message);
          })
        )
      );
    }
  })().finally(() => {
    pushing = null;
  });
  return pushing;
}

function startScheduler() {
  const run = () => {
    try {
      tick().catch((err) => console.error('notification tick failed', err));
    } catch (err) {
      console.error('notification tick failed', err);
    }
  };
  run();
  setInterval(run, 60000).unref();
}

module.exports = {
  CATEGORIES, OPTIONAL, notify, getSettings, writeSetting, localNow, sqlTime, deliveryTime, isEnabled,
  removeByRef, removeByKey, attendanceRecorded, recitationRecorded, recitationMissed, recitationDeleted,
  planCreated, planProgressed, certificateIssued, examScheduled, resultApproved, schedulePlanSaved,
  studentUpdated, reportIssued, sendBroadcast, tick, listFor, unreadCount, vapidKeys, deliverPush, startScheduler,
};
