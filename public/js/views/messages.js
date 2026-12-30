import { api } from '../api.js';
import { escapeHtml, formatDateAr, icons, openModal, showToast } from '../ui.js';

const CHAT_QUEUE_KEY = 'sajill_chat_pending';

function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/);
  return parts.slice(0, 2).map((part) => part[0]).join('');
}

function formatTime(value) {
  if (!value) return '';
  const date = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' });
}

function dateKey(value) {
  if (!value) return '';
  return String(value).slice(0, 10);
}

function formatDay(value) {
  const key = dateKey(value);
  if (!key) return '';
  const today = new Date();
  const target = new Date(`${key}T12:00:00`);
  if (key === today.toISOString().slice(0, 10)) return 'اليوم';
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (key === yesterday.toISOString().slice(0, 10)) return 'أمس';
  return target.toLocaleDateString('ar-SA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function getPendingQueue() {
  try {
    return JSON.parse(localStorage.getItem(CHAT_QUEUE_KEY) || '[]');
  } catch {
    return [];
  }
}

function setPendingQueue(queue) {
  localStorage.setItem(CHAT_QUEUE_KEY, JSON.stringify(queue));
}

export async function renderMessagesView(container, ctx) {
  const { user, initialTab, updateBadges } = ctx;
  let activeTab = initialTab || 'chats';
  let notificationCategory = 'all';
  let conversations = [];
  let contacts = [];
  let notifications = [];
  let messages = [];
  let students = [];
  let circles = [];
  let preferences = {};
  let selectedConversationId = null;
  let chatSearch = '';
  let messageSearch = '';
  let replyTo = null;
  let loadingChat = false;
  let typingUsers = [];
  let pollTimer = null;
  let conversationTab = 'all';
  let selectedMessages = new Set();
  let contextMenuMessage = null;

  async function loadConversations() {
    conversations = await api.get(`/conversations?q=${encodeURIComponent(chatSearch)}&tab=${conversationTab}`);
  }

  async function loadChat(conversationId, markRead = true) {
    if (!conversationId) {
      messages = [];
      typingUsers = [];
      return;
    }
    selectedConversationId = conversationId;
    loadingChat = true;
    try {
      const data = await api.get(`/conversations/${conversationId}/messages`);
      messages = data.messages || [];
      typingUsers = data.typing || [];
      if (markRead) await api.post(`/conversations/${conversationId}/read`);
    } finally {
      loadingChat = false;
    }
  }

  async function flushPending() {
    if (!navigator.onLine) return;
    const queue = getPendingQueue();
    if (!queue.length) return;
    const remaining = [];
    for (const item of queue) {
      try {
        await api.post(`/conversations/${item.conversationId}/messages`, {
          body: item.body,
          reply_to_id: item.replyToId || null,
          client_id: item.clientId,
        });
      } catch {
        remaining.push(item);
      }
    }
    setPendingQueue(remaining);
    if (queue.length !== remaining.length) {
      showToast('تم إرسال الرسائل المعلقة');
      await loadAll(false);
    }
  }

  function openComposer() {
    openModal({
      title: 'محادثة جديدة',
      bodyHtml: `
        <form id="chat-create-form">
          ${user.role === 'teacher' ? `
            <div class="form-group">
              <label class="form-label">نوع المحادثة</label>
              <select class="form-control" name="conversation_type" id="conversation-type">
                <option value="direct">محادثة خاصة</option>
                <option value="group">محادثة جماعية للحلقة</option>
              </select>
            </div>
          ` : ''}
          <div class="form-group" id="chat-contact-group">
            <label class="form-label">جهة الاتصال</label>
            <select class="form-control" name="recipient_id" id="chat-recipient">
              ${contacts.length
                ? contacts.map((contact) =>
                    `<option value="${contact.id}">${escapeHtml(contact.name)} — ${escapeHtml(contact.role === 'teacher' ? 'معلم' : contact.role === 'student' ? 'طالب' : 'ولي أمر')}</option>`
                  ).join('')
                : '<option value="">لا توجد جهات تواصل متاحة</option>'}
            </select>
          </div>
          <div class="form-group" id="chat-circle-group" style="display:none;">
            <label class="form-label">الحلقة</label>
            <select class="form-control" name="circle_id">
              ${circles.map((circle) => `<option value="${circle.id}">${escapeHtml(circle.name)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group" id="chat-group-title" style="display:none;">
            <label class="form-label">اسم المحادثة</label>
            <input class="form-control" name="title" placeholder="مثال: حلقة عمر بن الخطاب" />
          </div>
          <div class="form-group">
            <label class="form-label">متعلقة بالطالب (اختياري)</label>
            <select class="form-control" name="student_id">
              <option value="">عام</option>
              ${students.map((student) => `<option value="${student.id}">${escapeHtml(student.full_name)}</option>`).join('')}
            </select>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" id="chat-create-cancel">إلغاء</button>
            <button type="submit" class="btn btn-primary" ${contacts.length || user.role === 'teacher' ? '' : 'disabled'}>${icons.send} بدء المحادثة</button>
          </div>
        </form>
      `,
      onMount: (root, close) => {
        root.querySelector('#chat-create-cancel')?.addEventListener('click', close);
        const typeSelect = root.querySelector('#conversation-type');
        if (typeSelect) {
          const updateType = () => {
            const group = typeSelect.value === 'group';
            root.querySelector('#chat-contact-group').style.display = group ? 'none' : '';
            root.querySelector('#chat-circle-group').style.display = group ? '' : 'none';
            root.querySelector('#chat-group-title').style.display = group ? '' : 'none';
          };
          typeSelect.addEventListener('change', updateType);
          updateType();
        }
        root.querySelector('#chat-create-form')?.addEventListener('submit', async (event) => {
          event.preventEvent?.();
          event.preventDefault();
          const payload = Object.fromEntries(new FormData(event.target).entries());
          try {
            const conversation = await api.post('/conversations', {
              type: payload.conversation_type || 'direct',
              recipient_id: payload.recipient_id ? Number(payload.recipient_id) : null,
              circle_id: payload.circle_id ? Number(payload.circle_id) : null,
              title: payload.title,
              student_id: payload.student_id ? Number(payload.student_id) : null,
            });
            close();
            await loadAll(false);
            selectedConversationId = conversation.id;
            await loadChat(conversation.id);
            render();
          } catch (error) {
            showToast(error.message, 'error');
          }
        });
      },
    });
  }

  function openMessageMenu(messageId) {
    const message = messages.find((item) => item.id === messageId);
    if (!message) return;
    openModal({
      title: 'خيارات الرسالة',
      bodyHtml: `
        <div class="message-action-list">
          <button type="button" class="message-action" data-msg-action="reply">↩ <span>رد</span></button>
          <button type="button" class="message-action" data-msg-action="copy">⧉ <span>نسخ النص</span></button>
          <button type="button" class="message-action" data-msg-action="forward">➤ <span>إعادة توجيه</span></button>
          ${message.sender_id === user.id ? '<button type="button" class="message-action" data-msg-action="pin">📌 <span>تثبيت / إلغاء التثبيت</span></button>' : ''}
          <button type="button" class="message-action danger" data-msg-action="delete">🗑 <span>حذف</span></button>
        </div>
      `,
      onMount: (root, close) => {
        root.querySelectorAll('[data-msg-action]').forEach((button) => {
          button.addEventListener('click', async () => {
            const action = button.dataset.msgAction;
            if (action === 'reply') {
              replyTo = message;
              close();
              render();
              container.querySelector('#chat-text-input')?.focus();
            } else if (action === 'copy') {
              try { await navigator.clipboard.writeText(message.body); } catch {}
              showToast('تم نسخ النص');
              close();
            } else if (action === 'pin') {
              await api.post(`/conversation-messages/${messageId}/pin`, { pinned: !message.is_pinned });
              close();
              await loadChat(selectedConversationId);
              render();
            } else if (action === 'forward') {
              close();
              openForwardModal(message);
            } else if (action === 'delete') {
              close();
              openDeleteModal(message);
            }
          });
        });
      },
    });
  }

  function openForwardModal(message) {
    openModal({
      title: 'إعادة توجيه إلى',
      bodyHtml: `
        <div class="forward-list">
          ${conversations.map((conversation) => `
            <button type="button" class="forward-conversation" data-forward-conversation="${conversation.id}">
              ${escapeHtml(conversation.title || 'محادثة')}
            </button>
          `).join('')}
        </div>
      `,
      onMount: (root, close) => {
        root.querySelectorAll('[data-forward-conversation]').forEach((button) => {
          button.addEventListener('click', async () => {
            await api.post(`/conversation-messages/${message.id}/forward`, {
              conversation_id: Number(button.dataset.forwardConversation),
            });
            showToast('تمت إعادة توجيه الرسالة');
            close();
            await loadAll(true);
            render();
          });
        });
      },
    });
  }

  function openDeleteModal(message) {
    openModal({
      title: 'حذف الرسالة',
      bodyHtml: `
        <div class="delete-message-actions">
          ${message.sender_id === user.id ? '<button type="button" class="btn btn-danger" data-delete-scope="everyone">حذف للجميع</button>' : ''}
          <button type="button" class="btn btn-secondary" data-delete-scope="me">حذف من عندي</button>
        </div>
      `,
      onMount: (root, close) => {
        root.querySelectorAll('[data-delete-scope]').forEach((button) => {
          button.addEventListener('click', async () => {
            await api.post(`/conversation-messages/${message.id}/delete`, { scope: button.dataset.deleteScope });
            close();
            await loadChat(selectedConversationId);
            render();
          });
        });
      },
    });
  }

  function openNotificationSettings() {
    const enabled = new Set(preferences.enabled_categories?.split(',') || []);
    const settings = [
      ['attendance', 'الحضور والانضباط'],
      ['recitation', 'الحفظ والتسميع'],
      ['review', 'المراجعة'],
      ['exam', 'الاختبارات والنتائج'],
      ['activity', 'الدروس والأنشطة'],
      ['report', 'التقارير'],
      ['plan', 'الخطط والتقدم'],
      ['message', 'المحادثات والرسائل'],
      ['admin', 'الإشعارات الإدارية'],
    ];
    openModal({
      title: 'إعدادات الإشعارات',
      bodyHtml: `
        <form id="notification-settings-form">
          ${settings.map(([key, label]) => `
            <label class="form-group chat-setting-row">
              <span class="form-label">${label}</span>
              <input type="checkbox" name="enabled_categories" value="${key}" ${enabled.has(key) ? 'checked' : ''} />
            </label>
          `).join('')}
          <div class="form-grid">
            <div class="form-group"><label class="form-label">بداية الهدوء</label><input class="form-control" type="time" name="quiet_from" value="${escapeHtml(preferences.quiet_from || '22:00')}" /></div>
            <div class="form-group"><label class="form-label">نهاية الهدوء</label><input class="form-control" type="time" name="quiet_to" value="${escapeHtml(preferences.quiet_to || '07:00')}" /></div>
          </div>
          <div class="chat-privacy-settings">
            <div class="form-group">
              <label class="form-label">آخر ظهور</label>
              <select class="form-control" name="privacy_last_seen">
                <option value="contacts">جهات التواصل فقط</option>
                <option value="everyone">الجميع</option>
                <option value="nobody">لا أحد</option>
              </select>
            </div>
            <label class="chat-setting-row"><span class="form-label">مؤشرات القراءة</span><input type="checkbox" name="privacy_read_receipts" checked /></label>
            <label class="chat-setting-row"><span class="form-label">إشعارات المحادثات</span><input type="checkbox" name="chat_notifications" checked /></label>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" id="notif-settings-cancel">إلغاء</button>
            <button type="submit" class="btn btn-primary">${icons.check} حفظ الإعدادات</button>
          </div>
        </form>
      `,
      onMount: (root, close) => {
        root.querySelector('#notif-settings-cancel')?.addEventListener('click', close);
        root.querySelector('#notification-settings-form')?.addEventListener('submit', async (event) => {
          event.preventDefault();
          const form = new FormData(event.target);
          try {
            await api.put('/notification-preferences', {
              enabled_categories: form.getAll('enabled_categories'),
              quiet_from: form.get('quiet_from'),
              quiet_to: form.get('quiet_to'),
              mobile_enabled: preferences.mobile_enabled ?? 1,
            });
            await api.put('/chat-privacy', {
              privacy_last_seen: form.get('privacy_last_seen'),
              privacy_read_receipts: form.has('privacy_read_receipts'),
              privacy_who_can_chat: 'role',
              privacy_group_invites: form.has('chat_notifications') ? 'contacts' : 'nobody',
            });
            showToast('تم حفظ إعدادات الإشعارات');
            close();
            await loadAll(false);
          } catch (error) {
            showToast(error.message, 'error');
          }
        });
      },
    });
  }

  async function sendMessage() {
    const input = container.querySelector('#chat-text-input');
    if (!input || !selectedConversationId) return;
    const body = input.value.trim();
    if (!body) return;
    const clientId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const replyToId = replyTo?.id || null;
    const replySnapshot = replyTo ? { ...replyTo } : null;
    input.value = '';
    replyTo = null;
    render();

    if (!navigator.onLine) {
      const queue = getPendingQueue();
      queue.push({ conversationId: selectedConversationId, body, replyToId, clientId });
      setPendingQueue(queue);
      messages.push({
        id: `pending-${clientId}`,
        conversation_id: selectedConversationId,
        sender_id: user.id,
        sender_name: user.name,
        body,
        reply_to_id: replyToId,
        reply_id: replyToId,
        reply_body: replySnapshot?.body || '',
        reply_sender_name: replySnapshot?.sender_name || '',
        created_at: new Date().toISOString(),
      });
      render();
      showToast('أنت غير متصل؛ ستُرسل الرسالة عند عودة الاتصال');
      await loadAll(false);
      return;
    }

    try {
      await api.post(`/conversations/${selectedConversationId}/messages`, {
        body,
        reply_to_id: replyToId,
        client_id: clientId,
      });
      await loadChat(selectedConversationId);
      await loadConversations();
      render();
    } catch {
      const queue = getPendingQueue();
      queue.push({ conversationId: selectedConversationId, body, replyToId, clientId });
      setPendingQueue(queue);
      messages.push({
        id: `pending-${clientId}`,
        conversation_id: selectedConversationId,
        sender_id: user.id,
        sender_name: user.name,
        body,
        reply_to_id: replyToId,
        reply_id: replyToId,
        reply_body: replySnapshot?.body || '',
        reply_sender_name: replySnapshot?.sender_name || '',
        created_at: new Date().toISOString(),
      });
      render();
      showToast('تعذر الإرسال؛ ستُحاول إعادة إرسال الرسالة تلقائياً');
    }
  }

  async function loadAll(refreshChat = true) {
    const [notificationRows, conversationRows, contactRows, studentRows, preferenceRow, circleRows, messageRows] =
      await Promise.all([
        api.get('/notifications'),
        api.get(`/conversations?q=${encodeURIComponent(chatSearch)}&tab=${conversationTab}`),
        api.get('/contacts'),
        api.get('/students'),
        api.get('/notification-preferences'),
        api.get('/circles'),
        api.get('/messages'),
      ]);
    notifications = notificationRows;
    conversations = conversationRows;
    contacts = contactRows;
    students = studentRows;
    preferences = preferenceRow;
    circles = circleRows;
    messages = messageRows;
    const unreadNotifications = notifications.filter((item) => !item.is_read).length;
    const unreadMessages = conversations.reduce((sum, item) => sum + Number(item.unread_count || 0), 0);
    updateBadges(unreadNotifications, unreadMessages);
    if (refreshChat && selectedConversationId) await loadChat(selectedConversationId);
  }

  function messageStatus(message) {
    if (message.sender_id !== user.id) return '';
    if (message.read_at) return '✓✓';
    if (message.delivered_at) return '✓✓';
    return '✓';
  }

  function render() {
    const selected = conversations.find((item) => item.id === selectedConversationId);
    const unreadNotifications = notifications.filter((item) => !item.is_read).length;

    container.innerHTML = `
      <div class="section-header chat-section-header">
        <div>
          <h2 class="section-title">المحادثات والإشعارات</h2>
          <p class="section-desc">تواصل نصي آمن ومنظم بين أفراد الحلقة</p>
        </div>
        <div class="chat-header-actions">
          ${activeTab === 'notifications' ? `<button type="button" class="btn btn-secondary btn-sm" id="notification-settings-btn">${icons.bell} إعدادات الإشعارات</button>` : ''}
          ${activeTab === 'chats' ? `<button type="button" class="btn btn-primary btn-sm" id="new-chat-btn">${icons.plus} محادثة جديدة</button>` : ''}
        </div>
      </div>

      <div class="view-tabs">
        <button type="button" class="view-tab ${activeTab === 'chats' ? 'active' : ''}" data-main-tab="chats">
          المحادثات ${conversations.reduce((sum, item) => sum + Number(item.unread_count || 0), 0) ? `(${conversations.reduce((sum, item) => sum + Number(item.unread_count || 0), 0)})` : ''}
        </button>
        <button type="button" class="view-tab ${activeTab === 'notifications' ? 'active' : ''}" data-main-tab="notifications">
          الإشعارات ${unreadNotifications ? `(${unreadNotifications})` : ''}
        </button>
      </div>

      ${activeTab === 'notifications' ? renderNotifications() : renderChats(selected)}
    `;

    bind();
  }

  function renderNotifications() {
    const catLabel = {
      attendance: ['حضور', 'badge-warning'],
      recitation: ['تسميع', 'badge-emerald'],
      review: ['مراجعة', 'badge-info'],
      exam: ['اختبار', 'badge-gold'],
      certificate: ['شهادة', 'badge-success'],
      message: ['محادثة', 'badge-info'],
      plan: ['خطة', 'badge-neutral'],
      activity: ['درس ونشاط', 'badge-gold'],
      report: ['تقرير', 'badge-success'],
      admin: ['إداري', 'badge-neutral'],
      general: ['عام', 'badge-neutral'],
    };
    const filtered = notifications.filter((item) => notificationCategory === 'all' || item.category === notificationCategory);
    return `
      <div class="card notification-center">
        <div class="notification-filter-row">
          ${[['all','الكل'],['attendance','الحضور'],['recitation','الحفظ'],['review','المراجعة'],['exam','الاختبارات'],['activity','الأنشطة'],['message','المحادثات'],['report','التقارير']].map(([value,label]) =>
            `<button type="button" class="btn ${notificationCategory === value ? 'btn-primary' : 'btn-secondary'} btn-sm" data-notification-category="${value}">${label}</button>`
          ).join('')}
          ${notifications.some((item) => !item.is_read) ? '<button type="button" class="btn btn-ghost btn-sm" id="read-all-notifs">تحديد الكل كمقروء</button>' : ''}
        </div>
        ${filtered.length ? filtered.map((item) => {
          const [label, badge] = catLabel[item.category] || catLabel.general;
          return `
            <div class="notification-row ${item.is_read ? '' : 'unread-row'}" data-notification-id="${item.id}">
              <div class="notification-row-main">
                <span class="badge ${badge}">${label}</span>
                <strong>${escapeHtml(item.title)}</strong>
                <p>${escapeHtml(item.body)}</p>
                <time>${escapeHtml(formatDateAr(item.created_at))}</time>
              </div>
              ${item.is_read ? '' : `<button type="button" class="btn btn-ghost btn-sm" data-read-notification="${item.id}">تمت القراءة</button>`}
            </div>
          `;
        }).join('') : '<div class="empty-state"><h4>لا توجد إشعارات</h4></div>'}
      </div>
    `;
  }

  function renderChats(selected) {
    const filteredConversations = conversations.filter((conversation) =>
      !chatSearch || `${conversation.title || ''} ${conversation.last_message || ''}`.toLowerCase().includes(chatSearch.toLowerCase())
    );
    const visibleMessages = messageSearch
      ? messages.filter((message) => message.body.toLowerCase().includes(messageSearch.toLowerCase()))
      : messages;

    let lastDay = '';
    const messageMarkup = visibleMessages.map((message) => {
      const day = dateKey(message.created_at);
      const dayMarker = day !== lastDay
        ? `<div class="chat-day-divider"><span>${formatDay(message.created_at)}</span></div>`
        : '';
      lastDay = day;
      const outgoing = message.sender_id === user.id;
      const reply = message.reply_id
        ? `<div class="chat-reply-preview"><strong>${escapeHtml(message.reply_sender_name || '')}</strong><span>${escapeHtml(message.reply_body || '')}</span></div>`
        : '';
      return `
        ${dayMarker}
        <div class="chat-message-row ${outgoing ? 'outgoing' : 'incoming'}">
          <div class="chat-bubble ${selectedMessages.has(message.id) ? 'selected' : ''}" data-message-id="${message.id}" data-message-body="${escapeHtml(message.body)}">
            ${!outgoing && selected?.type === 'group' ? `<strong class="chat-sender-name">${escapeHtml(message.sender_name)}</strong>` : ''}
            ${reply}
            ${message.forwarded ? '<span class="forwarded-label">تمت إعادة التوجيه</span>' : ''}
            <div class="chat-message-text ${message.deleted_at ? 'deleted' : ''}">${message.deleted_at ? 'تم حذف هذه الرسالة' : escapeHtml(message.body)}</div>
            <div class="chat-message-meta">
              <time>${formatTime(message.created_at)}</time>
              ${outgoing ? `<span class="chat-status ${message.read_at ? 'read' : ''}" title="${message.read_at ? 'تمت القراءة' : message.delivered_at ? 'تم الاستلام' : 'تم الإرسال'}">${messageStatus(message)}</span>` : ''}
              <button type="button" class="chat-reply-button" data-reply-message="${message.id}" title="رد">↩</button>
            </div>
          </div>
        </div>
      `;
    }).join('');

    return `
      <div class="chat-tabs" role="tablist">
        ${[
          ['all','الكل'],
          ['unread','غير المقروءة'],
          ['favorite','المفضلة'],
          ['groups','المجموعات'],
          ['archived','المؤرشفة'],
        ].map(([tab,label]) => `<button type="button" class="${conversationTab === tab ? 'active' : ''}" data-conversation-tab="${tab}">${label}</button>`).join('')}
      </div>
      <div class="chat-shell">
        <aside class="chat-sidebar">
          <div class="chat-search">
            ${icons.search || icons.message}
            <input type="search" id="chat-search-input" value="${escapeHtml(chatSearch)}" placeholder="ابحث عن محادثة أو رسالة..." />
          </div>
          <div class="chat-list">
            ${filteredConversations.length ? filteredConversations.map((conversation) => `
              <button type="button" class="chat-conversation ${conversation.id === selectedConversationId ? 'active' : ''}" data-conversation-id="${conversation.id}">
                <div class="chat-avatar">${escapeHtml(initials(conversation.title))}</div>
                <div class="chat-conversation-copy">
                  <div class="chat-conversation-top">
                    <strong>${escapeHtml(conversation.title || 'محادثة خاصة')}</strong>
                    ${conversation.last_message_at ? `<time>${formatTime(conversation.last_message_at)}</time>` : ''}
                  </div>
                  <div class="chat-conversation-bottom">
                    <span>${escapeHtml(conversation.last_message || 'ابدأ المحادثة')}</span>
                    ${Number(conversation.unread_count) ? `<b>${conversation.unread_count}</b>` : ''}
                  </div>
                </div>
                ${conversation.is_pinned ? '<span class="chat-pin" title="محادثة مثبتة">📌</span>' : ''}
                ${conversation.is_muted ? '<span class="chat-muted" title="الإشعارات مكتومة">🔕</span>' : ''}
              </button>
            `).join('') : '<div class="empty-state chat-empty"><h4>لا توجد محادثات</h4><p>ابدأ محادثة جديدة من الزر أعلاه.</p></div>'}
          </div>
        </aside>

        <section class="chat-panel">
          ${selected ? `
            <header class="chat-panel-header">
              <div class="chat-avatar small">${escapeHtml(initials(selected.title))}</div>
              <button type="button" class="chat-panel-person" id="chat-info-btn">
                <strong>${escapeHtml(selected.title || 'محادثة خاصة')}</strong>
                <span>${selected.type === 'group' ? 'محادثة جماعية للحلقة' : typingUsers.length ? `${escapeHtml(typingUsers.map((person) => person.name).join('، '))} يكتب الآن…` : 'متصل في سجل المحادثات'}</span>
              </button>
              <label class="chat-message-search">${icons.search || icons.message}<input type="search" id="message-search-input" value="${escapeHtml(messageSearch)}" placeholder="بحث في المحادثة" /></label>
              <button type="button" class="icon-btn" id="mute-chat-btn" title="${selected.is_muted ? 'إلغاء كتم المحادثة' : 'كتم المحادثة'}">${selected.is_muted ? '🔕' : '🔔'}</button>
              <button type="button" class="icon-btn" id="pin-chat-btn" title="${selected.is_pinned ? 'إلغاء التثبيت' : 'تثبيت المحادثة'}">📌</button>
              <button type="button" class="icon-btn" id="favorite-chat-btn" title="${selected.is_favorite ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}">${selected.is_favorite ? '★' : '☆'}</button>
              <button type="button" class="icon-btn" id="archive-chat-btn" title="${selected.is_archived ? 'إلغاء الأرشفة' : 'أرشفة المحادثة'}">${selected.is_archived ? '♲' : '▣'}</button>
            </header>
            <div class="chat-messages" id="chat-messages">
              ${loadingChat ? '<div class="chat-loading">جارِ تحميل المحادثة…</div>' : messageMarkup || '<div class="empty-state chat-empty"><h4>لا توجد رسائل بعد</h4><p>اكتب أول رسالة لبدء المحادثة.</p></div>'}
            </div>
            ${replyTo ? `<div class="chat-reply-bar"><div><strong>رد على ${escapeHtml(replyTo.sender_name || 'الرسالة')}</strong><span>${escapeHtml(replyTo.body)}</span></div><button type="button" id="cancel-reply">×</button></div>` : ''}
            <div class="chat-compose">
              <button type="button" class="chat-emoji-btn" id="chat-emoji-btn" title="رموز تعبيرية">😊</button>
              <textarea id="chat-text-input" rows="1" maxlength="5000" dir="rtl" placeholder="اكتب رسالة..."></textarea>
              <button type="button" class="chat-send-btn" id="chat-send-btn" title="إرسال">${icons.send}</button>
            </div>
          ` : `
            <div class="chat-placeholder">
              <div class="chat-placeholder-icon">${icons.message}</div>
              <h3>اختر محادثة</h3>
              <p>أو أنشئ محادثة جديدة للتواصل مع المعلمين وأولياء الأمور والطلاب المصرح لهم.</p>
            </div>
          `}
        </section>
      </div>
    `;
  }

  function bind() {
    container.querySelector('#chat-info-btn')?.addEventListener('click', async () => {
      const selected = conversations.find((item) => item.id === selectedConversationId);
      if (!selected) return;
      if (selected.type === 'direct' && selected.other_user?.id) {
        try {
          const profile = await api.get(`/chat-profile/${selected.other_user.id}`);
          openModal({
            title: 'معلومات المحادثة',
            bodyHtml: `
              <div class="chat-profile-card">
                <div class="chat-profile-avatar">${escapeHtml(initials(profile.name))}</div>
                <strong>${escapeHtml(profile.name)}</strong>
                <span>${escapeHtml(profile.role === 'teacher' ? 'معلم / محفظ' : profile.role === 'parent' ? 'ولي أمر' : profile.role === 'student' ? 'طالب' : 'إدارة')}</span>
                ${profile.circle ? `<small>الحلقة: ${escapeHtml(profile.circle.name)}</small>` : ''}
                ${profile.phone ? `<small>الاتصال: ${escapeHtml(profile.phone)}</small>` : ''}
              </div>
            `,
          });
        } catch (error) {
          showToast(error.message, 'error');
        }
      }
    });
    const thread = container.querySelector('#chat-messages');
    thread?.addEventListener('scroll', async () => {
      if (thread.scrollTop > 20 || !messages.length || !selectedConversationId) return;
      const oldest = messages.find((item) => !String(item.id).startsWith('pending-'));
      if (!oldest) return;
      try {
        const data = await api.get(`/conversations/${selectedConversationId}/messages?before_id=${oldest.id}&limit=30`);
        if (data.messages?.length) {
          const oldHeight = thread.scrollHeight;
          messages = [...data.messages, ...messages];
          render();
          requestAnimationFrame(() => {
            const newThread = container.querySelector('#chat-messages');
            if (newThread) newThread.scrollTop = newThread.scrollHeight - oldHeight;
          });
        }
      } catch {}
    }, { passive: true });
    container.querySelectorAll('.chat-bubble').forEach((bubble) => {
      bubble.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        openMessageMenu(Number(bubble.dataset.messageId));
      });
      let longPressTimer = null;
      bubble.addEventListener('pointerdown', () => {
        longPressTimer = window.setTimeout(() => openMessageMenu(Number(bubble.dataset.messageId)), 650);
      });
      bubble.addEventListener('pointerup', () => window.clearTimeout(longPressTimer));
      bubble.addEventListener('pointerleave', () => window.clearTimeout(longPressTimer));
    });
    container.querySelectorAll('[data-conversation-tab]').forEach((button) => {
      button.addEventListener('click', async () => {
        conversationTab = button.dataset.conversationTab;
        selectedConversationId = null;
        await loadAll(false);
        render();
      });
    });
    container.querySelectorAll('[data-main-tab]').forEach((button) => {
      button.addEventListener('click', () => {
        activeTab = button.dataset.mainTab;
        render();
      });
    });
    container.querySelector('#new-chat-btn')?.addEventListener('click', openComposer);
    container.querySelector('#notification-settings-btn')?.addEventListener('click', openNotificationSettings);
    container.querySelector('#read-all-notifs')?.addEventListener('click', async () => {
      await api.post('/notifications/read-all');
      await loadAll(false);
      render();
    });
    container.querySelectorAll('[data-read-notification]').forEach((button) => {
      button.addEventListener('click', async () => {
        await api.post(`/notifications/${button.dataset.readNotification}/read`);
        await loadAll(false);
        render();
      });
    });
    container.querySelectorAll('[data-notification-category]').forEach((button) => {
      button.addEventListener('click', () => {
        notificationCategory = button.dataset.notificationCategory;
        render();
      });
    });

    container.querySelector('#chat-search-input')?.addEventListener('input', (event) => {
      chatSearch = event.target.value;
      render();
      container.querySelector('#chat-search-input')?.focus();
    });
    container.querySelector('#message-search-input')?.addEventListener('input', (event) => {
      messageSearch = event.target.value;
      render();
      container.querySelector('#message-search-input')?.focus();
    });
    container.querySelectorAll('[data-conversation-id]').forEach((button) => {
      button.addEventListener('click', async () => {
        selectedConversationId = Number(button.dataset.conversationId);
        replyTo = null;
        await loadChat(selectedConversationId);
        render();
        requestAnimationFrame(() => {
          const thread = container.querySelector('#chat-messages');
          if (thread) thread.scrollTop = thread.scrollHeight;
        });
      });
    });
    container.querySelectorAll('[data-reply-message]').forEach((button) => {
      button.addEventListener('click', () => {
        const messageId = Number(button.dataset.replyMessage);
        replyTo = messages.find((message) => message.id === messageId) || null;
        render();
        container.querySelector('#chat-text-input')?.focus();
      });
    });
    container.querySelector('#cancel-reply')?.addEventListener('click', () => {
      replyTo = null;
      render();
    });
    container.querySelector('#chat-send-btn')?.addEventListener('click', sendMessage);
    const textInput = container.querySelector('#chat-text-input');
    textInput?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        sendMessage();
      }
    });
    textInput?.addEventListener('input', () => {
      if (!selectedConversationId) return;
      api.post(`/conversations/${selectedConversationId}/typing`).catch(() => {});
    });
    container.querySelector('#chat-emoji-btn')?.addEventListener('click', () => {
      if (textInput) {
        textInput.value += ' 😊';
        textInput.focus();
      }
    });
    container.querySelector('#mute-chat-btn')?.addEventListener('click', async () => {
      const selected = conversations.find((item) => item.id === selectedConversationId);
      if (!selected) return;
      await api.put(`/conversations/${selectedConversationId}/preferences`, { muted: !selected.is_muted });
      await loadAll(false);
      render();
    });
    container.querySelector('#pin-chat-btn')?.addEventListener('click', async () => {
      const selected = conversations.find((item) => item.id === selectedConversationId);
      if (!selected) return;
      await api.put(`/conversations/${selectedConversationId}/preferences`, { pinned: !selected.is_pinned });
      await loadAll(false);
      render();
    });
    container.querySelector('#favorite-chat-btn')?.addEventListener('click', async () => {
      const selected = conversations.find((item) => item.id === selectedConversationId);
      if (!selected) return;
      await api.put(`/conversations/${selectedConversationId}/preferences`, { favorite: !selected.is_favorite });
      await loadAll(false);
      render();
    });
    container.querySelector('#archive-chat-btn')?.addEventListener('click', async () => {
      const selected = conversations.find((item) => item.id === selectedConversationId);
      if (!selected) return;
      await api.put(`/conversations/${selectedConversationId}/preferences`, { archived: !selected.is_archived });
      selectedConversationId = null;
      await loadAll(false);
      render();
      showToast(selected.is_archived ? 'تمت إلغاء الأرشفة' : 'تمت أرشفة المحادثة');
    });
  }

  await loadAll(false);
  if (activeTab === 'chats' && conversations.length && !selectedConversationId) {
    selectedConversationId = conversations[0].id;
  }
  if (selectedConversationId) await loadChat(selectedConversationId);
  render();
  requestAnimationFrame(() => {
    const thread = container.querySelector('#chat-messages');
    if (thread) thread.scrollTop = thread.scrollHeight;
  });

  await flushPending();
  window.addEventListener('online', flushPending, { once: true });
  pollTimer = window.setInterval(async () => {
    if (!container.isConnected) {
      window.clearInterval(pollTimer);
      return;
    }
    try {
      const draft = container.querySelector('#chat-text-input')?.value || '';
      const scrollTop = container.querySelector('#chat-messages')?.scrollTop;
      await loadAll(true);
      render();
      const draftInput = container.querySelector('#chat-text-input');
      if (draftInput) draftInput.value = draft;
      const threadAfterRender = container.querySelector('#chat-messages');
      if (threadAfterRender && scrollTop !== undefined) threadAfterRender.scrollTop = scrollTop;
      if (activeTab === 'chats') {
        if (!draft) {
          requestAnimationFrame(() => {
            const thread = container.querySelector('#chat-messages');
            if (thread) thread.scrollTop = thread.scrollHeight;
          });
        }
      }
    } catch {
      // Keep the current view usable when the connection drops.
    }
  }, 4000);
}
