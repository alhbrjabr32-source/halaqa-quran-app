// خطة الدروس وخطة الأنشطة.
import { api } from '../api.js';
import { escapeHtml, todayIso, formatDateAr, icons, openModal, showToast } from '../ui.js';

const KINDS = {
  lesson: { tab: 'خطة الدروس', name: 'اسم الدرس', add: 'درس جديد', empty: 'لا توجد دروس مسجلة بعد' },
  activity: { tab: 'خطة الأنشطة', name: 'اسم النشاط', add: 'نشاط جديد', empty: 'لا توجد أنشطة مسجلة بعد' },
};

const STATUSES = {
  planned: 'مخطط',
  done: 'منفذ',
  postponed: 'مؤجل',
  cancelled: 'ملغي',
};

let activeKind = 'lesson';

export async function renderActivitiesView(container) {
  const [plans, circles] = await Promise.all([api.get('/schedule-plans'), api.get('/circles')]);
  const kind = KINDS[activeKind];
  const list = plans.filter((p) => p.kind === activeKind);
  const reload = () => renderActivitiesView(container);

  function openForm(plan) {
    const value = (key, fallback = '') => escapeHtml(plan?.[key] ?? fallback);
    openModal({
      title: plan ? `تعديل: ${plan.title}` : kind.add,
      bodyHtml: `
        <form id="sp-form">
          <div class="form-grid">
            <div class="form-group full">
              <label class="form-label">${kind.name}</label>
              <input class="form-control" name="title" required value="${value('title')}" />
            </div>
            <div class="form-group">
              <label class="form-label">التاريخ</label>
              <input class="form-control" type="date" name="date" required value="${value('date', todayIso())}" />
            </div>
            <div class="form-group">
              <label class="form-label">المكان</label>
              <input class="form-control" name="place" required value="${value('place')}" />
            </div>
            <div class="form-group">
              <label class="form-label">العدد المستهدف</label>
              <input class="form-control" type="number" name="target_count" min="0" step="1" value="${value('target_count')}" />
            </div>
            <div class="form-group">
              <label class="form-label">عدد المشاركين</label>
              <input class="form-control" type="number" name="participants_count" min="0" step="1" value="${value('participants_count')}" />
            </div>
            <div class="form-group">
              <label class="form-label">حالة التنفيذ</label>
              <select class="form-control" name="status">
                ${Object.entries(STATUSES)
                  .map(([k, label]) => `<option value="${k}" ${plan?.status === k ? 'selected' : ''}>${label}</option>`)
                  .join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">الحلقة</label>
              <select class="form-control" name="circle_id">
                <option value="">جميع الحلقات</option>
                ${circles
                  .map((c) => `<option value="${c.id}" ${plan?.circle_id === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`)
                  .join('')}
              </select>
            </div>
            <div class="form-group full">
              <label class="form-label">ملاحظات / أسباب التعثر</label>
              <textarea class="form-control" name="notes">${value('notes')}</textarea>
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" id="sp-cancel">إلغاء</button>
            <button type="submit" class="btn btn-primary">حفظ</button>
          </div>
        </form>
      `,
      onMount: (root, close) => {
        root.querySelector('#sp-cancel').addEventListener('click', close);
        root.querySelector('#sp-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const payload = { ...Object.fromEntries(new FormData(e.target).entries()), kind: activeKind };
          try {
            if (plan) await api.put(`/schedule-plans/${plan.id}`, payload);
            else await api.post('/schedule-plans', payload);
            showToast('تم الحفظ');
            close();
            reload();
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
        <h2 class="section-title">خطط الدروس والأنشطة</h2>
        <p class="section-desc">تسجيل الدروس المقررة والأنشطة والفعاليات ومتابعة تنفيذها</p>
      </div>
      <button type="button" class="btn btn-primary" id="sp-add">${icons.plus} ${kind.add}</button>
    </div>

    <div class="view-tabs">
      ${Object.entries(KINDS)
        .map(([k, v]) => `<button type="button" class="view-tab ${k === activeKind ? 'active' : ''}" data-kind="${k}">${v.tab}</button>`)
        .join('')}
    </div>

    ${
      list.length
        ? `<div class="card"><div class="table-wrap"><table>
            <thead><tr>
              <th>${kind.name}</th><th>التاريخ</th><th>المكان</th><th>العدد المستهدف</th>
              <th>عدد المشاركين</th><th>حالة التنفيذ</th><th>إجراءات</th>
            </tr></thead>
            <tbody>
              ${list
                .map(
                  (p) => `<tr>
                    <td><strong>${escapeHtml(p.title)}</strong>
                      <div style="font-size:0.76rem; color:var(--ink-muted);">${escapeHtml(p.circle_name || 'جميع الحلقات')}</div></td>
                    <td>${formatDateAr(p.date)}</td>
                    <td>${escapeHtml(p.place)}</td>
                    <td class="tabular">${p.target_count ?? '—'}</td>
                    <td class="tabular">${p.participants_count ?? '—'}</td>
                    <td>
                      <select class="form-control" data-status="${p.id}" aria-label="حالة التنفيذ" style="min-width:100px;">
                        ${Object.entries(STATUSES)
                          .map(([k, label]) => `<option value="${k}" ${p.status === k ? 'selected' : ''}>${label}</option>`)
                          .join('')}
                      </select>
                    </td>
                    <td><div style="display:flex; gap:4px;">
                      <button type="button" class="icon-btn" data-edit="${p.id}" title="تعديل">${icons.edit}</button>
                      <button type="button" class="icon-btn" data-del="${p.id}" title="حذف" style="color:var(--status-danger)">${icons.trash}</button>
                    </div></td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table></div></div>`
        : `<div class="card empty-state"><h4>${kind.empty}</h4></div>`
    }
  `;

  const find = (id) => list.find((p) => p.id === Number(id));
  const run = async (action) => {
    try {
      await action();
      reload();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  container.querySelector('#sp-add').addEventListener('click', () => openForm(null));
  container.querySelectorAll('[data-kind]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeKind = btn.dataset.kind;
      reload();
    });
  });
  container.querySelectorAll('[data-edit]').forEach((btn) => {
    btn.addEventListener('click', () => openForm(find(btn.dataset.edit)));
  });
  container.querySelectorAll('[data-status]').forEach((sel) => {
    sel.addEventListener('change', () => run(() => api.put(`/schedule-plans/${sel.dataset.status}`, { status: sel.value })));
  });
  container.querySelectorAll('[data-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (confirm('هل تريد حذف هذا السجل؟')) run(() => api.del(`/schedule-plans/${btn.dataset.del}`));
    });
  });
}
