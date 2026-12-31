'use strict';
// لوحة تحكم ماركت أبو إسلام – JavaScript خالص بدون مكتبات خارجية
const S = { token: localStorage.getItem('sqr_t'), view: 'dashboard', cfg: null, cats: [] };
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toUtc = (l) => (l ? new Date(l).toISOString().slice(0, 16).replace('T', ' ') : '');
const fromUtc = (u) => { if (!u) return ''; const d = new Date(u.replace(' ', 'T').slice(0, 16) + ':00Z'); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const fmt = (n) => Number(n || 0).toLocaleString('ar-EG', { maximumFractionDigits: 2 }) + ' ج.م';
const dt = (s) => (s ? new Date(s.replace(' ', 'T') + 'Z').toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' }) : '');
const ST = { new: 'جديد', confirmed: 'تم التأكيد', preparing: 'قيد التجهيز', out_for_delivery: 'في الطريق', delivered: 'تم التسليم', cancelled: 'ملغي' };
const KIND = { piece: 'قطعة', pack: 'عبوة', carton: 'كرتونة', kg: 'وزن (كجم)', liter: 'لتر' };
const BASE = { piece: 'قطعة', kg: 'كيلو', liter: 'لتر' };
const NAV = [['dashboard', '📊', 'الرئيسية'], ['products', '📦', 'المنتجات'], ['categories', '🗂️', 'الأقسام'], ['offers', '🏷️', 'العروض'], ['orders', '🧾', 'الطلبات'], ['customers', '👥', 'العملاء'], ['banners', '🖼️', 'البانرات'], ['reports', '📈', 'التقارير'], ['settings', '⚙️', 'إعدادات المتجر']];

function toast(msg, bad) { const d = document.createElement('div'); d.textContent = msg; if (bad) d.className = 'bad'; $('#toast').append(d); setTimeout(() => d.remove(), 3500); }

async function api(path, { method = 'GET', body, raw } = {}) {
  const headers = {};
  if (S.token) headers.authorization = 'Bearer ' + S.token;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch('/api' + path, { method, headers, body: raw || (body !== undefined ? JSON.stringify(body) : undefined) });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && S.token) { logout(); throw new Error('انتهت الجلسة'); }
  if (!res.ok) throw new Error(data.error || 'حدث خطأ');
  return data;
}
const guard = (fn) => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, true); } };
function logout() { localStorage.removeItem('sqr_t'); S.token = null; boot(); }

// ---------- الصور ----------
async function resizeImage(file, max = 1000, png = false) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d');
  if (!png) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
  g.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob(r, png ? 'image/png' : 'image/jpeg', 0.85));
}
const imgField = (name, id, url, label = 'صورة', png = false, max = 1000) => `
<div class="imgbox" data-field="${name}" data-png="${png ? 1 : 0}" data-max="${max}">
  ${url ? `<img src="${esc(url)}" alt="">` : '<div class="ph">لا توجد صورة</div>'}
  <div><input type="hidden" name="${name}" value="${esc(id || '')}">
  <button type="button" class="btn sm gold" data-act="pick">${url ? 'استبدال ' : 'رفع '}${label}</button>
  ${url ? '<button type="button" class="btn sm red" data-act="clearimg">حذف</button>' : ''}
  <input type="file" accept="image/jpeg,image/png,image/webp" hidden></div>
</div>`;
document.addEventListener('change', guard(async (e) => {
  const f = e.target; if (f.type !== 'file' || !f.files[0]) return;
  const box = f.closest('.imgbox'); const blob = await resizeImage(f.files[0], +box.dataset.max, box.dataset.png === '1');
  if (blob.size > 1.4e6) throw new Error('الصورة كبيرة جداً');
  const r = await api('/admin/images', { method: 'POST', raw: blob });
  box.querySelector('input[type=hidden]').value = r.id;
  box.querySelector('img,.ph').outerHTML = `<img src="${r.url}" alt="">`;
  toast('تم رفع الصورة');
}));

// ---------- النوافذ ----------
function modal(html) { closeModal(); const m = document.createElement('div'); m.className = 'modal'; m.innerHTML = `<div class="box">${html}</div>`; document.body.append(m); m.addEventListener('mousedown', (e) => { if (e.target === m) closeModal(); }); return m; }
function closeModal() { document.querySelectorAll('.modal').forEach((m) => m.remove()); }
const formData = (root) => Object.fromEntries([...root.querySelectorAll('[name]')].map((i) => [i.name, i.type === 'checkbox' ? i.checked : i.value]));
function pager(p, act) { return `<div class="pager noprint"><button class="btn ghost sm" data-act="${act}" data-p="${p.page - 1}" ${p.page <= 1 ? 'disabled' : ''}>السابق</button><span class="muted">صفحة ${p.page} من ${Math.max(1, Math.ceil(p.total / p.limit))} — ${p.total} عنصر</span><button class="btn ghost sm" data-act="${act}" data-p="${p.page + 1}" ${p.has_more ? '' : 'disabled'}>التالي</button></div>`; }

