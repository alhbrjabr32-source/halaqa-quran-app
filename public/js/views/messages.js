import { api } from '../api.js';
import { escapeHtml, formatDateAr, icons, openModal, showToast } from '../ui.js';

export async function renderMessagesView(container, ctx) {
  const { user, initialTab, updateBadges } = ctx;
  let activeTab = initialTab || 'notifications';

  async function loadAll() {
    const [notifications, messages, contacts, students] = await Promise.all([
      api.get('/notifications'),
      api.get('/messages'),
      api.get('/contacts'),
      api.get('/students'),
    ]);

    const unreadN = notifications.filter((n) => !n.is_read).length;
    const unreadM = messages.filter((m) => !m.is_read && m.recipient_id === user.id).length;
    updateBadges(unreadN, unreadM);

    function openComposeModal(prefillRecipient = null, prefillSubject = '') {
      openModal({
        title: 'إرسال رسالة جديدة',
        bodyHtml: `
          <form id="msg-form">
            <div class="form-group">
              <label class="form-label">إلى</label>
              <select class="form-control" name="recipient_id" required>
                ${
                  contacts.length
                    ? contacts
                        .map(
                          (c) => `<option value="${c.id}" ${Number(prefillRecipient) === c.id ? 'selected' : ''}>${escapeHtml(c.name)} (${escapeHtml(c.email)})</option>`
                        )
                        .join('')
                    : `<option value="">لا توجد جهات تواصل متاحة</option>`
                }
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">متعلقة بالطالب (اختياري)</label>
              <select class="form-control" name="student_id">
                <option value="">عام</option>
                ${students.map((s) => `<option value="${s.id}">${escapeHtml(s.full_name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">العنوان</label>
              <input class="form-control" name="subject" required value="${escapeHtml(prefillSubject)}" placeholder="مثال: متابعة مراجعة السورة" />
            </div>
            <div class="form-group">
              <label class="form-label">نص الرسالة</label>
              <textarea class="form-control" name="body" required placeholder="اكتب رسالتك هنا..."></textarea>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary" id="ms-cancel">إلغاء</button>
              <button type="submit" class="btn btn-primary" ${contacts.length ? '' : 'disabled'}>${icons.send} إرسال الرسالة</button>
            </div>
          </form>
        `,
        onMount: (root, close) => {
          root.querySelector('#ms-cancel')?.addEventListener('click', close);
          root.querySelector('#msg-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const payload = Object.fromEntries(new FormData(e.target).entries());
            try {
              await api.post('/messages', payload);
              showToast('تم إرسال الرسالة بنجاح');
              close();
              activeTab = 'messages';
              loadAll();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      });
    }

    const catLabel = {
      attendance: { label: 'حضور', badge: 'badge-warning' },
      recitation: { label: 'تسميع', badge: 'badge-emerald' },
      exam: { label: 'اختبار', badge: 'badge-gold' },
      certificate: { label: 'شهادة', badge: 'badge-success' },
      message: { label: 'رسالة', badge: 'badge-info' },
      plan: { label: 'خطة', badge: 'badge-neutral' },
      general: { label: 'عام', badge: 'badge-neutral' },
    };

    container.innerHTML = `
      <div class="section-header">
        <div>
          <h2 class="section-title">الإشعارات والتواصل</h2>
          <p class="section-desc">تنبيهات الحضور والتسميع والاختبارات ورسائل المعلم وولي الأمر</p>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          ${
            activeTab === 'notifications' && unreadN > 0
              ? `<button type="button" class="btn btn-secondary btn-sm" id="read-all-notifs">تحديد الكل كمقروء</button>`
              : ''
          }
          <button type="button" class="btn btn-primary btn-sm" id="compose-msg-btn">${icons.send} رسالة جديدة</button>
        </div>
      </div>

      <div class="view-tabs">
        <button type="button" class="view-tab ${activeTab === 'notifications' ? 'active' : ''}" data-msg-tab="notifications">
          الإشعارات ${unreadN > 0 ? `(${unreadN})` : ''}
        </button>
        <button type="button" class="view-tab ${activeTab === 'messages' ? 'active' : ''}" data-msg-tab="messages">
          الرسائل ${unreadM > 0 ? `(${unreadM})` : ''}
        </button>
      </div>

      ${
        activeTab === 'notifications'
          ? `
          <div class="card">
            ${
              notifications.length
                ? `<div class="item-list">
                  ${notifications
                    .map((n) => {
                      const cat = catLabel[n.category] || catLabel.general;
                      return `
                      <div class="list-row ${n.is_read ? '' : 'unread-row'}" style="padding:14px 12px; border-radius:var(--radius-sm); margin-bottom:6px; border-bottom:1px solid var(--border-subtle);">
                        <div style="flex:1;">
                          <div style="display:flex; align-items:center; gap:8px; margin-bottom:4px; flex-wrap:wrap;">
                            <span class="badge ${cat.badge}">${cat.label}</span>
                            <strong style="color:var(--emerald-900);">${escapeHtml(n.title)}</strong>
                            ${n.is_read ? '' : `<span class="badge badge-danger" style="font-size:0.68rem;">جديد</span>`}
                          </div>
                          <div style="font-size:0.88rem; color:var(--ink-secondary);">${escapeHtml(n.body)}</div>
                          <div style="font-size:0.75rem; color:var(--ink-muted); margin-top:4px;">${formatDateAr(n.created_at)}</div>
                        </div>
                        ${
                          !n.is_read
                            ? `<button type="button" class="btn btn-ghost btn-sm" data-read-notif="${n.id}">تمت القراءة</button>`
                            : ''
                        }
                      </div>`;
                    })
                    .join('')}
                </div>`
                : `<div class="empty-state">لا توجد إشعارات حاليًا.</div>`
            }
          </div>
        `
          : `
          <div style="display:flex; flex-direction:column; gap:12px;">
            ${
              messages.length
                ? messages
                    .map((m) => {
                      const isIncoming = m.recipient_id === user.id;
                      const otherId = isIncoming ? m.sender_id : m.recipient_id;
                      const otherName = isIncoming ? m.sender_name : m.recipient_name;
                      return `
                      <div class="card ${isIncoming && !m.is_read ? 'unread-row' : ''}">
                        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px; margin-bottom:8px;">
                          <div>
                            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                              <span class="badge ${isIncoming ? 'badge-info' : 'badge-emerald'}">${isIncoming ? 'واردة' : 'صادرة'}</span>
                              <strong>${escapeHtml(m.subject)}</strong>
                              ${isIncoming && !m.is_read ? `<span class="badge badge-danger">غير مقروءة</span>` : ''}
                            </div>
                            <div style="font-size:0.82rem; color:var(--ink-muted); margin-top:3px;">
                              ${isIncoming ? 'من' : 'إلى'}: <strong>${escapeHtml(otherName)}</strong>
                              ${m.student_name ? ` • الطالب: ${escapeHtml(m.student_name)}` : ''}
                              • ${formatDateAr(m.created_at)}
                            </div>
                          </div>
                          <div style="display:flex; gap:6px;">
                            ${
                              isIncoming && !m.is_read
                                ? `<button type="button" class="btn btn-secondary btn-sm" data-read-msg="${m.id}">تحديد كمقروءة</button>`
                                : ''
                            }
                            <button type="button" class="btn btn-ghost btn-sm" data-reply-id="${otherId}" data-reply-subject="رد: ${escapeHtml(m.subject)}">رد</button>
                          </div>
                        </div>
                        <p style="font-size:0.92rem; color:var(--ink-primary); line-height:1.75;">${escapeHtml(m.body)}</p>
                      </div>`;
                    })
                    .join('')
                : `<div class="card empty-state"><h4>لا توجد رسائل بعد</h4><p>تواصل مباشرة مع المعلم أو ولي الأمر من خلال زر "رسالة جديدة".</p></div>`
            }
          </div>
        `
      }
    `;

    container.querySelectorAll('[data-msg-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.msgTab;
        loadAll();
      });
    });

    container.querySelector('#compose-msg-btn')?.addEventListener('click', () => openComposeModal());
    container.querySelector('#read-all-notifs')?.addEventListener('click', async () => {
      await api.post('/notifications/read-all');
      showToast('تم تحديد جميع الإشعارات كمقروءة');
      loadAll();
    });
    container.querySelectorAll('[data-read-notif]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api.post(`/notifications/${btn.dataset.readNotif}/read`);
        loadAll();
      });
    });
    container.querySelectorAll('[data-read-msg]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api.post(`/messages/${btn.dataset.readMsg}/read`);
        loadAll();
      });
    });
    container.querySelectorAll('[data-reply-id]').forEach((btn) => {
      btn.addEventListener('click', () => openComposeModal(btn.dataset.replyId, btn.dataset.replySubject));
    });
  }

  await loadAll();
}
