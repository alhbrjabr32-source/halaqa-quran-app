import { api } from '../api.js';
import {
  escapeHtml,
  todayIso,
  formatDateAr,
  REC_TYPE_LABELS,
  GRADE_LABELS,
  icons,
  openModal,
  showToast,
} from '../ui.js';
import { SURAHS } from '../surahs-data.js';

export async function renderRecitationView(container, ctx) {
  const { user, preselectSurah } = ctx;
  const isTeacher = user.role === 'teacher';
  const [students, circles] = await Promise.all([api.get('/students'), api.get('/circles')]);

  let filterType = '';
  let filterCircle = '';
  let filterStudent = '';

  async function loadList() {
    const params = new URLSearchParams();
    if (filterType) params.set('type', filterType);
    if (filterCircle) params.set('circle_id', filterCircle);
    if (filterStudent) params.set('student_id', filterStudent);
    const items = await api.get(`/recitations?${params.toString()}`);

    const holder = container.querySelector('#rec-table-holder');
    if (!holder) return;
    if (!items.length) {
      holder.innerHTML = `<div class="empty-state"><h4>لا توجد جلسات تسميع مطابقة</h4></div>`;
      return;
    }

    holder.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>التاريخ</th>
              <th>الطالب</th>
              <th>النوع</th>
              <th>السورة والآيات</th>
              <th>التقدير والدرجة</th>
              <th>الأخطاء / التردد</th>
              <th>ملاحظات المعلم</th>
              ${isTeacher ? '<th>حذف</th>' : ''}
            </tr>
          </thead>
          <tbody>
            ${items
              .map((r) => {
                const t = REC_TYPE_LABELS[r.type] || { label: r.type, badge: 'badge-neutral' };
                const g = GRADE_LABELS[r.grade] || { label: r.grade, badge: 'badge-neutral' };
                return `
                <tr>
                  <td style="font-size:0.84rem; color:var(--ink-muted);">${escapeHtml(formatDateAr(r.date))}</td>
                  <td>
                    <strong>${escapeHtml(r.student_name)}</strong>
                    <div style="font-size:0.75rem; color:var(--ink-muted);">${escapeHtml(r.circle_name || '')}</div>
                  </td>
                  <td><span class="badge ${t.badge}">${t.label}</span></td>
                  <td><strong>${escapeHtml(r.surah_name)}</strong> <span style="color:var(--ink-muted)">(${r.ayah_from} - ${r.ayah_to})</span></td>
                  <td><span class="badge ${g.badge}">${g.label} • ${r.score}%</span></td>
                  <td class="tabular" style="font-size:0.84rem;">${r.mistakes_count} خطأ • ${r.hesitations_count} تردد</td>
                  <td style="font-size:0.84rem; color:var(--ink-secondary); max-width:220px;">${escapeHtml(r.notes || '—')}</td>
                  ${
                    isTeacher
                      ? `<td><button type="button" class="icon-btn" style="color:var(--status-danger)" data-del-rec="${r.id}">${icons.trash}</button></td>`
                      : ''
                  }
                </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    `;

    holder.querySelectorAll('[data-del-rec]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('هل تريد حذف سجل التسميع هذا؟')) return;
        try {
          await api.del(`/recitations/${btn.dataset.delRec}`);
          showToast('تم حذف السجل');
          loadList();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  function openLogModal(initialSurahId = null) {
    const defaultSurah = SURAHS.find((s) => s.id === Number(initialSurahId)) || SURAHS[11]; // سورة يوسف
    openModal({
      title: 'تسجيل جلسة تسميع / مراجعة / تلاوة',
      bodyHtml: `
        <form id="rec-form">
          <div class="form-grid">
            <div class="form-group full">
              <label class="form-label">الطالب</label>
              <select class="form-control" name="student_id" required>
                ${students.map((s) => `<option value="${s.id}">${escapeHtml(s.full_name)} — ${escapeHtml(s.circle_name || '')}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">نوع الجلسة</label>
              <select class="form-control" name="type">
                <option value="hifz">حفظ جديد</option>
                <option value="revision_near">مراجعة قريبة</option>
                <option value="revision_far">مراجعة بعيدة</option>
                <option value="tilawah">تلاوة وتجويد</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">التاريخ</label>
              <input class="form-control" type="date" name="date" value="${todayIso()}" required />
            </div>
            <div class="form-group full">
              <label class="form-label">السورة</label>
              <select class="form-control" name="surah_number" id="rec-surah-select">
                ${SURAHS.map(
                  (s) => `<option value="${s.id}" ${s.id === defaultSurah.id ? 'selected' : ''}>${s.id}. ${s.name} (${s.ayahs} آية)</option>`
                ).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">من آية</label>
              <input class="form-control" type="number" name="ayah_from" id="rec-ayah-from" min="1" value="1" required />
            </div>
            <div class="form-group">
              <label class="form-label">إلى آية</label>
              <input class="form-control" type="number" name="ayah_to" id="rec-ayah-to" min="1" max="${defaultSurah.ayahs}" value="${Math.min(10, defaultSurah.ayahs)}" required />
            </div>
            <div class="form-group">
              <label class="form-label">التقدير</label>
              <select class="form-control" name="grade" id="rec-grade">
                <option value="excellent">ممتاز (+15 نقطة)</option>
                <option value="very_good">جيد جداً (+10 نقاط)</option>
                <option value="good">جيد (+6 نقاط)</option>
                <option value="needs_review">يحتاج إعادة (+2 نقطة)</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">الدرجة من 100</label>
              <input class="form-control" type="number" name="score" id="rec-score" min="0" max="100" value="96" required />
            </div>
            <div class="form-group">
              <label class="form-label">عدد الأخطاء</label>
              <input class="form-control" type="number" name="mistakes_count" min="0" value="0" />
            </div>
            <div class="form-group">
              <label class="form-label">عدد الترددات</label>
              <input class="form-control" type="number" name="hesitations_count" min="0" value="0" />
            </div>
            <div class="form-group full">
              <label class="form-label">ملاحظات التجويد والأداء</label>
              <textarea class="form-control" name="notes" placeholder="مثال: قراءة متقنة، يُنصح بالانتباه للغنة والمد المتصل..."></textarea>
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" id="rec-cancel">إلغاء</button>
            <button type="submit" class="btn btn-primary">${icons.check} حفظ وإرسال إشعار</button>
          </div>
        </form>
      `,
      onMount: (root, close) => {
        const surahSel = root.querySelector('#rec-surah-select');
        const ayahTo = root.querySelector('#rec-ayah-to');
        const gradeSel = root.querySelector('#rec-grade');
        const scoreInp = root.querySelector('#rec-score');

        surahSel.addEventListener('change', () => {
          const s = SURAHS.find((x) => x.id === Number(surahSel.value));
          if (s) {
            ayahTo.max = s.ayahs;
            ayahTo.value = Math.min(10, s.ayahs);
          }
        });
        gradeSel.addEventListener('change', () => {
          const defaults = { excellent: 96, very_good: 88, good: 78, needs_review: 65 };
          scoreInp.value = defaults[gradeSel.value] ?? 90;
        });

        root.querySelector('#rec-cancel')?.addEventListener('click', close);
        root.querySelector('#rec-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const payload = Object.fromEntries(fd.entries());
          const s = SURAHS.find((x) => x.id === Number(payload.surah_number));
          payload.surah_name = s ? s.name : 'سورة الفاتحة';
          try {
            await api.post('/recitations', payload);
            showToast('تم حفظ جلسة التسميع وتحديث تقدم الطالب وإرسال الإشعار');
            close();
            loadList();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      },
    });
  }

  container.innerHTML = `
    <div class="section-header">
      <div>
        <h2 class="section-title">التسميع والحفظ والمراجعة والتلاوة</h2>
        <p class="section-desc">توثيق دقيق للسور ونطاق الآيات والأخطاء وملاحظات التجويد مع تحديث تلقائي لتقدم الطالب</p>
      </div>
      ${isTeacher ? `<button type="button" class="btn btn-primary" id="add-rec-btn">${icons.plus} تسجيل تسميع</button>` : ''}
    </div>

    <div class="filter-bar">
      <select class="form-control" id="rec-filter-type">
        <option value="">كل الأنواع</option>
        <option value="hifz">حفظ جديد</option>
        <option value="revision_near">مراجعة قريبة</option>
        <option value="revision_far">مراجعة بعيدة</option>
        <option value="tilawah">تلاوة</option>
      </select>
      ${
        isTeacher
          ? `<select class="form-control" id="rec-filter-circle">
              <option value="">كل الحلقات</option>
              ${circles.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('')}
            </select>`
          : ''
      }
      <select class="form-control" id="rec-filter-student">
        <option value="">كل الطلاب</option>
        ${students.map((s) => `<option value="${s.id}">${escapeHtml(s.full_name)}</option>`).join('')}
      </select>
    </div>

    <div class="card" id="rec-table-holder">
      <div class="empty-state">جاري التحميل...</div>
    </div>
  `;

  container.querySelector('#add-rec-btn')?.addEventListener('click', () => openLogModal());
  container.querySelector('#rec-filter-type')?.addEventListener('change', (e) => {
    filterType = e.target.value;
    loadList();
  });
  container.querySelector('#rec-filter-circle')?.addEventListener('change', (e) => {
    filterCircle = e.target.value;
    loadList();
  });
  container.querySelector('#rec-filter-student')?.addEventListener('change', (e) => {
    filterStudent = e.target.value;
    loadList();
  });

  await loadList();
  if (preselectSurah && isTeacher) {
    openLogModal(preselectSurah);
  }
}
