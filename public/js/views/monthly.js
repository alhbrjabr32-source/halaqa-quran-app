// التقرير الشهري للحلقة، بنفس ترتيب النموذج الورقي المعتمد.
import { api } from '../api.js';
import { escapeHtml, icons, showToast } from '../ui.js';

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const PLAN_KEYS = ['planFrom', 'planTo', 'planPages', 'planReview', 'doneFrom', 'doneTo', 'donePages', 'doneReview'];
const EXAM_KEYS = ['examHifz', 'examTilawah', 'examAhkam', 'examDiscipline'];

const toNumber = (v) =>
  Number(String(v).trim().replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)) || NaN);

export async function renderMonthlyView(container) {
  const circles = await api.get('/circles');
  if (!circles.length) {
    container.innerHTML = `<div class="card empty-state"><h4>لا توجد حلقات بعد</h4><p>أضف حلقة وطلابها أولاً، ثم اطبع تقريرها الشهري من هنا.</p></div>`;
    return;
  }

  container.innerHTML = `
    <div class="monthly-toolbar">
      <label>الحلقة
        <select class="form-control" id="m-circle">
          ${circles.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('')}
        </select>
      </label>
      <label>الشهر
        <input class="form-control" type="month" id="m-month" value="${new Date().toISOString().slice(0, 7)}" />
      </label>
      <button type="button" class="btn btn-primary" id="m-print">${icons.printer} طباعة / حفظ PDF</button>
      <span id="m-status" class="section-desc">اضغط على أي خانة لتعديلها، ويُحفظ التعديل تلقائياً.</span>
    </div>
    <div class="monthly-scroll"><div class="monthly-sheet" id="m-sheet"></div></div>
  `;

  const sheet = container.querySelector('#m-sheet');
  const status = container.querySelector('#m-status');
  const circleEl = container.querySelector('#m-circle');
  const monthEl = container.querySelector('#m-month');
  let report;
  let data;
  let target; // الحلقة والشهر المعروضان
  let timer;
  let dirty = false;
  let saving = Promise.resolve();

  function save() {
    clearTimeout(timer);
    if (!dirty) return saving;
    dirty = false;
    const body = { ...target, data: { ...data } };
    saving = saving
      .then(() => api.put('/monthly-report', body))
      .then(() => { status.textContent = 'تم الحفظ'; })
      .catch((err) => { dirty = true; showToast(err.message, 'error'); });
    return saving;
  }

  function set(key, value) {
    data[key] = value;
    dirty = true;
    status.textContent = 'جارٍ الحفظ…';
    clearTimeout(timer);
    timer = setTimeout(save, 700);
  }

  const val = (key, fallback = '') => data[key] ?? fallback;
  const text = (key, fallback) => escapeHtml(val(key, fallback));
  const cell = (key, fallback, attrs = '') =>
    `<td contenteditable="plaintext-only" data-key="${key}" ${attrs}>${text(key, fallback)}</td>`;
  const span = (key, fallback) =>
    `<span contenteditable="plaintext-only" data-key="${key}">${text(key, fallback)}</span>`;

  function total(s) {
    const scores = EXAM_KEYS.map((k) => toNumber(val(`s${s.id}.${k}`, s.values[k] || '')));
    return scores.every(Number.isFinite) ? String(scores.reduce((a, b) => a + b, 0)) : '';
  }

  function studentRow(s, i) {
    const get = (k) => cell(`s${s.id}.${k}`, s.values[k] || '');
    const state = val(`s${s.id}.state`);
    return `
      <tr data-student="${s.id}">
        <td>${i + 1}</td>
        <td>${text(`s${s.id}.name`, s.name)}
          <select data-state="${s.id}" aria-label="حالة الطالب">
            ${['', 'منقطع', 'م'].map((o) => `<option value="${o}" ${o === state ? 'selected' : ''}>${o || 'منتظم'}</option>`).join('')}
          </select>
        </td>
        ${PLAN_KEYS.map(get).join('')}
        ${get('absences')}
        ${EXAM_KEYS.map(get).join('')}
        <td data-total="${s.id}">${total(s)}</td>
      </tr>`;
  }

  function draw() {
    const [year, month] = target.month.split('-');
    const monthName = MONTHS[Number(month) - 1];
    let lessons = Number(val('lessonRows', 4));
    const deficits = Number(val('deficitRows', 7));
    // يُقترح المثالي فقط إذا انفرد طالب بأعلى مجموع؛ وعند التعادل يختاره المعلم.
    const ranked = report.students
      .filter((s) => total(s) !== '' && !val(`s${s.id}.state`))
      .sort((a, b) => total(b) - total(a));
    const best = ranked[0] && (!ranked[1] || total(ranked[0]) !== total(ranked[1])) ? ranked[0] : null;
    const vertical = (label) => `<th class="vertical" rowspan="2"><span>${label}</span></th>`;
    const rows = (n, make) => Array.from({ length: n }, (_, i) => make(i)).join('');

    // الدروس والأنشطة المسجلة تملأ الصفوف الخالية؛ وما كتبه المعلم يدوياً يبقى في مكانه.
    function place(items, columns) {
      const slots = [];
      let i = 0;
      items.forEach((item) => {
        while (columns.some((j) => val(`l${i}.${j}`))) i += 1;
        slots[i] = item;
        i += 1;
      });
      return slots;
    }
    const lessonSlots = place(report.plans.lessons, [0, 1, 2, 3]);
    const activitySlots = place(report.plans.activities, [4, 5, 6, 7, 8, 9]);
    const planCell = (i, j) => {
      const item = (j < 4 ? lessonSlots : activitySlots)[i];
      return item ? cell(`p${item.id}.${j}`, item.cells[j]) : cell(`l${i}.${j}`);
    };

    lessons = Math.max(lessons, lessonSlots.length, activitySlots.length);

    sheet.innerHTML = `
      <h3>التقرير الشهري للحلقات لعام ${Number(year).toLocaleString('ar-EG', { useGrouping: false })}م</h3>
      <div class="monthly-head">
        <span>تقرير شهر: ${span('monthName', monthName)}</span>
        <span>حلقة: ${span('circleName', report.circle.name)}</span>
        <span>المستوى: ${span('level', report.circle.level)}</span>
        <span>معلم/ة الحلقة: ${span('teacher', report.circle.teacher_name)}</span>
      </div>
      <table>
        <colgroup>
          ${[2.5, 16, 8, 8, 3.5, 10, 8, 8, 3.5, 7, 3.5, 3.6, 3.6, 3.6, 3.6, 4.6].map((w) => `<col style="width:${w}%">`).join('')}
        </colgroup>
        <thead>
          <tr>
            <th rowspan="4">الرقم</th><th rowspan="4">الاسـم</th>
            <th colspan="8">الحفــظ</th>
            <th class="vertical" rowspan="4"><span>عدد أيام الغياب</span></th>
            <th colspan="5">الاختبــار</th>
          </tr>
          <tr>
            <th colspan="4">المخطط</th><th colspan="4">المنفذ</th>
            ${['درجة الحفظ 100%', 'درجة التلاوة 100%', 'درجة الأحكام 100%', 'درجة الانضباط 100%', 'المجموع 400']
              .map((l) => `<th class="vertical" rowspan="3"><span>${l}</span></th>`).join('')}
          </tr>
          <tr>
            <th>من</th><th>إلى</th>${vertical('صفحات المخطط')}<th rowspan="2">المراجعة</th>
            <th>من</th><th>إلى</th>${vertical('صفحات المخطط')}<th rowspan="2">المراجعة</th>
          </tr>
          <tr><th>سورة - آية</th><th>سورة - آية</th><th>سورة - آية</th><th>سورة - آية</th></tr>
        </thead>
        <tbody>
          ${report.students.map(studentRow).join('') || '<tr><td colspan="16">لا يوجد طلاب في هذه الحلقة</td></tr>'}
        </tbody>
      </table>

      <div class="page-two">
        <div class="best">الطالب/ة المثالي/ة : ${span('best', best?.name || '')}</div>
        <table>
          <colgroup>${[2.5, 19, 9, 9, 13, 9, 8, 9, 4, 8, 9.5].map((w) => `<col style="width:${w}%">`).join('')}</colgroup>
          <thead><tr>
            ${['م', 'عنوان الدرس', 'يوم التنفيذ', 'تاريخ التنفيذ', 'أسباب التعثر', 'نوع النشاط', 'يوم التنفيذ', 'تاريخ التنفيذ', 'المنفذ', 'عدد حضور الطلاب', 'أسباب التعثر']
              .map((h) => `<th>${h}</th>`).join('')}
          </tr></thead>
          <tbody>${rows(lessons, (i) => `<tr><td>${i + 1}</td>${rows(10, (j) => planCell(i, j))}</tr>`)}</tbody>
        </table>
        <table>
          <colgroup>${[2.5, 18.5, 9, 22, 20, 28].map((w) => `<col style="width:${w}%">`).join('')}</colgroup>
          <thead>
            <tr><th colspan="6">أسباب تعثر الخطة لشهر ( ${span('deficitMonth', monthName)} ) للعام ${year}م</th></tr>
            <tr>${['م', 'اسم الطالب/ة', 'مقدار العجز', 'أسباب العجز', 'المعالجات من المعلم/ة', 'المعالجات من المشرف/ة']
              .map((h) => `<th>${h}</th>`).join('')}</tr>
          </thead>
          <tbody>${rows(deficits, (i) => `<tr><td>${i + 1}</td>${rows(5, (j) => cell(`d${i}.${j}`))}</tr>`)}</tbody>
        </table>
        <div class="signatures"><span>مشرف المركز :</span><span>مدير المركز :</span><span>مدير التعليم :</span></div>
      </div>
    `;
  }

  async function load() {
    await save();
    if (!monthEl.value) return;
    const next = { circle_id: Number(circleEl.value), month: monthEl.value };
    try {
      report = await api.get(`/monthly-report?circle_id=${next.circle_id}&month=${next.month}`);
    } catch (err) {
      showToast(err.message, 'error');
      return;
    }
    target = next;
    data = report.saved;
    draw();
  }

  sheet.addEventListener('input', (e) => {
    const el = e.target.closest('[data-key]');
    if (!el) return;
    set(el.dataset.key, el.textContent.trim());
    const id = el.closest('[data-student]')?.dataset.student;
    if (id) {
      const student = report.students.find((s) => String(s.id) === id);
      sheet.querySelector(`[data-total="${id}"]`).textContent = total(student);
    }
  });

  // «منقطع» أو «م» تملأ خانات الحفظ للطالب كما في النموذج.
  sheet.addEventListener('change', (e) => {
    const id = e.target.dataset.state;
    if (!id) return;
    const state = e.target.value;
    set(`s${id}.state`, state);
    PLAN_KEYS.forEach((k) => {
      if (state) data[`s${id}.${k}`] = state;
      else delete data[`s${id}.${k}`];
    });
    draw();
  });

  circleEl.addEventListener('change', load);
  monthEl.addEventListener('change', load);
  container.querySelector('#m-print').addEventListener('click', () => {
    const copy = sheet.cloneNode(true);
    copy.removeAttribute('id');
    copy.querySelectorAll('[contenteditable], select').forEach((el) =>
      el.tagName === 'SELECT' ? el.remove() : el.removeAttribute('contenteditable')
    );
    document.getElementById('print-root').replaceChildren(copy);
    window.print();
  });

  await load();
}
