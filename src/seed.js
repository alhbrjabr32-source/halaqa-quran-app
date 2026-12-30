const { db } = require('./db');
const { hashPassword } = require('./auth');

function dateOffset(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function seedDatabase() {
  const existing = db.prepare(`SELECT COUNT(*) AS count FROM users`).get();
  if (existing && existing.count > 0) {
    return false;
  }

  const insertUser = db.prepare(
    `INSERT INTO users (name, email, password_hash, role, phone) VALUES (?, ?, ?, ?, ?)`
  );

  const teacherRes = insertUser.run(
    'الشيخ عبد الله المنصور',
    'teacher@halaqa.app',
    hashPassword('123456'),
    'teacher',
    '777123456'
  );
  const teacherId = Number(teacherRes.lastInsertRowid);

  const parent1Res = insertUser.run(
    'أبو عمر (خالد العتيبي)',
    'parent@halaqa.app',
    hashPassword('123456'),
    'parent',
    '777234567'
  );
  const parent1Id = Number(parent1Res.lastInsertRowid);

  const parent2Res = insertUser.run(
    'أم يوسف (سارة الحربي)',
    'parent2@halaqa.app',
    hashPassword('123456'),
    'parent',
    '777345678'
  );
  const parent2Id = Number(parent2Res.lastInsertRowid);

  const studentUserRes = insertUser.run(
    'عمر خالد العتيبي',
    'student@halaqa.app',
    hashPassword('123456'),
    'student',
    '777456789'
  );
  const studentUserId = Number(studentUserRes.lastInsertRowid);

  // Circles (الحلقات)
  const insertCircle = db.prepare(
    `INSERT INTO circles (name, level, teacher_id, schedule_days, schedule_time, room, description)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  const circle1Id = Number(
    insertCircle.run(
      'حلقة الفجر المباركة',
      'متقدم',
      teacherId,
      'السبت، الإثنين، الأربعاء',
      'بعد الفجر (5:30 - 6:45 ص)',
      'الجناح الشرقي - قاعة 1',
      'حلقة مخصصة للحفظ المتقن ومراجعة الأجزاء مع التركيز على أحكام التجويد ومخارج الحروف.'
    ).lastInsertRowid
  );
  const circle2Id = Number(
    insertCircle.run(
      'حلقة النور للبراعم',
      'مبتدئ',
      teacherId,
      'الأحد، الثلاثاء، الخميس',
      'بعد العصر (4:00 - 5:15 م)',
      'قاعة الأندلس - قاعة 2',
      'حلقة تأسيسية لجزء عمّ وتبارك مع تلقين القراءة السليمة وبناء عادة الحفظ اليومي.'
    ).lastInsertRowid
  );
  const circle3Id = Number(
    insertCircle.run(
      'حلقة الإتقان والمراجعة',
      'متوسط',
      teacherId,
      'يوميًا عدا الجمعة',
      'بعد المغرب (6:30 - 7:45 م)',
      'المسجد الرئيسي - المحراب الغربي',
      'تركز على التثبيت والمراجعة القريبة والبعيدة والتهيئة للاختبارات المرحلية.'
    ).lastInsertRowid
  );

  // Students (الطلاب)
  const insertStudent = db.prepare(
    `INSERT INTO students (
      user_id, parent_id, circle_id, full_name, age, level,
      guardian_name, guardian_phone, total_juz_memorized,
      current_surah, current_ayah, points, notes, joined_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const s1 = Number(
    insertStudent.run(
      studentUserId,
      parent1Id,
      circle1Id,
      'عمر خالد العتيبي',
      14,
      'متقدم',
      'خالد العتيبي',
      '777234567',
      12.5,
      'سورة يوسف',
      52,
      485,
      'ما شاء الله، متقن لأحكام النون الساكنة وحسن الصوت في التلاوة.',
      dateOffset(-180)
    ).lastInsertRowid
  );
  const s2 = Number(
    insertStudent.run(
      null,
      parent1Id,
      circle2Id,
      'أنس خالد العتيبي',
      9,
      'مبتدئ',
      'خالد العتيبي',
      '777234567',
      1.5,
      'سورة البلد',
      12,
      240,
      'سريع الاستجابة والتلقين، يحتاج مراجعة خفيفة لآخر سورتين.',
      dateOffset(-110)
    ).lastInsertRowid
  );
  const s3 = Number(
    insertStudent.run(
      null,
      parent2Id,
      circle1Id,
      'يوسف محمد الحربي',
      15,
      'متقدم',
      'سارة الحربي',
      '777345678',
      16.0,
      'سورة طه',
      88,
      540,
      'مواظب على المراجعة اليومية قبل الحضور ومتميز في الضبط.',
      dateOffset(-210)
    ).lastInsertRowid
  );
  const s4 = Number(
    insertStudent.run(
      null,
      null,
      circle2Id,
      'بلال طارق الشمري',
      10,
      'مبتدئ',
      'طارق الشمري',
      '777567890',
      2.0,
      'سورة الأعلى',
      19,
      295,
      'أتم حفظ سورتين بإتقان خلال الأسبوع الماضي.',
      dateOffset(-90)
    ).lastInsertRowid
  );
  const s5 = Number(
    insertStudent.run(
      null,
      null,
      circle3Id,
      'معاذ سالم الدوسري',
      13,
      'متوسط',
      'سالم الدوسري',
      '777678901',
      7.0,
      'سورة الأحقاف',
      20,
      360,
      'تقدم ملحوظ في التلاوة وتصحيح أحكام المدود.',
      dateOffset(-140)
    ).lastInsertRowid
  );
  const s6 = Number(
    insertStudent.run(
      null,
      null,
      circle3Id,
      'حمزة عبد الرحمن السعيد',
      12,
      'متوسط',
      'عبد الرحمن السعيد',
      '777789012',
      5.5,
      'سورة الملك',
      30,
      315,
      'ملتزم بالحضور، يُنصح بتكثيف المراجعة القريبة في البيت.',
      dateOffset(-125)
    ).lastInsertRowid
  );
  const s7 = Number(
    insertStudent.run(
      null,
      null,
      circle1Id,
      'زيد إبراهيم الغامدي',
      16,
      'متقدم',
      'إبراهيم الغامدي',
      '777890123',
      20.0,
      'سورة النور',
      35,
      620,
      'مؤهل قريبًا لإتمام المصحف بإذن الله، نموذج في الأدب والانضباط.',
      dateOffset(-300)
    ).lastInsertRowid
  );
  const s8 = Number(
    insertStudent.run(
      null,
      null,
      circle2Id,
      'سعد فهد القحطاني',
      8,
      'مبتدئ',
      'فهد القحطاني',
      '777901234',
      1.0,
      'سورة الضحى',
      11,
      190,
      'يحب التسميع الجماعي ويتشجع بالتحفيز والنقاط.',
      dateOffset(-60)
    ).lastInsertRowid
  );

  // Attendance over the past 10 days
  const insertAttendance = db.prepare(
    `INSERT OR IGNORE INTO attendance (circle_id, student_id, date, status, note, recorded_by)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  const studentCircleMap = [
    [s1, circle1Id],
    [s2, circle2Id],
    [s3, circle1Id],
    [s4, circle2Id],
    [s5, circle3Id],
    [s6, circle3Id],
    [s7, circle1Id],
    [s8, circle2Id],
  ];
  for (let d = -9; d <= 0; d++) {
    const dt = dateOffset(d);
    studentCircleMap.forEach(([sid, cid], idx) => {
      let status = 'present';
      let note = '';
      if ((d === -4 && idx === 3) || (d === -2 && idx === 5)) {
        status = 'late';
        note = 'تأخر 10 دقائق';
      } else if (d === -6 && idx === 1) {
        status = 'excused';
        note = 'ظرف صحي بعذر من ولي الأمر';
      } else if (d === -3 && idx === 7) {
        status = 'absent';
        note = 'لم يحضر الحلقة';
      } else if (d === 0 && idx === 5) {
        status = 'late';
        note = 'حضر متأخرًا قليلاً';
      }
      insertAttendance.run(cid, sid, dt, status, note, teacherId);
    });
  }

  // Recitations (التسميع: حفظ، مراجعة قريبة، مراجعة بعيدة، تلاوة)
  const insertRec = db.prepare(
    `INSERT INTO recitations (
      student_id, circle_id, date, type, surah_number, surah_name,
      ayah_from, ayah_to, grade, score, mistakes_count, hesitations_count, notes, recorded_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const recSeeds = [
    [s1, circle1Id, dateOffset(0), 'hifz', 12, 'سورة يوسف', 40, 52, 'excellent', 98, 0, 1, 'تسميع متقن وخشوع طيب في القراءة.', teacherId],
    [s1, circle1Id, dateOffset(-1), 'revision_near', 12, 'سورة يوسف', 1, 39, 'excellent', 96, 1, 0, 'ضبط ممتاز مع الانتباه للمد المتصل.', teacherId],
    [s1, circle1Id, dateOffset(-3), 'revision_far', 11, 'سورة هود', 1, 60, 'very_good', 91, 2, 1, 'جيد جداً، يُراجع موضع الآية 42.', teacherId],
    [s2, circle2Id, dateOffset(0), 'hifz', 90, 'سورة البلد', 1, 12, 'very_good', 92, 1, 2, 'أداء جميل، يُدرّب على القلقلة في الطاء.', teacherId],
    [s2, circle2Id, dateOffset(-2), 'revision_near', 91, 'سورة الشمس', 1, 15, 'excellent', 95, 0, 1, 'حفظ ثابت ما شاء الله.', teacherId],
    [s3, circle1Id, dateOffset(0), 'hifz', 20, 'سورة طه', 70, 88, 'excellent', 99, 0, 0, 'تسميع نموذجي بلا أخطاء.', teacherId],
    [s3, circle1Id, dateOffset(-2), 'revision_far', 18, 'سورة الكهف', 1, 70, 'excellent', 97, 0, 1, 'إتقان رائع للربط بين الآيات.', teacherId],
    [s4, circle2Id, dateOffset(-1), 'hifz', 87, 'سورة الأعلى', 1, 19, 'excellent', 95, 1, 0, 'أتم السورة بحمد الله.', teacherId],
    [s5, circle3Id, dateOffset(0), 'hifz', 46, 'سورة الأحقاف', 10, 20, 'good', 84, 3, 2, 'بحاجة لتثبيت أواخر الآيات.', teacherId],
    [s5, circle3Id, dateOffset(-2), 'tilawah', 45, 'سورة الجاثية', 1, 37, 'very_good', 90, 1, 1, 'تحسن واضح في مخارج الحروف.', teacherId],
    [s6, circle3Id, dateOffset(-1), 'revision_near', 67, 'سورة الملك', 1, 30, 'needs_review', 74, 4, 3, 'يُعاد تسميع الصفحة الثانية من السورة.', teacherId],
    [s7, circle1Id, dateOffset(0), 'hifz', 24, 'سورة النور', 21, 35, 'excellent', 100, 0, 0, 'قراءة خاشعة وضبط تام للتجويد.', teacherId],
    [s7, circle1Id, dateOffset(-1), 'revision_far', 23, 'سورة المؤمنون', 1, 118, 'excellent', 98, 0, 1, 'ثبات متميز في المراجعة الكبرى.', teacherId],
    [s8, circle2Id, dateOffset(-1), 'hifz', 93, 'سورة الضحى', 1, 11, 'very_good', 90, 1, 2, 'تسميع مشجع ومبهج، أحسنت يا بطل.', teacherId],
  ];
  recSeeds.forEach((r) => insertRec.run(...r));

  // Memorization Plans (خطط الحفظ)
  const insertPlan = db.prepare(
    `INSERT INTO plans (
      student_id, title, type, surah_from, surah_to, daily_target,
      start_date, end_date, progress_percent, status, notes, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertPlan.run(
    s1,
    'إتمام سورة يوسف ومراجعة هود',
    'hifz',
    'سورة يوسف',
    'سورة الرعد',
    'وجه واحد يوميًا + مراجعة وجهين',
    dateOffset(-14),
    dateOffset(25),
    62,
    'active',
    'التسميع في بداية كل جلسة قبل البدء بالجديد.',
    teacherId
  );
  insertPlan.run(
    s1,
    'تثبيت الأجزاء العشرة الأولى',
    'revision',
    'سورة البقرة',
    'سورة التوبة',
    'ربع جزء يوميًا',
    dateOffset(-20),
    dateOffset(40),
    48,
    'active',
    'مراجعة مسائية مع ولي الأمر.',
    teacherId
  );
  insertPlan.run(
    s2,
    'خطة جزء عمّ للبراعم',
    'hifz',
    'سورة الضحى',
    'سورة النبأ',
    '5 آيات يوميًا بالتلقين',
    dateOffset(-30),
    dateOffset(45),
    45,
    'active',
    'ترديد الآيات ثلاث مرات بعد صلاة المغرب.',
    teacherId
  );
  insertPlan.run(
    s3,
    'إتمام جزء طه والمراجعة الكبرى',
    'hifz',
    'سورة مريم',
    'سورة الأنبياء',
    'وجه ونصف يوميًا',
    dateOffset(-18),
    dateOffset(20),
    78,
    'active',
    'الاستعداد لاختبار الخمسة أجزاء القادم.',
    teacherId
  );
  insertPlan.run(
    s5,
    'تثبيت جزء الأحقاف',
    'revision',
    'سورة الأحقاف',
    'سورة الذاريات',
    'نصف وجه حفظ + وجه مراجعة',
    dateOffset(-10),
    dateOffset(30),
    35,
    'active',
    'التركيز على أحكام الوقف والابتداء.',
    teacherId
  );
  insertPlan.run(
    s7,
    'ختم سورة النور وتثبيت الفرقان',
    'hifz',
    'سورة النور',
    'سورة القصص',
    'وجهان يوميًا',
    dateOffset(-45),
    dateOffset(15),
    88,
    'active',
    'قرب الإنجاز، بارك الله في جهوده.',
    teacherId
  );
  insertPlan.run(
    s4,
    'إتمام قصار السور (الضحى - الناس)',
    'hifz',
    'سورة الضحى',
    'سورة الناس',
    'سورة واحدة كل يومين',
    dateOffset(-60),
    dateOffset(-5),
    100,
    'completed',
    'أُنجزت الخطة بنجاح وتفوق.',
    teacherId
  );

  // Exams (جدول الاختبارات)
  const insertExam = db.prepare(
    `INSERT INTO exams (circle_id, title, scope, exam_date, exam_time, max_score, status, notes, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const exam1Id = Number(
    insertExam.run(
      circle1Id,
      'اختبار الخمسة أجزاء الفصلي',
      'من سورة التوبة إلى سورة طه',
      dateOffset(6),
      '6:00 ص',
      100,
      'scheduled',
      'يتضمن 4 أسئلة حفظ و2 مراجعة مع تقييم التجويد.',
      teacherId
    ).lastInsertRowid
  );
  const exam2Id = Number(
    insertExam.run(
      circle2Id,
      'تقييم جزء عمّ الشهري',
      'من سورة الضحى إلى سورة البلد',
      dateOffset(9),
      '4:30 م',
      100,
      'scheduled',
      'اختبار شفوي ميسّر لتشجيع الطلاب الصغار.',
      teacherId
    ).lastInsertRowid
  );
  const exam3Id = Number(
    insertExam.run(
      circle1Id,
      'اختبار تثبيت سورة هود والأنفال',
      'سورتا هود والأنفال كاملتين',
      dateOffset(-12),
      '6:00 ص',
      100,
      'completed',
      'أُقيم بحمد الله بنسبة نجاح 100%.',
      teacherId
    ).lastInsertRowid
  );
  const exam4Id = Number(
    insertExam.run(
      circle3Id,
      'اختبار جزء تبارك',
      'من سورة الملك إلى سورة المرسلات',
      dateOffset(14),
      '7:00 م',
      100,
      'scheduled',
      'يرجى مراجعة المتشابهات قبل موعد الاختبار.',
      teacherId
    ).lastInsertRowid
  );

  const insertExamResult = db.prepare(
    `INSERT INTO exam_results (exam_id, student_id, score, grade, feedback) VALUES (?, ?, ?, ?, ?)`
  );
  insertExamResult.run(exam3Id, s1, 95, 'ممتاز', 'ضبط رائع للآيات ومراعاة متميزة للغنة.');
  insertExamResult.run(exam3Id, s3, 98, 'ممتاز', 'أداء استثنائي وتلاوة متزنة خاشعة.');
  insertExamResult.run(exam3Id, s7, 99, 'ممتاز', 'أعلى درجة في الحلقة، بارك الله فيه.');

  // Certificates (شهادات التقدير)
  const insertCert = db.prepare(
    `INSERT INTO certificates (
      student_id, title, reason, surah_or_juz, issued_date, issued_by, teacher_name, circle_name
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertCert.run(
    s1,
    'شهادة تميز في الحفظ والمواظبة',
    'لإتقانه حفظ اثني عشر جزءًا من القرآن الكريم وتفوقه في اختبار التثبيت الفصلي بنسبة 95%.',
    '12 جزءًا — سورة هود والأنفال',
    dateOffset(-5),
    teacherId,
    'الشيخ عبد الله المنصور',
    'حلقة الفجر المباركة'
  );
  insertCert.run(
    s7,
    'وسام الإتقان والانضباط الشهري',
    'لإتمامه عشرين جزءًا بتقدير ممتاز وحصوله على الدرجة الأعلى في المراجعة الكبرى.',
    '20 جزءًا من كتاب الله',
    dateOffset(-3),
    teacherId,
    'الشيخ عبد الله المنصور',
    'حلقة الفجر المباركة'
  );
  insertCert.run(
    s4,
    'شهادة إتمام قصار السور',
    'لإتمامه حفظ جزء قصار السور من الضحى إلى الناس بكل همة وإتقان.',
    'سورة الضحى إلى سورة الناس',
    dateOffset(-6),
    teacherId,
    'الشيخ عبد الله المنصور',
    'حلقة النور للبراعم'
  );

  // Messages (التواصل بين المعلم وولي الأمر)
  const insertMsg = db.prepare(
    `INSERT INTO messages (sender_id, recipient_id, student_id, subject, body, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  insertMsg.run(
    teacherId,
    parent1Id,
    s1,
    'تقرير أسبوعي مميز للطالب عمر',
    'السلام عليكم أبا عمر، أحب أن أُبشركم بأن عمر أتم اليوم تسميع 12 آية من سورة يوسف بتقدير ممتاز (98%). حفظه ثابت وما شاء الله عليه قدوة لزملائه.',
    1,
    `${dateOffset(-2)} 10:15:00`
  );
  insertMsg.run(
    parent1Id,
    teacherId,
    s1,
    'رد: تقرير أسبوعي مميز للطالب عمر',
    'وعليكم السلام ورحمة الله، جزاكم الله خيرًا يا شيخ على جهودكم ومتابعتكم المستمرة. سنحرص على مراجعة سورة هود معه في نهاية الأسبوع قبل الاختبار.',
    1,
    `${dateOffset(-2)} 14:30:00`
  );
  insertMsg.run(
    teacherId,
    parent1Id,
    s2,
    'تنويه لمراجعة سورة البلد لأنس',
    'حياكم الله أبا عمر، أنس ما شاء الله سريع الحفظ، نرجو مساعدته في مراجعة سورة البلد والانتباه للقلقلة في البيت لمدة عشر دقائق يوميًا.',
    0,
    `${dateOffset(-1)} 17:40:00`
  );
  insertMsg.run(
    parent2Id,
    teacherId,
    s3,
    'استفسار حول موعد اختبار الخمسة أجزاء',
    'السلام عليكم شيخ عبد الله، هل سيكون اختبار يوسف في الصباح الباكر أم بعد العصر؟ وشكرًا لكم.',
    0,
    `${dateOffset(0)} 08:20:00`
  );

  // Notifications (الإشعارات)
  const insertNotif = db.prepare(
    `INSERT INTO notifications (user_id, title, body, category, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  insertNotif.run(
    teacherId,
    'رسالة جديدة من ولي الأمر',
    'أرسلت أم يوسف استفسارًا حول موعد اختبار الخمسة أجزاء.',
    'message',
    0,
    `${dateOffset(0)} 08:20:00`
  );
  insertNotif.run(
    teacherId,
    'موعد اختبار قريب',
    'اختبار الخمسة أجزاء الفصلي لحلقة الفجر بعد 6 أيام.',
    'exam',
    0,
    `${dateOffset(0)} 07:00:00`
  );
  insertNotif.run(
    parent1Id,
    'تم تسجيل تسميع جديد لعمر',
    'حفظ جديد: سورة يوسف (40-52) بتقدير ممتاز — 98%.',
    'recitation',
    0,
    `${dateOffset(0)} 06:50:00`
  );
  insertNotif.run(
    parent1Id,
    'شهادة تقدير جديدة',
    'حصل عمر خالد العتيبي على "شهادة تميز في الحفظ والمواظبة".',
    'certificate',
    0,
    `${dateOffset(-5)} 18:00:00`
  );
  insertNotif.run(
    parent1Id,
    'رسالة جديدة من المعلم',
    'تنويه لمراجعة سورة البلد لأنس من الشيخ عبد الله المنصور.',
    'message',
    0,
    `${dateOffset(-1)} 17:40:00`
  );
  insertNotif.run(
    studentUserId,
    'أحسنت يا عمر! 🌟',
    'تم تسجيل تسميعك في سورة يوسف (40-52) بتقدير ممتاز وحصلت على +15 نقطة.',
    'recitation',
    0,
    `${dateOffset(0)} 06:50:00`
  );
  insertNotif.run(
    studentUserId,
    'تذكير باختبار الخمسة أجزاء',
    `موعد الاختبار في ${dateOffset(6)} الساعة 6:00 ص.`,
    'exam',
    0,
    `${dateOffset(-1)} 09:00:00`
  );

  // Reference unused IDs silently
  void exam1Id;
  void exam2Id;
  void exam4Id;

  return true;
}

module.exports = { seedDatabase };
