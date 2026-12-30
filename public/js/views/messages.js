import { api } from '../api.js';
import { escapeHtml, formatDateAr, icons, openModal, showToast } from '../ui.js';

export async function renderMessagesView(container, ctx) {
  const { user, initialTab, updateBadges } = ctx;
  let activeTab = initialTab || 'notifications';
  let notificationCategory = 'all';

  async function loadAll() {
    const [notifications, messages, contacts, students, preferences, circles] = await Promise.all([
      api.get('/notifications'),
      api.get('/messages'),
      api.get('/contacts'),
      api.get('/students'),
      api.get('/notification-preferences'),
      api.get('/circles'),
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
      review: { label: 'مراجعة', badge: 'badge-info' },
      exam: { label: 'اختبار', badge: 'badge-gold' },
      certificate: { label: 'شهادة', badge: 'badge-success' },
      message: { label: 'رسالة', badge: 'badge-info' },
      plan: { label: 'خطة', badge: 'badge-neutral' },
      activity: { label: 'درس ونشاط', badge: 'badge-gold' },
      report: { label: 'تقرير', badge: 'badge-success' },
      admin: { label: 'إداري', badge: 'badge-neutral' },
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
          ${activeTab === 'notifications' ? `<button type="button" class="btn btn-secondary btn-sm" id="notification-settings-btn">${icons.bell} إعدادات الإشعارات</button>` : ''}
          ${activeTab === 'notifications' && user.role === 'teacher' ? `<button type="button" class="btn btn-primary btn-sm" id="send-notification-btn">${icons.send} إنشاء إشعار</button>` : ''}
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
            <div style="display:flex; gap:6px; flex-wrap:wrap; padding:10px 12px 4px;">
              ${[
                ['all', 'الكل'],
                ['attendance', 'الحضور'],
                ['recitation', 'الحفظ والتسميع'],
                ['review', 'المراجعة'],
                ['exam', 'الاختبارات'],
                ['activity', 'الدروس والأنشطة'],
                ['plan', 'الخطط'],
                ['report', 'التقارير'],
                ['admin', 'الإدارية'],
              ].map(([value, label]) => `<button type="button" class="btn ${notificationCategory === value ? 'btn-primary' : 'btn-secondary'} btn-sm" data-notification-category="${value}">${label}</button>`).join('')}
            </div>
            ${
              notifications.filter((n) => notificationCategory === 'all' || n.category === notificationCategory).length
                ? `<div class="item-list">
                  ${notifications
                    .filter((n) => notificationCategory === 'all' || n.category === notificationCategory)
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

    container.querySelectorAll('[data-notification-category]').forEach((btn) => {
      btn.addEventListener('click', () => {
        notificationCategory = btn.dataset.notificationCategory;
        loadAll();
      });
    });

    container.querySelector('#notification-settings-btn')?.addEventListener('click', () => {
      const enabled = new Set(preferences.enabled_categories?.split(',') || []);
      const settings = [
        ['attendance', 'الحضور والانضباط'],
        ['recitation', 'الحفظ والتسميع'],
        ['review', 'المراجعة'],
        ['exam', 'الاختبارات والنتائج'],
        ['activity', 'الدروس والأنشطة'],
        ['report', 'التقارير'],
        ['plan', 'الخطط والتقدم'],
        ['admin', 'الإشعارات الإدارية'],
      ];
      openModal({
        title: 'إعدادات الإشعارات',
        bodyHtml: `
          <form id="notification-settings-form">
            ${settings.map(([key, label]) => `
              <label class="form-group" style="display:flex; align-items:center; justify-content:space-between; gap:12px;">
                <span class="form-label" style="margin:0;">${label}</span>
                <input type="checkbox" name="enabled_categories" value="${key}" ${enabled.has(key) ? 'checked' : ''} />
              </label>
            `).join('')}
            <div class="form-grid">
              <div class="form-group"><label class="form-label">بداية الهدوء</label><input class="form-control" type="time" name="quiet_from" value="${escapeHtml(preferences.quiet_from || '22:00')}" /></div>
              <div class="form-group"><label class="form-label">نهاية الهدوء</label><input class="form-control" type="time" name="quiet_to" value="${escapeHtml(preferences.quiet_to || '07:00')}" /></div>
            </div>
            <label class="form-group" style="display:flex; align-items:center; justify-content:space-between; gap:12px;">
              <span class="form-label" style="margin:0;">إشعارات الهاتف</span>
              <input type="checkbox" name="mobile_enabled" ${Number(preferences.mobile_enabled) ? 'checked' : ''} />
            </label>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary" id="notif-settings-cancel">إلغاء</button>
              <button type="submit" class="btn btn-primary">${icons.check} حفظ الإعدادات</button>
            </div>
          </form>
        `,
        onMount: (root, close) => {
          root.querySelector('#notif-settings-cancel')?.addEventListener('click', close);
          root.querySelector('#notification-settings-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            const payload = {
              enabled_categories: fd.getAll('enabled_categories'),
              quiet_from: fd.get('quiet_from'),
              quiet_to: fd.get('quiet_to'),
              mobile_enabled: fd.has('mobile_enabled'),
            };
            try {
              await api.put('/notification-preferences', payload);
              if (payload.mobile_enabled && 'Notification' in window && Notification.permission === 'default') {
                Notification.requestPermission().catch?.(() => {});
              }
              showToast('تم حفظ إعدادات الإشعارات');
              close();
              loadAll();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      });
    });

    container.querySelector('#send-notification-btn')?.addEventListener('click', () => {
      openModal({
        title: 'إنشاء وإرسال إشعار',
        size: 'lg',
        bodyHtml: `
          <form id="send-notification-form">
            <div class="form-grid">
              <div class="form-group">
                <label class="form-label">المستلمون</label>
                <select class="form-control" name="audience" id="notif-audience" required>
                  <option value="student">طالب محدد</option>
                  <option value="parent">ولي أمر طالب محدد</option>
                  <option value="circle_students">جميع طلاب حلقة</option>
                  <option value="circle_parents">جميع أولياء أمور حلقة</option>
                  <option value="general">إعلان عام</option>
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">نوع الإشعار</label>
                <select class="form-control" name="category">
                  <option value="attendance">الحضور والانضباط</option>
                  <option value="recitation">الحفظ والتسميع</option>
                  <option value="review">المراجعة</option>
                  <option value="exam">الاختبارات والنتائج</option>
                  <option value="activity">الدروس والأنشطة</option>
                  <option value="report">التقارير</option>
                  <option value="admin">إداري</option>
                </select>
              </div>
              <div class="form-group full" id="notif-student-group">
                <label class="form-label">الطالب</label>
                <select class="form-control" name="student_id">
                  ${students.map((s) => `<option value="${s.id}">${escapeHtml(s.full_name)}</option>`).join('')}
                </select>
              </div>
              <div class="form-group full" id="notif-circle-group" style="display:none;">
                <label class="form-label">الحلقة</label>
                <select class="form-control" name="circle_id">
                  ${circles.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('')}
                </select>
              </div>
              <div class="form-group full"><label class="form-label">عنوان الإشعار</label><input class="form-control" name="title" required placeholder="مثال: تذكير بموعد الاختبار" /></div>
              <div class="form-group full"><label class="form-label">نص الإشعار</label><textarea class="form-control" name="body" rows="4" required placeholder="اكتب تفاصيل الإشعار..."></textarea></div>
              <div class="form-group full"><label class="form-label">جدولة الإرسال (اختياري)</label><input class="form-control" type="datetime-local" name="send_at" /></div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary" id="send-notif-cancel">إلغاء</button>
              <button type="submit" class="btn btn-primary">${icons.send} إرسال الإشعار</button>
            </div>
          </form>
        `,
        onMount: (root, close) => {
          const audience = root.querySelector('#notif-audience');
          const studentGroup = root.querySelector('#notif-student-group');
          const circleGroup = root.querySelector('#notif-circle-group');
          const updateAudience = () => {
            const value = audience.value;
            studentGroup.style.display = value === 'student' || value === 'parent' ? '' : 'none';
            circleGroup.style.display = value === 'circle_students' || value === 'circle_parents' ? '' : 'none';
          };
          audience.addEventListener('change', updateAudience);
          updateAudience();
          root.querySelector('#send-notif-cancel')?.addEventListener('click', close);
          root.querySelector('#send-notification-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const payload = Object.fromEntries(new FormData(e.target).entries());
            try {
              const result = await api.post('/notifications/send', payload);
              showToast(result.scheduled ? 'تم جدولة الإشعار بنجاح' : `تم إرسال الإشعار إلى ${result.recipients} مستلم`);
              close();
              loadAll();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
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
