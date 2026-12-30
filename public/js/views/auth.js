import { api, setToken } from '../api.js';
import { icons, showToast, escapeHtml } from '../ui.js';

export function renderAuthView(container, onAuthSuccess) {
  let mode = 'login';

  function draw() {
    container.innerHTML = `
      <div class="auth-shell">
        <div class="auth-panel">
          <div class="auth-card">
            <div class="brand-mark">
              <div class="brand-logo">${icons.logo}</div>
              <div>
                <div class="brand-title">مِحراب</div>
                <div class="brand-subtitle">نظام إدارة حلقات القرآن الكريم</div>
              </div>
            </div>

            <div class="auth-tabs">
              <button type="button" class="auth-tab ${mode === 'login' ? 'active' : ''}" data-mode="login">تسجيل الدخول</button>
              <button type="button" class="auth-tab ${mode === 'register' ? 'active' : ''}" data-mode="register">حساب جديد</button>
            </div>

            <form id="auth-form">
              ${
                mode === 'register'
                  ? `
                  <div class="form-group">
                    <label class="form-label" for="auth-name">الاسم الكامل</label>
                    <input id="auth-name" class="form-control" type="text" placeholder="مثال: محمد أحمد علي" required />
                  </div>
                  <div class="form-group">
                    <label class="form-label" for="auth-role">نوع الحساب</label>
                    <select id="auth-role" class="form-control">
                      <option value="student">طالب</option>
                      <option value="parent">ولي أمر</option>
                      <option value="teacher">معلم / محفّظ</option>
                    </select>
                  </div>
                `
                  : ''
              }
              <div class="form-group">
                <label class="form-label" for="auth-email">البريد الإلكتروني</label>
                <input id="auth-email" class="form-control" type="email" dir="ltr" style="text-align:right" placeholder="teacher@halaqa.app" required />
              </div>
              <div class="form-group">
                <label class="form-label" for="auth-password">كلمة المرور</label>
                <input id="auth-password" class="form-control" type="password" dir="ltr" style="text-align:right" placeholder="••••••••" required minlength="6" />
              </div>
              <div id="auth-error" style="color: var(--status-danger); font-size: 0.85rem; margin-bottom: 12px; display: none;"></div>
              <button type="submit" class="btn btn-primary btn-block" id="auth-submit-btn">
                ${mode === 'login' ? 'دخول إلى المنصة' : 'إنشاء الحساب والبدء'}
              </button>
            </form>

            ${
              mode === 'login'
                ? `
                <div class="demo-divider">أو جرّب المنصة مباشرة بحساب تجريبي</div>
                <div class="demo-roles">
                  <button type="button" class="demo-role-btn" data-demo-email="teacher@halaqa.app">
                    المعلم
                    <span>إدارة شاملة</span>
                  </button>
                  <button type="button" class="demo-role-btn" data-demo-email="student@halaqa.app">
                    الطالب
                    <span>متابعة الحفظ</span>
                  </button>
                  <button type="button" class="demo-role-btn" data-demo-email="parent@halaqa.app">
                    ولي الأمر
                    <span>متابعة الأبناء</span>
                  </button>
                </div>
              `
                : ''
            }
          </div>
        </div>

        <aside class="auth-visual">
          <img src="/assets/welcome-art.jpg" alt="مكتبة إسلامية هادئة ومصحف على حامل خشبي" />
          <div class="auth-visual-content">
            <div class="auth-verse">«خَيْرُكُمْ مَنْ تَعَلَّمَ الْقُرْآنَ وَعَلَّمَهُ»</div>
            <div class="auth-verse-ref">رواه البخاري — متابعة منظمة للحلقات، التسميع، الحضور، والتقارير</div>
          </div>
        </aside>
      </div>
    `;

    container.querySelectorAll('.auth-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        mode = btn.dataset.mode;
        draw();
      });
    });

    const form = container.querySelector('#auth-form');
    const errBox = container.querySelector('#auth-error');
    const submitBtn = container.querySelector('#auth-submit-btn');

    async function performAuth(payload, endpoint) {
      errBox.style.display = 'none';
      submitBtn.disabled = true;
      try {
        const res = await api.post(endpoint, payload);
        setToken(res.token);
        showToast(`مرحبًا بك، ${res.user.name}`);
        onAuthSuccess(res.user);
      } catch (err) {
        errBox.textContent = err.message;
        errBox.style.display = 'block';
        submitBtn.disabled = false;
      }
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const email = container.querySelector('#auth-email').value.trim();
      const password = container.querySelector('#auth-password').value;
      if (mode === 'login') {
        performAuth({ email, password }, '/auth/login');
      } else {
        const name = container.querySelector('#auth-name').value.trim();
        const role = container.querySelector('#auth-role').value;
        performAuth({ name, email, password, role }, '/auth/register');
      }
    });

    container.querySelectorAll('[data-demo-email]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const email = btn.dataset.demoEmail;
        performAuth({ email, password: '123456' }, '/auth/login');
      });
    });
  }

  draw();
  void escapeHtml;
}
