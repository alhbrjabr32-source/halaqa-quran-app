import { SURAHS, BUNDLED_SURAHS, AZKAR_COLLECTIONS } from '../surahs-data.js';
import { escapeHtml, icons } from '../ui.js';

export async function renderMushafView(container, ctx) {
  const { user, openRecitationForSurah } = ctx;
  const isTeacher = user.role === 'teacher';

  let activeTab = 'mushaf';
  let searchQ = '';
  let filterType = '';
  let selectedSurah = null;
  let loadedAyahs = null;
  let loadingSurah = false;
  let surahError = '';
  let activeAzkarGroup = AZKAR_COLLECTIONS[0].id;
  let tasbihCount = Number(localStorage.getItem('halaqa_tasbih_count') || 0);
  let tasbihPhrase = 'سُبْحَانَ اللَّهِ';

  async function openSurah(surah) {
    selectedSurah = surah;
    loadingSurah = true;
    surahError = '';
    loadedAyahs = null;
    draw();

    if (BUNDLED_SURAHS[surah.id]) {
      loadedAyahs = BUNDLED_SURAHS[surah.id];
      loadingSurah = false;
      draw();
      return;
    }

    try {
      const res = await fetch(`https://api.alquran.cloud/v1/surah/${surah.id}`);
      if (!res.ok) throw new Error('تعذر جلب الآيات');
      const json = await res.json();
      if (json?.data?.ayahs?.length) {
        loadedAyahs = json.data.ayahs.map((a, idx) => {
          // Strip duplicate bismillah on first ayah except Al-Fatihah and At-Tawbah
          if (idx === 0 && surah.id !== 1 && surah.id !== 9) {
            return a.text.replace(/^بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ\s*/, '').replace(/^بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ\s*/, '');
          }
          return a.text;
        });
      } else {
        throw new Error('لم تُعثر على آيات');
      }
    } catch {
      surahError = 'تعذر الاتصال بخدمة المصحف الخارجية حاليًا — يمكنك تصفح السور المدمجة (الفاتحة، العصر، الكوثر، النصر، الإخلاص، الفلق، الناس) دون إنترنت.';
    } finally {
      loadingSurah = false;
      draw();
    }
  }

  function draw() {
    const filteredSurahs = SURAHS.filter((s) => {
      if (filterType && s.type !== filterType) return false;
      if (searchQ && !s.name.includes(searchQ.trim()) && !String(s.id).includes(searchQ.trim())) return false;
      return true;
    });
    const currentAzkar = AZKAR_COLLECTIONS.find((g) => g.id === activeAzkarGroup) || AZKAR_COLLECTIONS[0];

    container.innerHTML = `
      <div class="section-header">
        <div>
          <h2 class="section-title">المصحف والأذكار والمسبحة</h2>
          <p class="section-desc">فهرس سور القرآن الكريم الـ 114 مع القراءة وأذكار اليوم والليلة وعداد التسبيح</p>
        </div>
      </div>

      <div class="view-tabs">
        <button type="button" class="view-tab ${activeTab === 'mushaf' ? 'active' : ''}" data-m-tab="mushaf">فهرس المصحف (114)</button>
        <button type="button" class="view-tab ${activeTab === 'azkar' ? 'active' : ''}" data-m-tab="azkar">الأذكار والأدعية</button>
        <button type="button" class="view-tab ${activeTab === 'tasbih' ? 'active' : ''}" data-m-tab="tasbih">المسبحة التفاعلية</button>
      </div>

      ${
        activeTab === 'mushaf'
          ? selectedSurah
            ? `
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:16px;">
              <button type="button" class="btn btn-secondary btn-sm" id="back-to-surahs">العودة إلى الفهرس</button>
              ${
                isTeacher
                  ? `<button type="button" class="btn btn-primary btn-sm" id="log-this-surah">${icons.bookOpen} تسجيل تسميع في ${escapeHtml(selectedSurah.name)}</button>`
                  : ''
              }
            </div>
            <div class="mushaf-page">
              <div class="mushaf-header">
                <h3>${escapeHtml(selectedSurah.name)}</h3>
                <div style="font-size:0.86rem; color:var(--ink-secondary); margin-top:4px;">
                  ${selectedSurah.type} • ${selectedSurah.ayahs} آية • الجزء ${selectedSurah.juz}
                </div>
              </div>
              ${
                loadingSurah
                  ? `<div class="empty-state">جاري تحميل آيات ${escapeHtml(selectedSurah.name)}...</div>`
                  : surahError
                    ? `<div class="empty-state"><p>${escapeHtml(surahError)}</p></div>`
                    : `
                    ${
                      selectedSurah.id !== 1 && selectedSurah.id !== 9
                        ? `<div class="bismillah">بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ</div>`
                        : ''
                    }
                    <div class="ayah-flow">
                      ${(loadedAyahs || [])
                        .map((txt, idx) => `${escapeHtml(txt)} <span class="ayah-marker">${idx + 1}</span>`)
                        .join(' ')}
                    </div>
                  `
              }
            </div>
          `
            : `
            <div class="filter-bar">
              <input type="search" class="form-control search-input" id="surah-search" value="${escapeHtml(searchQ)}" placeholder="ابحث باسم السورة أو رقمها..." />
              <select class="form-control" id="surah-type-filter">
                <option value="">مكية ومدنية</option>
                <option value="مكية" ${filterType === 'مكية' ? 'selected' : ''}>مكية</option>
                <option value="مدنية" ${filterType === 'مدنية' ? 'selected' : ''}>مدنية</option>
              </select>
            </div>
            <div class="surah-grid">
              ${filteredSurahs
                .map(
                  (s) => `
                <button type="button" class="surah-card" data-open-surah="${s.id}">
                  <div class="surah-num">${s.id}</div>
                  <div style="flex:1; min-width:0;">
                    <div style="font-weight:700; color:var(--emerald-900);">${escapeHtml(s.name)}</div>
                    <div style="font-size:0.76rem; color:var(--ink-muted);">${s.type} • ${s.ayahs} آية • ج${s.juz}</div>
                  </div>
                  ${BUNDLED_SURAHS[s.id] ? `<span class="badge badge-gold" style="font-size:0.68rem;">مدمجة</span>` : ''}
                </button>
              `
                )
                .join('')}
            </div>
          `
          : activeTab === 'azkar'
            ? `
            <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:16px;">
              ${AZKAR_COLLECTIONS.map(
                (grp) => `
                <button type="button" class="btn ${grp.id === activeAzkarGroup ? 'btn-primary' : 'btn-secondary'} btn-sm"
                        data-azkar-grp="${grp.id}">
                  ${escapeHtml(grp.title)}
                </button>
              `
              ).join('')}
            </div>
            <div style="display:flex; flex-direction:column; gap:14px;">
              ${currentAzkar.items
                .map(
                  (item) => `
                <div class="azkar-card">
                  <div class="azkar-text">${escapeHtml(item.text)}</div>
                  <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; border-top:1px solid var(--border-subtle); padding-top:10px;">
                    <span style="font-size:0.82rem; color:var(--ink-muted);">${escapeHtml(item.note)}</span>
                    <span class="badge badge-gold">التكرار: ${item.repeat}</span>
                  </div>
                </div>
              `
                )
                .join('')}
            </div>
          `
            : `
            <div class="card" style="max-width:520px; margin:0 auto;">
              <div class="tasbih-widget">
                <div style="display:flex; flex-wrap:wrap; gap:8px; justify-content:center;">
                  ${['سُبْحَانَ اللَّهِ', 'الْحَمْدُ لِلَّهِ', 'اللَّهُ أَكْبَرُ', 'أَسْتَغْفِرُ اللَّهَ', 'لَا إِلَهَ إِلَّا اللَّهُ']
                    .map(
                      (p) => `
                    <button type="button" class="btn btn-sm ${tasbihPhrase === p ? 'btn-gold' : 'btn-secondary'}"
                            style="${tasbihPhrase === p ? '' : 'background:rgba(255,255,255,0.12); color:#fff; border-color:rgba(255,255,255,0.2);'}"
                            data-phrase="${p}">
                      ${p}
                    </button>
                  `
                    )
                    .join('')}
                </div>
                <div class="serif-title" style="font-size:1.75rem; color:var(--gold-400);">${tasbihPhrase}</div>
                <button type="button" class="tasbih-ring" id="tasbih-tap-btn" aria-label="تسبيح">
                  <span id="tasbih-val">${tasbihCount}</span>
                  <span style="font-size:0.78rem; font-weight:400; color:rgba(255,255,255,0.7);">اضغط للتسبيح</span>
                </button>
                <div style="display:flex; gap:10px;">
                  <button type="button" class="btn btn-secondary btn-sm" id="tasbih-reset-btn">تصفير العداد</button>
                </div>
              </div>
            </div>
          `
      }
    `;

    container.querySelectorAll('[data-m-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.mTab;
        if (activeTab === 'mushaf') selectedSurah = null;
        draw();
      });
    });

    container.querySelector('#surah-search')?.addEventListener('input', (e) => {
      searchQ = e.target.value;
      const pos = e.target.selectionStart;
      draw();
      const inp = container.querySelector('#surah-search');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(pos, pos);
      }
    });

    container.querySelector('#surah-type-filter')?.addEventListener('change', (e) => {
      filterType = e.target.value;
      draw();
    });

    container.querySelectorAll('[data-open-surah]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const s = SURAHS.find((x) => x.id === Number(btn.dataset.openSurah));
        if (s) openSurah(s);
      });
    });

    container.querySelector('#back-to-surahs')?.addEventListener('click', () => {
      selectedSurah = null;
      draw();
    });

    container.querySelector('#log-this-surah')?.addEventListener('click', () => {
      if (selectedSurah && typeof openRecitationForSurah === 'function') {
        openRecitationForSurah(selectedSurah.id);
      }
    });

    container.querySelectorAll('[data-azkar-grp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeAzkarGroup = btn.dataset.azkarGrp;
        draw();
      });
    });

    container.querySelectorAll('[data-phrase]').forEach((btn) => {
      btn.addEventListener('click', () => {
        tasbihPhrase = btn.dataset.phrase;
        draw();
      });
    });

    container.querySelector('#tasbih-tap-btn')?.addEventListener('click', () => {
      tasbihCount += 1;
      localStorage.setItem('halaqa_tasbih_count', String(tasbihCount));
      const v = container.querySelector('#tasbih-val');
      if (v) v.textContent = String(tasbihCount);
    });

    container.querySelector('#tasbih-reset-btn')?.addEventListener('click', () => {
      tasbihCount = 0;
      localStorage.setItem('halaqa_tasbih_count', '0');
      const v = container.querySelector('#tasbih-val');
      if (v) v.textContent = '0';
    });
  }

  draw();
}