// ---------- الإطار العام ----------
async function boot() {
  if (!S.token) {
    const st = await fetch('/api/setup/status').then((r) => r.json()).catch(() => ({}));
    return renderLogin(!!st.needs_setup);
  }
  try { const me = await api('/me'); if (me.user.role !== 'admin') { toast('هذا الحساب ليس مديراً', true); return logout(); } } catch { return renderLogin(false); }
  S.cfg = await api('/admin/settings'); S.cats = (await api('/admin/categories')).items;
  $('#app').innerHTML = `<div class="layout"><aside class="side" id="side"><div class="brand"><div class="logo">${S.cfg.logo_url ? `<img src="${esc(S.cfg.logo_url)}" alt="">` : 'ص'}</div><div><b>${esc(S.cfg.store_name)}</b><small>ABU ISLAM MARKET</small></div></div>
  <nav class="nav">${NAV.map(([k, i, t]) => `<a data-act="nav" data-v="${k}" class="${k === S.view ? 'on' : ''}">${i} ${t}</a>`).join('')}<a data-act="logout">🚪 تسجيل الخروج</a></nav></aside><main class="main" id="main"></main></div>`;
  go(S.view);
}
function renderLogin(setup) {
  $('#app').innerHTML = `<div class="login"><form class="card" id="lf"><h1>${setup ? 'إنشاء حساب المدير' : 'تسجيل دخول الإدارة'}</h1><p class="muted">ماركت أبو إسلام – ABU ISLAM MARKET</p>
  ${setup ? '<label>مفتاح الإعداد (SETUP_KEY)</label><input name="setup_key" type="password" autocomplete="off" required>' : ''}
  <label>اسم المستخدم</label><input name="username" autocomplete="username" required minlength="3" maxlength="32" pattern="[A-Za-z0-9._-]+">
  <label>كلمة المرور</label><input name="password" type="password" autocomplete="${setup ? 'new-password' : 'current-password'}" required minlength="${setup ? 10 : 1}">
  <p class="err" id="le"></p><button class="btn gold" style="width:100%;margin-top:8px">${setup ? 'إنشاء حساب المدير' : 'دخول'}</button></form></div>`;
  $('#lf').onsubmit = async (e) => {
    e.preventDefault(); const d = formData(e.target); $('#le').textContent = '';
    try {
      if (setup) await api('/setup', { method: 'POST', body: d });
      const r = await api('/auth/login', { method: 'POST', body: { username: d.username, password: d.password } });
      if (r.user.role !== 'admin') throw new Error('هذا الحساب ليس مديراً');
      S.token = r.token; localStorage.setItem('sqr_t', r.token); boot();
    } catch (er) { $('#le').textContent = er.message; }
  };
}
function go(v) {
  S.view = v; document.querySelectorAll('.nav a[data-v]').forEach((a) => a.classList.toggle('on', a.dataset.v === v));
  $('#side').classList.remove('open');
  const title = NAV.find((n) => n[0] === v)[2];
  $('#main').innerHTML = `<div class="top"><h1><button class="btn ghost menu" data-act="menu">☰</button> ${title}</h1><div id="actions"></div></div><div id="view"><p class="muted">جارٍ التحميل…</p></div>`;
  guard(VIEWS[v])();
}
const actions = (h) => { $('#actions').innerHTML = h; };

// ---------- الرئيسية ----------
async function vDashboard() {
  const s = await api('/admin/stats'); const r = await api('/admin/reports');
  const max = Math.max(1, ...r.daily.map((d) => d.revenue));
  $('#view').innerHTML = `<div class="grid g4">
  ${[['مبيعات اليوم', fmt(s.today.revenue) + ' · ' + s.today.orders + ' طلب'], ['آخر 7 أيام', fmt(s.week.revenue)], ['آخر 30 يوماً', fmt(s.month.revenue)], ['إجمالي المبيعات', fmt(s.total.revenue)], ['طلبات جديدة', s.new_orders], ['العملاء', s.customers], ['المنتجات الفعالة', s.products]].map(([a, b]) => `<div class="stat"><small>${a}</small><b>${b}</b></div>`).join('')}</div>
  <div class="grid g2" style="margin-top:16px"><div class="card"><h3>المبيعات اليومية (30 يوماً)</h3>${r.daily.length ? `<div class="bars">${r.daily.map((d) => `<div style="height:${(d.revenue / max) * 100}%" data-t="${d.date}: ${fmt(d.revenue)}"></div>`).join('')}</div>` : '<p class="muted">لا توجد مبيعات بعد</p>'}</div>
  <div class="card"><h3>حالات الطلبات</h3>${Object.entries(ST).map(([k, v]) => `<p><span class="badge s-${k}">${v}</span> ${s.by_status[k] || 0}</p>`).join('')}</div></div>
  <div class="card"><h3>⚠️ منتجات قاربت على النفاد</h3>${s.low_stock.length ? s.low_stock.map((p) => `<p>${esc(p.name)} — <b>${p.stock}</b> ${BASE[p.base_unit]}</p>`).join('') : '<p class="muted">لا توجد منتجات منخفضة المخزون</p>'}</div>`;
}

// ---------- المنتجات ----------
const PQ = { page: 1, q: '', category: '' };
async function vProducts() {
  actions('<button class="btn gold" data-act="newproduct">+ إضافة منتج</button>');
  const qs = new URLSearchParams({ page: PQ.page, limit: 15, ...(PQ.q && { q: PQ.q }), ...(PQ.category && { category: PQ.category }) });
  const r = await api('/admin/products?' + qs);
  $('#view').innerHTML = `<div class="tools"><input id="pq" placeholder="بحث باسم المنتج…" value="${esc(PQ.q)}"><select id="pc"><option value="">كل الأقسام</option>${S.cats.map((c) => `<option value="${c.id}" ${PQ.category == c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select><button class="btn" data-act="psearch">بحث</button></div>
  <div class="tw"><table><tr><th>الصورة</th><th>المنتج</th><th>القسم</th><th>السعر</th><th>المخزون</th><th>الخصم</th><th>الحالة</th><th></th></tr>
  ${r.items.map((p) => `<tr><td>${p.image_url ? `<img class="thumb" src="${esc(p.image_url)}" loading="lazy">` : '<div class="thumb"></div>'}</td><td><b>${esc(p.name)}</b></td><td>${esc(p.category_name)}</td>
  <td>${p.units.map((u) => `${esc(u.label)}: ${fmt(u.base_price)}`).join('<br>')}</td><td>${p.stock} ${BASE[p.base_unit]}</td><td>${p.raw_discount ? p.raw_discount + '%' : '—'}</td>
  <td><span class="badge ${p.active ? 'ok' : 'off'}">${p.active ? 'ظاهر' : 'مخفي'}</span></td>
  <td style="white-space:nowrap"><button class="btn sm ghost" data-act="editproduct" data-id="${p.id}">تعديل</button> <button class="btn sm red" data-act="delproduct" data-id="${p.id}">حذف</button></td></tr>`).join('') || '<tr><td colspan="8" class="muted">لا توجد منتجات. ابدأ بإضافة أول منتج.</td></tr>'}</table></div>${pager(r, 'ppage')}`;
}
const UNIT_PRESETS = [
  ['قطعة','piece',1,1,1], ['عبوة','pack',1,1,1], ['كرتونة','carton',1,1,1],
  ['كيلو','kg',1,0.25,0.25], ['لتر','liter',1,0.25,0.25]
];
const unitRow = (u = {}) => {
  const known = UNIT_PRESETS.some(([label]) => label === u.label);
  const options = UNIT_PRESETS.map(([label, kind, factor, step, min]) =>
    `<option value="${label}" data-kind="${kind}" data-factor="${factor}" data-step="${step}" data-min="${min}" ${u.label === label ? 'selected' : ''}>${label}</option>`).join('');
  const custom = !known && u.label ? `<option value="${esc(u.label)}" data-kind="${u.kind || 'piece'}" data-factor="${u.factor ?? 1}" data-step="${u.step ?? 1}" data-min="${u.min_qty ?? 1}" selected>${esc(u.label)}</option>` : '';
  const weight = u.kind === 'kg' || u.kind === 'liter';
  return `<div class="urow card" data-id="${u.id || ''}" style="display:grid;grid-template-columns:minmax(130px,1fr) minmax(110px,1fr) auto;gap:10px;align-items:end;margin:8px 0;padding:12px">
    <div><label>وحدة البيع</label><select class="u-preset">${custom}${options}</select></div>
    <div><label>السعر لكل ${u.kind === 'liter' ? 'لتر' : 'كيلو/وحدة'} (ج.م)</label><input class="u-price" type="number" step="0.01" min="0" value="${u.base_price ?? ''}" placeholder="اكتب السعر"></div>
    <button type="button" class="btn sm red" data-act="rmunit" aria-label="حذف الوحدة">حذف</button>
    <input class="u-kind" type="hidden" value="${u.kind || 'piece'}">
    <input class="u-factor" type="hidden" value="${u.factor ?? 1}">
    <input class="u-step" type="hidden" value="${weight ? 0.25 : (u.step ?? 1)}">
    <input class="u-min" type="hidden" value="${weight ? 0.25 : (u.min_qty ?? 1)}">
  </div>`;
};
async function productForm(id) {
  const p = id ? (await api('/admin/products/' + id)).product : { active: true, base_unit: 'piece', sales_type: 'retail', stock: 0, low_stock_alert: 5, raw_discount: 0, units: [{ label: 'قطعة', kind: 'piece', factor: 1, step: 1, min_qty: 1 }] };
  const m = modal(`<h2>${id ? 'تعديل منتج' : 'إضافة منتج'}</h2><form id="pf"><div class="row"><div><label>اسم المنتج</label><input name="name" required value="${esc(p.name)}"></div>
  <div><label>القسم</label><select name="category_id">${S.cats.map((c) => `<option value="${c.id}" ${p.category_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div><input type="hidden" name="sales_type" value="retail"><div><label>نوع البيع</label><input value="بيع عادي للأفراد" disabled></div></div>
  <label>الوصف</label><textarea name="description" rows="2">${esc(p.description)}</textarea>
  <label>صورة المنتج</label>${imgField('image_id', p.image_id, p.image_url)}
  <div class="row"><div><label>وحدة المخزون الأساسية</label><select name="base_unit">${Object.entries(BASE).map(([k, v]) => `<option value="${k}" ${p.base_unit === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
  <div><label>الكمية بالمخزون (بالوحدة الأساسية)</label><input name="stock" type="number" step="any" min="0" value="${p.stock}"></div><div><label>تنبيه عند أقل من</label><input name="low_stock_alert" type="number" step="any" min="0" value="${p.low_stock_alert}"></div></div>
  <div class="row"><div><label>خصم %</label><input name="discount_percent" type="number" min="0" max="90" value="${p.raw_discount || 0}"></div><div><label>ينتهي العرض في (اختياري)</label><input name="offer_ends_at" type="datetime-local" value="${fromUtc(p.offer_ends_at)}"></div>
  <div><label>الحالة</label><select name="active"><option value="1" ${p.active ? 'selected' : ''}>ظاهر في التطبيق</option><option value="0" ${!p.active ? 'selected' : ''}>مخفي</option></select></div></div>
  <h3>وحدات البيع والأسعار</h3><p class="muted">اختار الوحدة واكتب سعر الكيلو أو الوحدة. منتجات الوزن تقبل الربع والنصف والكيلو، والسعر يتحسب تلقائيًا حسب الوزن.</p>
  <div id="ub">${p.units.map(unitRow).join('')}</div>
  <button type="button" class="btn ghost sm" data-act="addunit" style="margin-top:8px">+ إضافة وحدة بيع</button>
  <div style="margin-top:16px;display:flex;gap:8px"><button class="btn gold">حفظ</button><button type="button" class="btn ghost" data-act="closemodal">إلغاء</button></div></form>`);
  m.querySelector('#pf').onsubmit = guard(async (e) => {
    e.preventDefault(); const d = formData(e.target); const b = e.submitter; b.disabled = true;
    try {
      d.offer_ends_at = toUtc(d.offer_ends_at);
      d.units = [...m.querySelectorAll('.urow')].map((r) => { const opt = r.querySelector('.u-preset').selectedOptions[0]; return { id: +r.dataset.id || 0, label: opt.value, kind: r.querySelector('.u-kind').value, factor: r.querySelector('.u-factor').value, price: r.querySelector('.u-price').value, step: r.querySelector('.u-step').value, min_qty: r.querySelector('.u-min').value }; });
      if (d.units.some((u) => u.price === '')) throw new Error('أدخل سعراً لكل وحدة بيع');
      await api('/admin/products' + (id ? '/' + id : ''), { method: id ? 'PUT' : 'POST', body: d });
      closeModal(); toast('تم حفظ المنتج'); vProducts();
    } finally { b.disabled = false; }
  });
}

// ---------- الأقسام ----------
async function vCategories() {
  actions('<button class="btn gold" data-act="newcat">+ قسم جديد</button>');
  S.cats = (await api('/admin/categories')).items;
  $('#view').innerHTML = `<div class="tw"><table><tr><th></th><th>القسم</th><th>الترتيب</th><th>المنتجات</th><th>الحالة</th><th></th></tr>${S.cats.map((c) => `<tr><td style="font-size:24px">${c.image_url ? `<img class="thumb" src="${esc(c.image_url)}">` : esc(c.icon)}</td><td><b>${esc(c.name)}</b></td><td>${c.sort_order}</td><td>${c.products_count}</td><td><span class="badge ${c.active ? 'ok' : 'off'}">${c.active ? 'ظاهر' : 'مخفي'}</span></td><td><button class="btn sm ghost" data-act="editcat" data-id="${c.id}">تعديل</button> <button class="btn sm red" data-act="delcat" data-id="${c.id}">حذف</button></td></tr>`).join('')}</table></div>`;
}
function catForm(id) {
  const c = S.cats.find((x) => x.id === id) || { name: '', icon: '🛒', sort_order: S.cats.length + 1, active: true };
  const m = modal(`<h2>${id ? 'تعديل قسم' : 'قسم جديد'}</h2><form id="cf"><div class="row"><div><label>اسم القسم</label><input name="name" required value="${esc(c.name)}"></div><div><label>أيقونة (إيموجي)</label><input name="icon" value="${esc(c.icon)}" maxlength="4"></div><div><label>الترتيب</label><input name="sort_order" type="number" value="${c.sort_order}"></div></div>
  <label>صورة القسم (اختياري)</label>${imgField('image_id', c.image_id, c.image_url, 'صورة', false, 500)}<label>الحالة</label><select name="active"><option value="1" ${c.active ? 'selected' : ''}>ظاهر</option><option value="0" ${!c.active ? 'selected' : ''}>مخفي</option></select>
  <div style="margin-top:16px;display:flex;gap:8px"><button class="btn gold">حفظ</button><button type="button" class="btn ghost" data-act="closemodal">إلغاء</button></div></form>`);
  m.querySelector('#cf').onsubmit = guard(async (e) => { e.preventDefault(); await api('/admin/categories' + (id ? '/' + id : ''), { method: id ? 'PUT' : 'POST', body: formData(e.target) }); closeModal(); toast('تم الحفظ'); vCategories(); });
}

// ---------- العروض ----------
const OQ = { page: 1 };
async function vOffers() {
  const r = await api(`/admin/products?sort=discount&limit=15&page=${OQ.page}`);
  $('#view').innerHTML = `<p class="muted">حدد نسبة الخصم وتاريخ انتهاء العرض لكل منتج (0 = بدون عرض). تظهر العروض تلقائياً في تبويب العروض بالتطبيق.</p><div class="tw"><table><tr><th>المنتج</th><th>السعر الأصلي</th><th>خصم %</th><th>ينتهي في</th><th></th></tr>
  ${r.items.map((p) => `<tr data-id="${p.id}"><td><b>${esc(p.name)}</b></td><td>${fmt(p.units[0]?.base_price)}</td><td><input class="o-d" type="number" min="0" max="90" value="${p.raw_discount}" style="width:80px"></td><td><input class="o-e" type="datetime-local" value="${fromUtc(p.offer_ends_at)}"></td><td><button class="btn sm gold" data-act="saveoffer" data-id="${p.id}">حفظ</button></td></tr>`).join('')}</table></div>${pager(r, 'opage')}`;
}

// ---------- الطلبات ----------
const OR = { page: 1, status: '', q: '' };
async function vOrders() {
  const qs = new URLSearchParams({ page: OR.page, limit: 15, ...(OR.status && { status: OR.status }), ...(OR.q && { q: OR.q }) });
  const r = await api('/admin/orders?' + qs);
  $('#view').innerHTML = `<div class="tools"><input id="oq" placeholder="رقم الطلب / الهاتف / الاسم" value="${esc(OR.q)}"><select id="os"><option value="">كل الحالات</option>${Object.entries(ST).map(([k, v]) => `<option value="${k}" ${OR.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select><button class="btn" data-act="osearch">بحث</button></div>
  <div class="tw"><table><tr><th>رقم الطلب</th><th>العميل</th><th>الهاتف</th><th>الإجمالي</th><th>الحالة</th><th>التاريخ</th><th></th></tr>${r.items.map((o) => `<tr><td><b>${o.order_no}</b></td><td>${esc(o.customer_name)}</td><td>${esc(o.phone)}</td><td>${fmt(o.total)}</td><td><span class="badge s-${o.status}">${ST[o.status]}</span></td><td>${dt(o.created_at)}</td><td><button class="btn sm ghost" data-act="vieworder" data-id="${o.order_no}">عرض</button></td></tr>`).join('') || '<tr><td colspan="7" class="muted">لا توجد طلبات</td></tr>'}</table></div>${pager(r, 'opg')}`;
}
async function orderModal(no) {
  const o = (await api('/admin/orders/' + no)).order;
  const wa = 'https://wa.me/' + o.phone.replace(/^0/, '20');
  const final = o.status === 'delivered' || o.status === 'cancelled';
  modal(`<h2>طلب ${o.order_no}</h2><p><span class="badge s-${o.status}">${ST[o.status]}</span> · ${dt(o.created_at)}</p>
  <p><b>${esc(o.customer_name)}</b> · ${esc(o.phone)}<br>📍 ${esc(o.address)}${o.notes ? `<br>📝 ${esc(o.notes)}` : ''}<br>الدفع: عند الاستلام</p>
  <div class="tw"><table><tr><th>المنتج</th><th>الوحدة</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr>${o.items.map((i) => `<tr><td>${esc(i.name)}</td><td>${esc(i.unit_label)}</td><td>${i.qty}</td><td>${fmt(i.unit_price)}</td><td>${fmt(i.line_total)}</td></tr>`).join('')}</table></div>
  <p>المجموع: ${fmt(o.subtotal)} · التوصيل: ${fmt(o.delivery_fee)} · <b>الإجمالي: ${fmt(o.total)}</b></p>
  <p class="muted">${o.history.map((h) => `${ST[h.status]} (${dt(h.created_at)})`).join(' ← ')}</p>
  ${final ? '<p class="muted">الطلب منتهٍ ولا يمكن تغيير حالته.</p>' : `<div class="row noprint"><div><label>تحديث الحالة</label><select id="ns">${Object.entries(ST).map(([k, v]) => `<option value="${k}" ${o.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div><button class="btn gold" data-act="setstatus" data-id="${o.order_no}" style="flex:0">حفظ الحالة</button></div>`}
  <div style="margin-top:12px;display:flex;gap:8px" class="noprint"><a class="btn ghost" target="_blank" rel="noopener" href="${wa}" style="text-decoration:none">واتساب العميل</a><button class="btn ghost" data-act="print">طباعة</button><button class="btn ghost" data-act="closemodal">إغلاق</button></div>`);
}

// ---------- العملاء ----------
const CQ = { page: 1, q: '' };
async function vCustomers() {
  const r = await api(`/admin/customers?page=${CQ.page}&limit=20&q=${encodeURIComponent(CQ.q)}`);
  $('#view').innerHTML = `<div class="tools"><input id="cq" placeholder="اسم أو هاتف" value="${esc(CQ.q)}"><button class="btn" data-act="csearch">بحث</button></div><div class="tw"><table><tr><th>الاسم</th><th>الهاتف</th><th>الطلبات</th><th>إجمالي المشتريات</th><th>تاريخ التسجيل</th><th>الحالة</th></tr>${r.items.map((c) => `<tr><td>${esc(c.name)}</td><td>${esc(c.phone)}</td><td>${c.orders_count}</td><td>${fmt(c.spent)}</td><td>${dt(c.created_at)}</td><td><button class="btn sm ${c.active ? 'ghost' : 'red'}" data-act="togglecust" data-id="${c.id}" data-a="${c.active ? 0 : 1}">${c.active ? 'مفعّل (إيقاف)' : 'موقوف (تفعيل)'}</button></td></tr>`).join('') || '<tr><td colspan="6" class="muted">لا يوجد عملاء بعد</td></tr>'}</table></div>${pager(r, 'cpg')}`;
}

// ---------- البانرات ----------
async function vBanners() {
  actions('<button class="btn gold" data-act="newbanner">+ بانر جديد</button>');
  const r = await api('/admin/banners'); S.banners = r.items;
  $('#view').innerHTML = `<p class="muted">تظهر البانرات في أعلى الصفحة الرئيسية بالتطبيق. أبعاد مقترحة 1200×600.</p><div class="grid g2">${r.items.map((b) => `<div class="card"><img src="${esc(b.image_url)}" style="width:100%;height:150px;object-fit:cover;border-radius:10px"><h3>${esc(b.title) || '(بدون عنوان)'}</h3><p class="muted">${esc(b.subtitle)}</p><span class="badge ${b.active ? 'ok' : 'off'}">${b.active ? 'ظاهر' : 'مخفي'}</span> <button class="btn sm ghost" data-act="editbanner" data-id="${b.id}">تعديل</button> <button class="btn sm red" data-act="delbanner" data-id="${b.id}">حذف</button></div>`).join('') || '<p class="muted">لا توجد بانرات.</p>'}</div>`;
}
function bannerForm(id) {
  const b = (S.banners || []).find((x) => x.id === id) || { active: 1, sort_order: 0 };
  const m = modal(`<h2>${id ? 'تعديل بانر' : 'بانر جديد'}</h2><form id="bf"><label>الصورة</label>${imgField('image_id', b.image_id, b.image_url, 'صورة', false, 1400)}<div class="row"><div><label>العنوان</label><input name="title" value="${esc(b.title)}"></div><div><label>نص فرعي</label><input name="subtitle" value="${esc(b.subtitle)}"></div></div>
  <div class="row"><div><label>يفتح قسم</label><select name="category_id"><option value="">— بدون —</option>${S.cats.map((c) => `<option value="${c.id}" ${b.category_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div><div><label>الترتيب</label><input name="sort_order" type="number" value="${b.sort_order}"></div><div><label>الحالة</label><select name="active"><option value="1" ${b.active ? 'selected' : ''}>ظاهر</option><option value="0" ${!b.active ? 'selected' : ''}>مخفي</option></select></div></div>
  <div style="margin-top:16px;display:flex;gap:8px"><button class="btn gold">حفظ</button><button type="button" class="btn ghost" data-act="closemodal">إلغاء</button></div></form>`);
  m.querySelector('#bf').onsubmit = guard(async (e) => { e.preventDefault(); await api('/admin/banners' + (id ? '/' + id : ''), { method: id ? 'PUT' : 'POST', body: formData(e.target) }); closeModal(); toast('تم الحفظ'); vBanners(); });
}

// ---------- التقارير ----------
const RQ = { from: '', to: '' };
async function vReports() {
  const r = await api(`/admin/reports?from=${RQ.from}&to=${RQ.to}`); RQ.from = r.from; RQ.to = r.to;
  const tot = r.daily.reduce((a, d) => a + d.revenue, 0), cnt = r.daily.reduce((a, d) => a + d.orders, 0);
  $('#view').innerHTML = `<div class="tools"><input type="date" id="rf" value="${r.from}"><input type="date" id="rt" value="${r.to}"><button class="btn" data-act="rgo">عرض</button></div>
  <div class="grid g4"><div class="stat"><small>إجمالي المبيعات</small><b>${fmt(tot)}</b></div><div class="stat"><small>عدد الطلبات (بدون الملغي)</small><b>${cnt}</b></div><div class="stat"><small>متوسط الطلب</small><b>${fmt(cnt ? tot / cnt : 0)}</b></div></div>
  <div class="grid g2" style="margin-top:16px"><div class="card"><h3>الأكثر مبيعاً</h3><table><tr><th>المنتج</th><th>الكمية</th><th>المبيعات</th></tr>${r.top_products.map((p) => `<tr><td>${esc(p.name)}</td><td>${p.qty}</td><td>${fmt(p.revenue)}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">لا توجد بيانات</td></tr>'}</table></div>
  <div class="card"><h3>المبيعات حسب القسم</h3><table><tr><th>القسم</th><th>المبيعات</th></tr>${r.by_category.map((c) => `<tr><td>${esc(c.name)}</td><td>${fmt(c.revenue)}</td></tr>`).join('') || '<tr><td colspan="2" class="muted">لا توجد بيانات</td></tr>'}</table></div></div>
  <div class="card"><h3>المبيعات اليومية</h3><table><tr><th>التاريخ</th><th>الطلبات</th><th>المبيعات</th></tr>${r.daily.map((d) => `<tr><td>${d.date}</td><td>${d.orders}</td><td>${fmt(d.revenue)}</td></tr>`).join('')}</table></div>`;
}

// ---------- الإعدادات ----------
async function vSettings() {
  const [s, zr] = await Promise.all([api('/admin/settings'), api('/admin/delivery-zones')]);
  S.cfg = s; S.zones = zr.items || [];
  const f = (n, l, t = 'text') => `<div><label>${l}</label><input name="${n}" type="${t}" ${t === 'number' ? 'step="0.01" min="0"' : ''} value="${esc(n === 'min_order' ? 300 : s[n])}"></div>`;
  const zoneRow = (z = {}) => `<div class="zone-row row" data-id="${esc(z.id || '')}" style="align-items:end;padding:10px;border:1px solid #ddd;border-radius:10px;margin:8px 0"><div style="flex:2"><label>اسم المنطقة</label><input class="zone-name" value="${esc(z.name || '')}" placeholder="مثال: وسط البلد"></div><div style="flex:1"><label>سعر التوصيل (ج.م)</label><input class="zone-fee" type="number" min="0" step="0.01" value="${esc(z.fee ?? 0)}"></div><div style="flex:1"><label>الحالة</label><select class="zone-active"><option value="1" ${z.active !== false ? 'selected' : ''}>مفعلة</option><option value="0" ${z.active === false ? 'selected' : ''}>متوقفة</option></select></div><button type="button" class="btn sm red" data-act="removezone">حذف</button></div>`;
  $('#view').innerHTML = `<form id="sf" class="card"><h3>بيانات المتجر</h3><div class="row">${f('store_name', 'اسم المتجر')}${f('store_tagline', 'الشعار النصي')}</div><label>نبذة</label><textarea name="about" rows="2">${esc(s.about)}</textarea>
  <div class="row"><div><label>شعار المتجر</label>${imgField('logo_image_id', s.logo_image_id, s.logo_url, 'الشعار', true, 512)}</div><div><label>صورة الصفحة الرئيسية (Hero)</label>${imgField('hero_image_id', s.hero_image_id, s.hero_image_url, 'الصورة', false, 1400)}</div></div>
  <div class="row">${f('hero_title', 'عنوان الصفحة الرئيسية')}${f('hero_subtitle', 'نص فرعي')}</div>
  <h3>الشريط المتحرك للعروض</h3><label>اكتب الرسالة التي تظهر أعلى المتجر والتطبيق</label><textarea name="offer_ticker_text" rows="2" maxlength="500" placeholder="مثال: 🔥 خصومات نهاية السنة على منتجات مختارة">${esc(s.offer_ticker_text || '🔥 عروض وخصومات ماركت أبو إسلام')}</textarea><p class="muted">يمكنك تغيير النص في أي وقت ثم الضغط على حفظ الإعدادات.</p>\n  <h3>التواصل</h3><div class="row">${f('whatsapp_number', 'رقم واتساب لاستقبال الطلبات (مثال 01012345678)')}${f('phone', 'هاتف المتجر')}</div>${f('address', 'العنوان')}
  <h3>التوصيل</h3><p class="muted">الحد الأدنى للطلب ثابت: ٣٠٠ جنيه قبل التوصيل.</p>${f('delivery_note', 'ملاحظة التوصيل')}
  <h3>مناطق التوصيل وأسعارها</h3><p class="muted">أضف المناطق التي تظهر للعميل. سعر المنطقة يُضاف تلقائياً لإجمالي الطلب.</p><div id="zoneRows">${S.zones.map(zoneRow).join('')}</div><button type="button" class="btn ghost" data-act="addzone">+ إضافة منطقة</button>
  <button class="btn gold" style="margin-top:16px">حفظ الإعدادات ومناطق التوصيل</button></form>`;
  $('#sf').onsubmit = guard(async (e) => {
    e.preventDefault();
    const zones = [...document.querySelectorAll('.zone-row')].map((row) => ({ id: row.dataset.id, name: row.querySelector('.zone-name').value.trim(), fee: row.querySelector('.zone-fee').value, active: row.querySelector('.zone-active').value === '1' }));
    if (zones.some((z) => !z.name)) throw new Error('اكتب اسم كل منطقة أو احذف الصف الفارغ');
    await Promise.all([api('/admin/settings', { method: 'PUT', body: formData(e.target) }), api('/admin/delivery-zones', { method: 'PUT', body: { zones } })]);
    toast('تم حفظ الإعدادات ومناطق التوصيل'); boot();
  });
}
const VIEWS = { dashboard: vDashboard, products: vProducts, categories: vCategories, offers: vOffers, orders: vOrders, customers: vCustomers, banners: vBanners, reports: vReports, settings: vSettings };

// ---------- الأحداث ----------
const ACT = {
  nav: (t) => go(t.dataset.v), logout, menu: () => $('#side').classList.toggle('open'), closemodal: closeModal, print: () => window.print(),
  addzone: () => $('#zoneRows').insertAdjacentHTML('beforeend', '<div class="zone-row row" data-id="" style="align-items:end;padding:10px;border:1px solid #ddd;border-radius:10px;margin:8px 0"><div style="flex:2"><label>اسم المنطقة</label><input class="zone-name" placeholder="مثال: وسط البلد"></div><div style="flex:1"><label>سعر التوصيل (ج.م)</label><input class="zone-fee" type="number" min="0" step="0.01" value="0"></div><div style="flex:1"><label>الحالة</label><select class="zone-active"><option value="1">مفعلة</option><option value="0">متوقفة</option></select></div><button type="button" class="btn sm red" data-act="removezone">حذف</button></div>'),
  removezone: (t) => t.closest('.zone-row').remove(),
  pick: (t) => t.closest('.imgbox').querySelector('input[type=file]').click(),
  clearimg: (t) => { const b = t.closest('.imgbox'); b.querySelector('input[type=hidden]').value = ''; b.querySelector('img').outerHTML = '<div class="ph">لا توجد صورة</div>'; t.remove(); },
  newproduct: () => productForm(0), editproduct: (t) => productForm(+t.dataset.id),
  delproduct: async (t) => { if (!confirm('حذف هذا المنتج؟ (المنتجات التي لها طلبات سابقة تُخفى بدل الحذف)')) return; const r = await api('/admin/products/' + t.dataset.id, { method: 'DELETE' }); toast(r.archived ? 'للمنتج طلبات سابقة فتم إخفاؤه' : 'تم الحذف'); vProducts(); },
  psearch: () => { PQ.q = $('#pq').value; PQ.category = $('#pc').value; PQ.page = 1; vProducts(); }, ppage: (t) => { PQ.page = +t.dataset.p; vProducts(); },
  addunit: () => $('#ub').insertAdjacentHTML('beforeend', unitRow()), rmunit: (t) => { if (document.querySelectorAll('.urow').length > 1) t.closest('.urow').remove(); },
  newcat: () => catForm(0), editcat: (t) => catForm(+t.dataset.id),
  delcat: async (t) => { if (confirm('حذف القسم؟')) { await api('/admin/categories/' + t.dataset.id, { method: 'DELETE' }); toast('تم الحذف'); vCategories(); } },
  saveoffer: async (t) => {
    const tr = t.closest('tr'); const p = (await api('/admin/products/' + t.dataset.id)).product;
    await api('/admin/products/' + p.id, { method: 'PUT', body: { ...p, discount_percent: tr.querySelector('.o-d').value, offer_ends_at: toUtc(tr.querySelector('.o-e').value), units: p.units.map((u) => ({ ...u, price: u.base_price })) } }); toast('تم حفظ العرض');
  },
  opage: (t) => { OQ.page = +t.dataset.p; vOffers(); },
  osearch: () => { OR.q = $('#oq').value; OR.status = $('#os').value; OR.page = 1; vOrders(); }, opg: (t) => { OR.page = +t.dataset.p; vOrders(); },
  vieworder: (t) => orderModal(t.dataset.id),
  setstatus: async (t) => { const st = $('#ns').value; if (st === 'cancelled' && !confirm('إلغاء الطلب سيُرجع الكميات للمخزون ولا يمكن التراجع. متابعة؟')) return; await api(`/admin/orders/${t.dataset.id}/status`, { method: 'PUT', body: { status: st } }); toast('تم تحديث الحالة'); orderModal(t.dataset.id); vOrders(); },
  csearch: () => { CQ.q = $('#cq').value; CQ.page = 1; vCustomers(); }, cpg: (t) => { CQ.page = +t.dataset.p; vCustomers(); },
  togglecust: async (t) => { await api(`/admin/customers/${t.dataset.id}/active`, { method: 'PUT', body: { active: t.dataset.a === '1' } }); vCustomers(); },
  newbanner: () => bannerForm(0), editbanner: (t) => bannerForm(+t.dataset.id),
  delbanner: async (t) => { if (confirm('حذف البانر؟')) { await api('/admin/banners/' + t.dataset.id, { method: 'DELETE' }); vBanners(); } },
  rgo: () => { RQ.from = $('#rf').value; RQ.to = $('#rt').value; vReports(); },
};
document.addEventListener('change', (e) => {
  if (!e.target.matches('.u-preset')) return;
  const row = e.target.closest('.urow'), opt = e.target.selectedOptions[0];
  row.querySelector('.u-kind').value = opt.dataset.kind || 'piece';
  row.querySelector('.u-factor').value = opt.dataset.factor || 1;
  row.querySelector('.u-step').value = opt.dataset.step || 1;
  row.querySelector('.u-min').value = opt.dataset.min || 1;
});
document.addEventListener('click', (e) => { const t = e.target.closest('[data-act]'); if (t && ACT[t.dataset.act]) guard(ACT[t.dataset.act])(t); });
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('#pq,#oq,#cq')) { e.preventDefault(); ({ pq: 'psearch', oq: 'osearch', cq: 'csearch' })[e.target.id] && ACT[{ pq: 'psearch', oq: 'osearch', cq: 'csearch' }[e.target.id]](); } });
boot();
