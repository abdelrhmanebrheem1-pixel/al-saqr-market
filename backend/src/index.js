// ماركت أبو إسلام – Cloudflare Worker (REST API) + خدمة لوحة الإدارة كملفات ثابتة
import { HttpError, json, hashPassword, randomHex, safeEqual, signToken, verifyToken, normPhone, validPhone, str, toCents, money, int, bool01, readJson } from './lib.js';

const STATUSES = ['new', 'confirmed', 'preparing', 'out_for_delivery', 'delivered', 'cancelled'];
const KINDS = ['piece', 'pack', 'carton', 'kg', 'liter'];
const BASE_UNITS = ['piece', 'kg', 'liter'];
const SETTING_TEXT = ['store_name', 'store_tagline', 'about', 'hero_title', 'hero_subtitle', 'whatsapp_number', 'phone', 'address', 'delivery_note', 'offer_ticker_text'];
const SETTING_IMAGES = ['logo_image_id', 'hero_image_id'];
const DEFAULT_WHATSAPP_NUMBER = '201000407031';
const SETTING_MONEY = { delivery_fee: 'delivery_fee_cents', free_delivery_min: 'free_delivery_min_cents', min_order: 'min_order_cents' };

const imgUrl = (id) => (id ? `/api/images/${id}` : null);

// ---------- أدوات قاعدة البيانات ----------
const all = async (env, sql, ...p) => (await env.DB.prepare(sql).bind(...p).all()).results || [];
const one = async (env, sql, ...p) => (await env.DB.prepare(sql).bind(...p).first()) || null;

async function getSettings(env) {
  const rows = await all(env, 'SELECT key, value FROM settings');
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

async function getDeliveryZones(env, includeInactive = true) {
  const s = await getSettings(env);
  let zones = [];
  try { zones = JSON.parse(s.delivery_zones || '[]'); } catch { zones = []; }
  return Array.isArray(zones) ? zones.filter((z) => z && z.id && String(z.name || '').trim() && (includeInactive || z.active)).map((z) => ({ id: String(z.id), name: String(z.name), fee_cents: Math.max(0, int(z.fee_cents)), active: !!z.active })) : [];
}

async function saveDeliveryZones(request, env) {
  const b = await readJson(request);
  if (!Array.isArray(b.zones) || b.zones.length > 100) throw new HttpError(400, 'قائمة المناطق غير صحيحة');
  const seen = new Set();
  const zones = b.zones.map((z) => {
    const name = str(z.name, 80).trim();
    const id = str(z.id, 40) || randomHex(6);
    if (!name) throw new HttpError(400, 'اسم كل منطقة مطلوب');
    if (seen.has(id)) throw new HttpError(400, 'يوجد تكرار في معرف المنطقة');
    seen.add(id);
    const fee_cents = toCents(z.fee);
    if (fee_cents < 0) throw new HttpError(400, 'سعر التوصيل غير صحيح');
    return { id, name, fee_cents, active: bool01(z.active) === 1 };
  });
  await env.DB.prepare('INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind('delivery_zones', JSON.stringify(zones)).run();
  return json({ ok: true, items: zones.map((z) => ({ ...z, fee: money(z.fee_cents) })) });
}

// ---------- المصادقة ----------
async function authUser(request, env) {
  const h = request.headers.get('authorization') || '';
  if (!h.startsWith('Bearer ')) return null;
  if (!env.JWT_SECRET) throw new HttpError(500, 'JWT_SECRET غير مضبوط على الخادم');
  const p = await verifyToken(h.slice(7), env.JWT_SECRET);
  if (!p) return null;
  const u = await one(env, 'SELECT id, name, phone, role, active FROM users WHERE id = ?', p.sub);
  return u && u.active ? u : null;
}
const requireUser = async (req, env) => { const u = await authUser(req, env); if (!u) throw new HttpError(401, 'يجب تسجيل الدخول'); return u; };
const requireAdmin = async (req, env) => { const u = await requireUser(req, env); if (u.role !== 'admin') throw new HttpError(403, 'غير مصرح'); return u; };
const userOut = (u) => ({ id: u.id, name: u.name, phone: u.phone, role: u.role });

async function checkRate(env, key) {
  const since = Date.now() - 15 * 60 * 1000;
  await env.DB.prepare('DELETE FROM login_attempts WHERE ts < ?').bind(since).run();
  const r = await one(env, 'SELECT COUNT(*) c FROM login_attempts WHERE key = ? AND ts >= ?', key, since);
  if (r.c >= 8) throw new HttpError(429, 'محاولات كثيرة، حاول بعد 15 دقيقة');
}

async function register(request, env) {
  const b = await readJson(request);
  const name = str(b.name, 80), phone = normPhone(b.phone), password = String(b.password || '');
  if (name.length < 2) throw new HttpError(400, 'الاسم مطلوب');
  if (!validPhone(phone)) throw new HttpError(400, 'رقم الهاتف غير صحيح');
  if (password.length < 6 || password.length > 100) throw new HttpError(400, 'كلمة المرور يجب ألا تقل عن 6 أحرف');
  if (await one(env, 'SELECT id FROM users WHERE phone = ?', phone)) throw new HttpError(409, 'رقم الهاتف مسجل بالفعل');
  const salt = randomHex(16);
  const hash = await hashPassword(password, salt);
  const r = await env.DB.prepare("INSERT INTO users (name, phone, password_hash, salt, role) VALUES (?,?,?,?, 'customer')").bind(name, phone, hash, salt).run();
  const user = { id: r.meta.last_row_id, name, phone, role: 'customer' };
  return json({ token: await signToken({ sub: user.id }, env.JWT_SECRET), user }, 201);
}

async function login(request, env) {
  const b = await readJson(request);
  const username = str(b.username, 40).toLowerCase();
  const adminLogin = !!username;
  const phone = adminLogin ? `admin:${username}` : normPhone(b.phone);
  const password = String(b.password || '');
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  const key = `${adminLogin ? phone : phone}|${ip}`;
  await checkRate(env, key);
  const u = await one(env, 'SELECT * FROM users WHERE phone = ?', phone);
  const ok = u && u.active && (!adminLogin || u.role === 'admin') && safeEqual(await hashPassword(password, u.salt), u.password_hash);
  if (!ok) {
    await env.DB.prepare('INSERT INTO login_attempts (key, ts) VALUES (?,?)').bind(key, Date.now()).run();
    throw new HttpError(401, 'اسم المستخدم أو كلمة المرور غير صحيحة');
  }
  await env.DB.prepare('DELETE FROM login_attempts WHERE key = ?').bind(key).run();
  return json({ token: await signToken({ sub: u.id }, env.JWT_SECRET, u.role === 'admin' ? 60 * 60 * 24 * 365 : 60 * 60 * 24 * 30), user: userOut(u) });
}

// إنشاء أول مدير: مرة واحدة فقط وبمفتاح SETUP_KEY السري
async function setupStatus(env) {
  const a = await one(env, "SELECT COUNT(*) c FROM users WHERE role = 'admin'");
  return json({ needs_setup: a.c === 0 });
}
async function setupAdmin(request, env) {
  const b = await readJson(request);
  if ((await one(env, "SELECT COUNT(*) c FROM users WHERE role = 'admin'")).c > 0) throw new HttpError(403, 'تم إنشاء المدير بالفعل');
  if (!env.SETUP_KEY || !safeEqual(String(b.setup_key || ''), env.SETUP_KEY)) throw new HttpError(403, 'مفتاح الإعداد غير صحيح');
  const username = str(b.username, 40).toLowerCase(), phone = `admin:${username}`, password = String(b.password || '');
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) throw new HttpError(400, 'اسم المستخدم يجب أن يكون من 3 إلى 32 حرفاً إنجليزياً أو رقماً');
  if (password.length < 10 || password.length > 100) throw new HttpError(400, 'كلمة المرور يجب ألا تقل عن 10 أحرف');
  const salt = randomHex(16);
  const hash = await hashPassword(password, salt);
  await env.DB.prepare("INSERT INTO users (name, phone, password_hash, salt, role) VALUES ('مدير النظام', ?, ?, ?, 'admin')").bind(phone, hash, salt).run();
  return json({ ok: true }, 201);
}

// ---------- المنتجات (بيع عادي للأفراد فقط) ----------
function offerActive(p) {
  if (Number(p.discount_percent) <= 0) return false;
  if (!p.offer_ends_at) return true;
  const raw = String(p.offer_ends_at).trim();
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw);
  const end = Date.parse(hasZone ? raw : raw.replace(' ', 'T') + 'Z');
  return Number.isFinite(end) && end > Date.now();
}
const effPrice = (cents, pct) => Math.round((cents * (100 - pct)) / 100);

function shapeProduct(p, units, admin = false) {
  const act = offerActive(p);
  const pct = act ? p.discount_percent : 0;
  const us = units.filter((u) => u.product_id === p.id).sort((a, b) => a.sort_order - b.sort_order || a.id - b.id).map((u) => ({
    id: u.id, label: u.label, kind: u.kind, factor: u.kind === 'kg' ? 1 : u.factor, step: u.kind === 'kg' ? 0.125 : u.step, min_qty: u.kind === 'kg' ? 0.125 : u.min_qty,
    price: money(effPrice(u.price_cents, pct)), old_price: pct ? money(u.price_cents) : null,
    max_qty: u.kind === 'kg' ? ([0.125, 0.25, 0.5, 1].filter((w) => w <= p.stock + 1e-9).pop() || 0) : Math.floor((p.stock / u.factor) / u.step) * u.step,
    ...(admin ? { base_price: money(u.price_cents) } : {}),
  }));
  const first = us[0];
  const out = {
    id: p.id, name: p.name, description: p.description, category_id: p.category_id, category_name: p.category_name,
    image_url: imgUrl(p.image_id), base_unit: p.base_unit, stock: p.stock, in_stock: p.stock > 0 && us.some((u) => u.max_qty >= u.min_qty),
    discount_percent: pct, price: first ? first.price : 0, old_price: first ? first.old_price : null, units: us,
  };
  if (admin) Object.assign(out, { image_id: p.image_id, active: !!p.active, low_stock_alert: p.low_stock_alert, offer_ends_at: p.offer_ends_at, raw_discount: p.discount_percent });
  return out;
}
async function unitsFor(env, ids) {
  if (!ids.length) return [];
  return all(env, `SELECT * FROM product_units WHERE product_id IN (${ids.map(() => '?').join(',')})`, ...ids);
}
const likeEsc = (s) => s.replace(/[\\%_]/g, (c) => '\\' + c);

async function listProducts(env, url, admin = false) {
  const q = url.searchParams, where = [], args = [];
  if (!admin) where.push('p.active = 1', 'c.active = 1');
  if (!admin) where.push("p.sales_type = 'retail'");
  const cat = int(q.get('category'), 0); if (cat) { where.push('p.category_id = ?'); args.push(cat); }
  const s = str(q.get('q'), 60); if (s) { where.push("(p.name LIKE ? ESCAPE '\\' OR p.description LIKE ? ESCAPE '\\')"); args.push(`%${likeEsc(s)}%`, `%${likeEsc(s)}%`); }
  if (q.get('offers') === '1') { where.push("p.discount_percent > 0 AND (p.offer_ends_at IS NULL OR p.offer_ends_at > datetime('now'))"); }
  if (q.get('in_stock') === '1') where.push('p.stock > 0');
  const minP = q.get('min_price'), maxP = q.get('max_price');
  const priceExpr = "(SELECT price_cents FROM product_units u WHERE u.product_id = p.id ORDER BY u.sort_order, u.id LIMIT 1)";
  if (minP) { where.push(`${priceExpr} >= ?`); args.push(toCents(minP)); }
  if (maxP) { where.push(`${priceExpr} <= ?`); args.push(toCents(maxP)); }
  const sort = { price_asc: `${priceExpr} ASC`, price_desc: `${priceExpr} DESC`, newest: 'p.id DESC', discount: 'p.discount_percent DESC, p.id DESC' }[q.get('sort')] || 'p.id DESC';
  const limit = Math.min(Math.max(int(q.get('limit'), 20), 1), 50), page = Math.max(int(q.get('page'), 1), 1);
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const base = 'FROM products p JOIN categories c ON c.id = p.category_id ' + w;
  const total = (await one(env, `SELECT COUNT(*) n ${base}`, ...args)).n;
  const rows = await all(env, `SELECT p.*, c.name category_name ${base} ORDER BY ${sort} LIMIT ? OFFSET ?`, ...args, limit, (page - 1) * limit);
  const units = await unitsFor(env, rows.map((r) => r.id));
  return json({ items: rows.map((r) => shapeProduct(r, units, admin)), page, limit, total, has_more: page * limit < total });
}
async function getProduct(env, id, admin = false) {
  const p = await one(env, `SELECT p.*, c.name category_name FROM products p JOIN categories c ON c.id = p.category_id WHERE p.id = ? ${admin ? '' : 'AND p.active = 1 AND c.active = 1'}`, id);
  if (!p) throw new HttpError(404, 'المنتج غير موجود');
  return shapeProduct(p, await unitsFor(env, [p.id]), admin);
}

// ---------- الإعدادات العامة ----------
async function publicConfig(env) {
  const s = await getSettings(env);
  const banners = await all(env, 'SELECT id, title, subtitle, image_id, category_id FROM banners WHERE active = 1 ORDER BY sort_order, id');
  return json({
    store_name: s.store_name, tagline: s.store_tagline, about: s.about, logo_url: imgUrl(s.logo_image_id),
    hero: { title: s.hero_title, subtitle: s.hero_subtitle, image_url: imgUrl(s.hero_image_id) },
    whatsapp_number: s.whatsapp_number || DEFAULT_WHATSAPP_NUMBER, phone: s.phone, address: s.address, delivery_note: s.delivery_note,
    offer_ticker_text: s.offer_ticker_text || '🔥 عروض وخصومات ماركت أبو إسلام · أسعار مميزة وتخفيضات على منتجات مختارة · تابع أحدث العروض أولاً بأول 🔥',
    delivery_fee: money(+s.delivery_fee_cents || 0), free_delivery_min: money(+s.free_delivery_min_cents || 0), min_order: money(Math.max(30000, +s.min_order_cents || 0)),
    banners: banners.map((b) => ({ id: b.id, title: b.title, subtitle: b.subtitle, image_url: imgUrl(b.image_id), category_id: b.category_id })),
  });
}

// ---------- الطلبات ----------
const genOrderNo = () => {
  const d = new Date(), pad = (n) => String(n).padStart(2, '0');
  const alpha = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const r = [...crypto.getRandomValues(new Uint8Array(5))].map((b) => alpha[b % alpha.length]).join('');
  return `SQR-${String(d.getUTCFullYear()).slice(2)}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}-${r}`;
};
const orderOut = (o, items = null, history = null) => ({
  order_no: o.order_no, status: o.status, customer_name: o.customer_name, phone: o.phone, address: o.address, notes: o.notes,
  subtotal: money(o.subtotal_cents), delivery_fee: money(o.delivery_fee_cents), total: money(o.total_cents),
  payment_method: o.payment_method, created_at: o.created_at, updated_at: o.updated_at, id: o.id,
  ...(o.items_count !== undefined ? { items_count: o.items_count } : {}),
  ...(items ? { items: items.map((i) => ({ product_id: i.product_id, name: i.name, unit_label: i.unit_label, qty: i.qty, unit_price: money(i.unit_price_cents), line_total: money(i.line_total_cents) })) } : {}),
  ...(history ? { history } : {}),
});

async function createOrder(request, env) {
  const b = await readJson(request);
  const name = str(b.name, 80), phone = normPhone(b.phone), address = str(b.address, 300), notes = str(b.notes, 300);
  if (name.length < 2) throw new HttpError(400, 'الاسم مطلوب');
  if (!validPhone(phone)) throw new HttpError(400, 'رقم الهاتف غير صحيح');
  let user = await authUser(request, env);
  if (!user) {
    let customer = await one(env, "SELECT id, name, phone, role, active FROM users WHERE phone = ?", phone);
    if (customer && (!customer.active || customer.role !== 'customer')) throw new HttpError(403, 'تعذر استخدام رقم الهاتف ده للطلب');
    if (!customer) {
      const salt = randomHex(16), hash = await hashPassword(randomHex(32), salt);
      try {
        const created = await env.DB.prepare("INSERT INTO users (name, phone, password_hash, salt, role) VALUES (?,?,?,?, 'customer')").bind(name, phone, hash, salt).run();
        customer = { id: created.meta.last_row_id, name, phone, role: 'customer', active: 1 };
      } catch (e) {
        customer = await one(env, "SELECT id, name, phone, role, active FROM users WHERE phone = ?", phone);
        if (!customer || !customer.active || customer.role !== 'customer') throw e;
      }
    }
    user = customer;
  }
  if (name.length < 2) throw new HttpError(400, 'الاسم مطلوب');
  if (!validPhone(phone)) throw new HttpError(400, 'رقم الهاتف غير صحيح');
  if (address.length < 6) throw new HttpError(400, 'العنوان مطلوب بالتفصيل');
  if (!Array.isArray(b.items) || !b.items.length || b.items.length > 60) throw new HttpError(400, 'السلة فارغة أو كبيرة جداً');

  const reqs = b.items.map((i) => ({ unit_id: int(i.unit_id), qty: Number(i.qty) }));
  if (reqs.some((r) => !r.unit_id || !Number.isFinite(r.qty) || r.qty <= 0)) throw new HttpError(400, 'بيانات السلة غير صحيحة');
  const uids = [...new Set(reqs.map((r) => r.unit_id))];
  const rows = await all(env, `SELECT u.*, p.name pname, p.stock, p.discount_percent, p.offer_ends_at, p.active pactive, c.active cactive FROM product_units u JOIN products p ON p.id = u.product_id JOIN categories c ON c.id = p.category_id WHERE u.id IN (${uids.map(() => '?').join(',')})`, ...uids);
  const byId = new Map(rows.map((r) => [r.id, r]));

  const lines = [], need = new Map();
  let subtotal = 0;
  for (const r of reqs) {
    const u = byId.get(r.unit_id);
    if (!u || !u.pactive || !u.cactive) throw new HttpError(409, 'أحد المنتجات لم يعد متاحاً، حدّث السلة');
    const isWeight = u.kind === 'kg';
    if (isWeight && ![0.125, 0.25, 0.5, 1].some((w) => Math.abs(r.qty - w) < 1e-9)) throw new HttpError(400, 'اختر وزنًا من الأوزان المتاحة فقط: ١٢٥ أو ٢٥٠ أو ٥٠٠ أو ١٠٠٠ جرام');
    if (!isWeight && r.qty < u.min_qty - 1e-9) throw new HttpError(400, `أقل كمية لـ ${u.pname} هي ${u.min_qty}`);
    if (!isWeight) {
      const steps = r.qty / u.step;
      if (Math.abs(steps - Math.round(steps)) > 1e-6) throw new HttpError(400, `كمية غير صحيحة للمنتج ${u.pname}`);
    }
    const qty = isWeight ? r.qty : Math.round(r.qty / u.step) * u.step;
    const price = effPrice(u.price_cents, offerActive(u) ? u.discount_percent : 0);
    const line = Math.round(qty * price);
    subtotal += line;
    const baseQty = u.kind === 'kg' ? qty : qty * u.factor;
    need.set(u.product_id, (need.get(u.product_id) || 0) + baseQty);
    lines.push({ u, qty, price, line, baseQty });
  }
  for (const [pid, q] of need) {
    const p = rows.find((x) => x.product_id === pid);
    if (p.stock + 1e-9 < q) throw new HttpError(409, `الكمية المتاحة من ${p.pname} غير كافية`);
  }
  const s = await getSettings(env);
  const minOrderCents = Math.max(30000, +s.min_order_cents || 0);
  if (subtotal < minOrderCents) throw new HttpError(400, `الحد الأدنى للطلب ${money(minOrderCents)} جنيه قبل إضافة التوصيل`);
  const zoneId = str(b.delivery_zone_id, 40);
  const zone = (await getDeliveryZones(env, false)).find((z) => z.id === zoneId);
  if (!zone) throw new HttpError(400, 'اختر منطقة التوصيل من الاختيارات المتاحة');
  const addressWithZone = `المنطقة: ${zone.name} — ${address}`;
  const fee = zone.fee_cents, total = subtotal + fee;

  for (let attempt = 0; attempt < 4; attempt++) {
    const orderNo = genOrderNo();
    const stmts = [];
    // قيد CHECK(stock >= 0) يُلغي الدفعة كاملة (transaction) إذا نفد المخزون بسبب طلب متزامن
    for (const [pid, q] of need) stmts.push(env.DB.prepare('UPDATE products SET stock = stock - ?, updated_at = datetime(\'now\') WHERE id = ?').bind(q, pid));
    stmts.push(env.DB.prepare('INSERT INTO orders (order_no, user_id, customer_name, phone, address, notes, subtotal_cents, delivery_fee_cents, total_cents) VALUES (?,?,?,?,?,?,?,?,?)').bind(orderNo, user.id, name, phone, addressWithZone, notes, subtotal, fee, total));
    for (const l of lines) stmts.push(env.DB.prepare('INSERT INTO order_items (order_id, product_id, name, unit_label, qty, base_qty, unit_price_cents, line_total_cents) VALUES ((SELECT id FROM orders WHERE order_no = ?),?,?,?,?,?,?,?)').bind(orderNo, l.u.product_id, l.u.pname, l.u.label, l.qty, l.baseQty, l.price, l.line));
    stmts.push(env.DB.prepare("INSERT INTO order_status_history (order_id, status) VALUES ((SELECT id FROM orders WHERE order_no = ?), 'new')").bind(orderNo));
    try {
      await env.DB.batch(stmts);
    } catch (e) {
      const m = String(e.message || e);
      if (/CHECK/i.test(m)) throw new HttpError(409, 'نفدت الكمية أثناء إتمام الطلب، راجع السلة وحاول مرة أخرى');
      if (/UNIQUE/i.test(m) && attempt < 3) continue;
      throw e;
    }
    const o = await one(env, 'SELECT * FROM orders WHERE order_no = ?', orderNo);
    const items = await all(env, 'SELECT * FROM order_items WHERE order_id = ?', o.id);
    return json({ order: orderOut(o, items), whatsapp_number: s.whatsapp_number || DEFAULT_WHATSAPP_NUMBER }, 201);
  }
  throw new HttpError(500, 'تعذر إنشاء رقم طلب فريد');
}

async function myOrders(request, env, url) {
  const user = await requireUser(request, env);
  const limit = Math.min(Math.max(int(url.searchParams.get('limit'), 15), 1), 50), page = Math.max(int(url.searchParams.get('page'), 1), 1);
  const total = (await one(env, 'SELECT COUNT(*) n FROM orders WHERE user_id = ?', user.id)).n;
  const rows = await all(env, 'SELECT o.*, (SELECT COUNT(*) FROM order_items i WHERE i.order_id = o.id) items_count FROM orders o WHERE user_id = ? ORDER BY id DESC LIMIT ? OFFSET ?', user.id, limit, (page - 1) * limit);
  return json({ items: rows.map((o) => orderOut(o)), page, limit, total, has_more: page * limit < total });
}
async function orderDetail(env, o, withHistory = true) {
  const items = await all(env, 'SELECT * FROM order_items WHERE order_id = ?', o.id);
  const hist = withHistory ? await all(env, 'SELECT status, created_at FROM order_status_history WHERE order_id = ? ORDER BY id', o.id) : null;
  return orderOut(o, items, hist);
}
async function myOrder(request, env, no) {
  const user = await requireUser(request, env);
  const o = await one(env, 'SELECT * FROM orders WHERE order_no = ? AND user_id = ?', no, user.id);
  if (!o) throw new HttpError(404, 'الطلب غير موجود');
  return json({ order: await orderDetail(env, o) });
}

// تغيير الحالة (مع إرجاع المخزون عند الإلغاء) – يُستخدم من العميل (إلغاء طلب جديد) ومن المدير
async function changeStatus(env, o, status) {
  if (!STATUSES.includes(status)) throw new HttpError(400, 'حالة غير صحيحة');
  if (o.status === status) return;
  if (o.status === 'cancelled' || o.status === 'delivered') throw new HttpError(409, 'لا يمكن تغيير حالة طلب منتهٍ');
  const stmts = [];
  if (status === 'cancelled') {
    const items = await all(env, 'SELECT product_id, base_qty FROM order_items WHERE order_id = ?', o.id);
    for (const i of items) stmts.push(env.DB.prepare('UPDATE products SET stock = stock + ? WHERE id = ?').bind(i.base_qty, i.product_id));
  }
  stmts.push(env.DB.prepare("UPDATE orders SET status = ?, updated_at = datetime('now') WHERE id = ? AND status = ?").bind(status, o.id, o.status));
  stmts.push(env.DB.prepare('INSERT INTO order_status_history (order_id, status) VALUES (?,?)').bind(o.id, status));
  await env.DB.batch(stmts);
}
async function cancelMine(request, env, no) {
  const user = await requireUser(request, env);
  const o = await one(env, 'SELECT * FROM orders WHERE order_no = ? AND user_id = ?', no, user.id);
  if (!o) throw new HttpError(404, 'الطلب غير موجود');
  if (o.status !== 'new') throw new HttpError(409, 'لا يمكن إلغاء الطلب بعد تأكيده، تواصل مع المتجر');
  await changeStatus(env, o, 'cancelled');
  return json({ order: await orderDetail(env, await one(env, 'SELECT * FROM orders WHERE id = ?', o.id)) });
}

// ---------- الصور (مخزنة داخل D1، بدون R2) ----------
const IMG_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
function sniffImage(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57 && bytes[9] === 0x45) return 'image/webp';
  return null;
}
async function uploadImage(request, env) {
  const buf = new Uint8Array(await request.arrayBuffer());
  if (!buf.length) throw new HttpError(400, 'لا توجد صورة');
  if (buf.length > 1_500_000) throw new HttpError(413, 'حجم الصورة كبير (الحد 1.5 ميجا)');
  const mime = sniffImage(buf);
  if (!mime || !IMG_TYPES.includes(mime)) throw new HttpError(400, 'صيغة الصورة غير مدعومة (JPG/PNG/WebP)');
  const id = randomHex(12);
  await env.DB.prepare('INSERT INTO images (id, mime, data, size) VALUES (?,?,?,?)').bind(id, mime, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), buf.length).run();
  return json({ id, url: imgUrl(id) }, 201);
}
async function serveImage(env, id, request) {
  const r = await one(env, 'SELECT mime, data FROM images WHERE id = ?', id);
  if (!r) return new Response('Not found', { status: 404 });
  const etag = `"${id}"`;
  const h = { 'content-type': r.mime, 'cache-control': 'public, max-age=31536000, immutable', etag, 'x-content-type-options': 'nosniff' };
  if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers: h });
  return new Response(new Uint8Array(r.data), { headers: h });
}
// حذف الصورة إذا لم يعد يستخدمها أي عنصر
async function gcImage(env, id) {
  if (!id) return;
  const used = await one(env, `SELECT (SELECT COUNT(*) FROM products WHERE image_id=?1) + (SELECT COUNT(*) FROM banners WHERE image_id=?1) + (SELECT COUNT(*) FROM categories WHERE image_id=?1) + (SELECT COUNT(*) FROM settings WHERE key IN ('logo_image_id','hero_image_id') AND value=?1) n`, id);
  if (used.n === 0) await env.DB.prepare('DELETE FROM images WHERE id = ?').bind(id).run();
}
const imageIdOrNull = async (env, v) => {
  const id = str(v, 40);
  if (!id) return null;
  if (!(await one(env, 'SELECT id FROM images WHERE id = ?', id))) throw new HttpError(400, 'الصورة غير موجودة');
  return id;
};

// ---------- لوحة الإدارة: المنتجات ----------
async function parseProduct(env, b) {
  const name = str(b.name, 120);
  if (name.length < 2) throw new HttpError(400, 'اسم المنتج مطلوب');
  const category_id = int(b.category_id);
  if (!(await one(env, 'SELECT id FROM categories WHERE id = ?', category_id))) throw new HttpError(400, 'القسم غير صحيح');
  const base_unit = BASE_UNITS.includes(b.base_unit) ? b.base_unit : 'piece';
  const sales_type = 'retail';
  const stock = Number(b.stock);
  if (!Number.isFinite(stock) || stock < 0) throw new HttpError(400, 'المخزون غير صحيح');
  const discount = int(b.discount_percent, 0);
  if (discount < 0 || discount > 90) throw new HttpError(400, 'الخصم يجب أن يكون بين 0 و 90');
  const ends = str(b.offer_ends_at, 25).replace('T', ' ');
  if (ends && !/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}(:\d{2})?)?$/.test(ends)) throw new HttpError(400, 'تاريخ نهاية العرض غير صحيح');
  if (!Array.isArray(b.units) || !b.units.length || b.units.length > 8) throw new HttpError(400, 'أضف وحدة بيع واحدة على الأقل');
  const units = b.units.map((u) => {
    const label = str(u.label, 40), kind = u.kind;
    const factor = kind === 'kg' ? 1 : Number(u.factor || 1), step = kind === 'kg' ? 0.125 : Number(u.step || 1), min_qty = kind === 'kg' ? 0.125 : Number(u.min_qty || step);
    if (!label || !KINDS.includes(kind) || !(factor > 0) || !(step > 0) || !(min_qty > 0)) throw new HttpError(400, 'بيانات وحدة البيع غير صحيحة');
    return { label, kind, factor, step, min_qty, price_cents: toCents(u.price), id: int(u.id, 0) };
  });
  return {
    name, category_id, description: str(b.description, 1000), base_unit, sales_type, stock, discount, ends: ends || null, units,
    low: Math.max(Number(b.low_stock_alert ?? 5) || 0, 0), active: b.active === undefined ? 1 : bool01(b.active),
    image_id: await imageIdOrNull(env, b.image_id),
  };
}
async function saveProduct(request, env, id) {
  const p = await parseProduct(env, await readJson(request));
  const stmts = [];
  let oldImage = null;
  if (id) {
    const ex = await one(env, 'SELECT image_id FROM products WHERE id = ?', id);
    if (!ex) throw new HttpError(404, 'المنتج غير موجود');
    oldImage = ex.image_id;
    stmts.push(env.DB.prepare("UPDATE products SET category_id=?, name=?, description=?, image_id=?, base_unit=?, sales_type=?, stock=?, low_stock_alert=?, discount_percent=?, offer_ends_at=?, active=?, updated_at=datetime('now') WHERE id=?").bind(p.category_id, p.name, p.description, p.image_id, p.base_unit, p.sales_type, p.stock, p.low, p.discount, p.ends, p.active, id));
    // نحدّث الوحدات الموجودة ونحذف المحذوفة ونضيف الجديدة (للحفاظ على ids)
    const keep = p.units.filter((u) => u.id).map((u) => u.id);
    const existing = (await all(env, 'SELECT id FROM product_units WHERE product_id = ?', id)).map((r) => r.id);
    for (const e of existing) if (!keep.includes(e)) stmts.push(env.DB.prepare('DELETE FROM product_units WHERE id = ?').bind(e));
    p.units.forEach((u, i) => {
      if (u.id && existing.includes(u.id)) stmts.push(env.DB.prepare('UPDATE product_units SET label=?, kind=?, factor=?, price_cents=?, step=?, min_qty=?, sort_order=? WHERE id=? AND product_id=?').bind(u.label, u.kind, u.factor, u.price_cents, u.step, u.min_qty, i, u.id, id));
      else stmts.push(env.DB.prepare('INSERT INTO product_units (product_id, label, kind, factor, price_cents, step, min_qty, sort_order) VALUES (?,?,?,?,?,?,?,?)').bind(id, u.label, u.kind, u.factor, u.price_cents, u.step, u.min_qty, i));
    });
    await env.DB.batch(stmts);
  } else {
    const r = await env.DB.prepare('INSERT INTO products (category_id, name, description, image_id, base_unit, sales_type, stock, low_stock_alert, discount_percent, offer_ends_at, active) VALUES (?,?,?,?,?,?,?,?,?,?,?)').bind(p.category_id, p.name, p.description, p.image_id, p.base_unit, p.sales_type, p.stock, p.low, p.discount, p.ends, p.active).run();
    id = r.meta.last_row_id;
    await env.DB.batch(p.units.map((u, i) => env.DB.prepare('INSERT INTO product_units (product_id, label, kind, factor, price_cents, step, min_qty, sort_order) VALUES (?,?,?,?,?,?,?,?)').bind(id, u.label, u.kind, u.factor, u.price_cents, u.step, u.min_qty, i)));
  }
  if (oldImage && oldImage !== p.image_id) await gcImage(env, oldImage);
  return json({ product: await getProduct(env, id, true) }, 201);
}
async function deleteProduct(env, id) {
  const p = await one(env, 'SELECT image_id FROM products WHERE id = ?', id);
  if (!p) throw new HttpError(404, 'المنتج غير موجود');
  const inOrders = await one(env, 'SELECT COUNT(*) n FROM order_items WHERE product_id = ?', id);
  if (inOrders.n > 0) { // له طلبات سابقة: نخفيه بدل الحذف للحفاظ على السجل
    await env.DB.prepare("UPDATE products SET active = 0, updated_at = datetime('now') WHERE id = ?").bind(id).run();
    return json({ ok: true, archived: true });
  }
  await env.DB.prepare('DELETE FROM products WHERE id = ?').bind(id).run();
  await gcImage(env, p.image_id);
  return json({ ok: true, archived: false });
}

// ---------- لوحة الإدارة: الأقسام والبانرات ----------
async function saveCategory(request, env, id) {
  const b = await readJson(request);
  const name = str(b.name, 60); if (name.length < 2) throw new HttpError(400, 'اسم القسم مطلوب');
  const icon = str(b.icon, 8) || '🛒', sort = int(b.sort_order), active = b.active === undefined ? 1 : bool01(b.active);
  const image_id = await imageIdOrNull(env, b.image_id);
  if (id) {
    const ex = await one(env, 'SELECT image_id FROM categories WHERE id = ?', id); if (!ex) throw new HttpError(404, 'القسم غير موجود');
    await env.DB.prepare('UPDATE categories SET name=?, icon=?, image_id=?, sort_order=?, active=? WHERE id=?').bind(name, icon, image_id, sort, active, id).run();
    if (ex.image_id && ex.image_id !== image_id) await gcImage(env, ex.image_id);
  } else {
    id = (await env.DB.prepare('INSERT INTO categories (name, icon, image_id, sort_order, active) VALUES (?,?,?,?,?)').bind(name, icon, image_id, sort, active).run()).meta.last_row_id;
  }
  return json({ category: catOut(await one(env, 'SELECT * FROM categories WHERE id = ?', id)) }, 201);
}
const catOut = (c) => ({ id: c.id, name: c.name, icon: c.icon, image_url: imgUrl(c.image_id), image_id: c.image_id, sort_order: c.sort_order, active: !!c.active, ...(c.products_count !== undefined ? { products_count: c.products_count } : {}) });
async function deleteCategory(env, id) {
  const n = await one(env, 'SELECT COUNT(*) n FROM products WHERE category_id = ?', id);
  if (n.n > 0) throw new HttpError(409, 'لا يمكن حذف قسم يحتوي على منتجات، انقل المنتجات أو عطّل القسم');
  const c = await one(env, 'SELECT image_id FROM categories WHERE id = ?', id);
  await env.DB.prepare('DELETE FROM categories WHERE id = ?').bind(id).run();
  if (c) await gcImage(env, c.image_id);
  return json({ ok: true });
}
async function saveBanner(request, env, id) {
  const b = await readJson(request);
  const title = str(b.title, 80), subtitle = str(b.subtitle, 160), sort = int(b.sort_order), active = b.active === undefined ? 1 : bool01(b.active);
  const image_id = await imageIdOrNull(env, b.image_id);
  if (!image_id) throw new HttpError(400, 'صورة البانر مطلوبة');
  const category_id = int(b.category_id, 0) || null;
  if (id) {
    const ex = await one(env, 'SELECT image_id FROM banners WHERE id = ?', id); if (!ex) throw new HttpError(404, 'البانر غير موجود');
    await env.DB.prepare('UPDATE banners SET title=?, subtitle=?, image_id=?, category_id=?, sort_order=?, active=? WHERE id=?').bind(title, subtitle, image_id, category_id, sort, active, id).run();
    if (ex.image_id !== image_id) await gcImage(env, ex.image_id);
  } else id = (await env.DB.prepare('INSERT INTO banners (title, subtitle, image_id, category_id, sort_order, active) VALUES (?,?,?,?,?,?)').bind(title, subtitle, image_id, category_id, sort, active).run()).meta.last_row_id;
  return json({ banner: await bannerOut(env, id) }, 201);
}
const bannerOut = async (env, id) => { const b = await one(env, 'SELECT * FROM banners WHERE id = ?', id); return { ...b, image_url: imgUrl(b.image_id), active: !!b.active }; };

async function saveSettings(request, env) {
  const b = await readJson(request);
  const stmts = [];
  const put = (k, v) => stmts.push(env.DB.prepare('INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, String(v)));
  for (const k of SETTING_TEXT) if (b[k] !== undefined) put(k, str(b[k], k === 'about' ? 600 : 200));
  if (b.whatsapp_number !== undefined) { const w = normPhone(b.whatsapp_number).replace(/^0/, '20'); if (w && !validPhone(w)) throw new HttpError(400, 'رقم واتساب غير صحيح'); stmts.pop(); put('whatsapp_number', w); }
  for (const [k, col] of Object.entries(SETTING_MONEY)) if (b[k] !== undefined) put(col, toCents(b[k]));
  const old = [];
  for (const k of SETTING_IMAGES) if (b[k] !== undefined) {
    const nid = await imageIdOrNull(env, b[k]);
    const cur = await one(env, 'SELECT value FROM settings WHERE key = ?', k);
    if (cur && cur.value && cur.value !== (nid || '')) old.push(cur.value);
    put(k, nid || '');
  }
  if (stmts.length) await env.DB.batch(stmts);
  for (const o of old) await gcImage(env, o);
  return json({ ok: true });
}
async function adminSettings(env) {
  const s = await getSettings(env);
  const out = { ...s };
  for (const [k, col] of Object.entries(SETTING_MONEY)) { out[k] = k === 'min_order' ? money(Math.max(30000, +s[col] || 0)) : money(+s[col] || 0); delete out[col]; }
  out.logo_url = imgUrl(s.logo_image_id); out.hero_image_url = imgUrl(s.hero_image_id);
  return json(out);
}

// ---------- لوحة الإدارة: الطلبات والعملاء والإحصائيات ----------
async function adminOrders(env, url) {
  const q = url.searchParams, where = [], args = [];
  const st = q.get('status'); if (st && STATUSES.includes(st)) { where.push('o.status = ?'); args.push(st); }
  const s = str(q.get('q'), 40); if (s) { where.push("(o.order_no LIKE ? ESCAPE '\\' OR o.phone LIKE ? ESCAPE '\\' OR o.customer_name LIKE ? ESCAPE '\\')"); const l = `%${likeEsc(s)}%`; args.push(l, l, l); }
  const limit = Math.min(Math.max(int(q.get('limit'), 20), 1), 100), page = Math.max(int(q.get('page'), 1), 1);
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = (await one(env, `SELECT COUNT(*) n FROM orders o ${w}`, ...args)).n;
  const rows = await all(env, `SELECT o.*, (SELECT COUNT(*) FROM order_items i WHERE i.order_id = o.id) items_count FROM orders o ${w} ORDER BY o.id DESC LIMIT ? OFFSET ?`, ...args, limit, (page - 1) * limit);
  return json({ items: rows.map((o) => orderOut(o)), page, limit, total, has_more: page * limit < total });
}
async function adminCustomers(env, url) {
  const q = url.searchParams, limit = Math.min(Math.max(int(q.get('limit'), 20), 1), 100), page = Math.max(int(q.get('page'), 1), 1);
  const s = str(q.get('q'), 40), l = `%${likeEsc(s)}%`;
  const w = s ? "WHERE u.role='customer' AND (u.name LIKE ? ESCAPE '\\' OR u.phone LIKE ? ESCAPE '\\')" : "WHERE u.role='customer'";
  const a = s ? [l, l] : [];
  const total = (await one(env, `SELECT COUNT(*) n FROM users u ${w}`, ...a)).n;
  const rows = await all(env, `SELECT u.id, u.name, u.phone, u.active, u.created_at, (SELECT COUNT(*) FROM orders o WHERE o.user_id=u.id AND o.status!='cancelled') orders_count, (SELECT COALESCE(SUM(total_cents),0) FROM orders o WHERE o.user_id=u.id AND o.status!='cancelled') spent_cents FROM users u ${w} ORDER BY u.id DESC LIMIT ? OFFSET ?`, ...a, limit, (page - 1) * limit);
  return json({ items: rows.map((r) => ({ id: r.id, name: r.name, phone: r.phone, active: !!r.active, created_at: r.created_at, orders_count: r.orders_count, spent: money(r.spent_cents) })), page, limit, total, has_more: page * limit < total });
}
async function adminStats(env) {
  const rev = (cond) => one(env, `SELECT COUNT(*) n, COALESCE(SUM(total_cents),0) t FROM orders WHERE status != 'cancelled' AND ${cond}`);
  const [today, week, month, all_] = await Promise.all([rev("date(created_at)=date('now')"), rev("created_at >= datetime('now','-7 days')"), rev("created_at >= datetime('now','-30 days')"), rev('1=1')]);
  const byStatus = await all(env, 'SELECT status, COUNT(*) n FROM orders GROUP BY status');
  const low = await all(env, 'SELECT id, name, stock, base_unit FROM products WHERE active=1 AND stock <= low_stock_alert ORDER BY stock LIMIT 10');
  const counts = await one(env, "SELECT (SELECT COUNT(*) FROM products WHERE active=1) products, (SELECT COUNT(*) FROM users WHERE role='customer') customers, (SELECT COUNT(*) FROM orders WHERE status='new') new_orders");
  const f = (r) => ({ orders: r.n, revenue: money(r.t) });
  return json({ today: f(today), week: f(week), month: f(month), total: f(all_), by_status: Object.fromEntries(byStatus.map((r) => [r.status, r.n])), low_stock: low, ...counts });
}
async function adminReports(env, url) {
  const from = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('from') || '') ? url.searchParams.get('from') : new Date(Date.now() - 29 * 864e5).toISOString().slice(0, 10);
  const to = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('to') || '') ? url.searchParams.get('to') : new Date().toISOString().slice(0, 10);
  const daily = await all(env, "SELECT date(created_at) d, COUNT(*) orders, SUM(total_cents) t FROM orders WHERE status!='cancelled' AND date(created_at) BETWEEN ? AND ? GROUP BY d ORDER BY d", from, to);
  const top = await all(env, "SELECT i.name, SUM(i.qty) qty, SUM(i.line_total_cents) t FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.status!='cancelled' AND date(o.created_at) BETWEEN ? AND ? GROUP BY i.product_id, i.name ORDER BY t DESC LIMIT 10", from, to);
  const cats = await all(env, "SELECT c.name, SUM(i.line_total_cents) t FROM order_items i JOIN orders o ON o.id=i.order_id JOIN products p ON p.id=i.product_id JOIN categories c ON c.id=p.category_id WHERE o.status!='cancelled' AND date(o.created_at) BETWEEN ? AND ? GROUP BY c.id ORDER BY t DESC", from, to);
  return json({ from, to, daily: daily.map((r) => ({ date: r.d, orders: r.orders, revenue: money(r.t) })), top_products: top.map((r) => ({ name: r.name, qty: r.qty, revenue: money(r.t) })), by_category: cats.map((r) => ({ name: r.name, revenue: money(r.t) })) });
}

// ---------- الموجّه ----------
async function route(request, env, url) {
  const m = request.method, p = url.pathname;
  let r;
  if (m === 'GET' && p === '/api/health') return json({ ok: true });
  if (m === 'GET' && p === '/api/config') return publicConfig(env);
  if (m === 'GET' && p === '/api/delivery-zones') return json({ items: (await getDeliveryZones(env, false)).map((z) => ({ id: z.id, name: z.name, fee: money(z.fee_cents) })) });
  if (m === 'GET' && p === '/api/categories') {
    const rows = await all(env, 'SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id=c.id AND p.active=1) products_count FROM categories c WHERE c.active=1 ORDER BY sort_order, id');
    return json({ items: rows.map(catOut) });
  }
  if (m === 'GET' && p === '/api/products') return listProducts(env, url);
  if (m === 'GET' && (r = p.match(/^\/api\/products\/(\d+)$/))) return json({ product: await getProduct(env, +r[1]) });
  if (m === 'GET' && (r = p.match(/^\/api\/images\/([0-9a-f]{24})$/))) return serveImage(env, r[1], request);
  if (m === 'POST' && p === '/api/auth/register') return register(request, env);
  if (m === 'POST' && p === '/api/auth/login') return login(request, env);
  if (m === 'GET' && p === '/api/me') return json({ user: userOut(await requireUser(request, env)) });
  if (m === 'GET' && p === '/api/setup/status') return setupStatus(env);
  if (m === 'POST' && p === '/api/setup') return setupAdmin(request, env);
  if (m === 'POST' && p === '/api/orders') return createOrder(request, env);
  if (m === 'GET' && p === '/api/orders') return myOrders(request, env, url);
  if (m === 'GET' && (r = p.match(/^\/api\/orders\/([A-Z0-9-]+)$/))) return myOrder(request, env, r[1]);
  if (m === 'POST' && (r = p.match(/^\/api\/orders\/([A-Z0-9-]+)\/cancel$/))) return cancelMine(request, env, r[1]);

  if (p.startsWith('/api/admin/')) {
    await requireAdmin(request, env);
    const a = p.slice(11);
    if (m === 'GET' && a === 'stats') return adminStats(env);
    if (m === 'GET' && a === 'reports') return adminReports(env, url);
    if (m === 'POST' && a === 'images') return uploadImage(request, env);
    if (m === 'GET' && a === 'products') return listProducts(env, url, true);
    if (m === 'POST' && a === 'products') return saveProduct(request, env, 0);
    if ((r = a.match(/^products\/(\d+)$/))) {
      if (m === 'GET') return json({ product: await getProduct(env, +r[1], true) });
      if (m === 'PUT') return saveProduct(request, env, +r[1]);
      if (m === 'DELETE') return deleteProduct(env, +r[1]);
    }
    if (m === 'GET' && a === 'categories') return json({ items: (await all(env, 'SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id=c.id) products_count FROM categories c ORDER BY sort_order, id')).map(catOut) });
    if (m === 'POST' && a === 'categories') return saveCategory(request, env, 0);
    if ((r = a.match(/^categories\/(\d+)$/))) {
      if (m === 'PUT') return saveCategory(request, env, +r[1]);
      if (m === 'DELETE') return deleteCategory(env, +r[1]);
    }
    if (m === 'GET' && a === 'banners') return json({ items: await Promise.all((await all(env, 'SELECT id FROM banners ORDER BY sort_order, id')).map((b) => bannerOut(env, b.id))) });
    if (m === 'POST' && a === 'banners') return saveBanner(request, env, 0);
    if ((r = a.match(/^banners\/(\d+)$/))) {
      if (m === 'PUT') return saveBanner(request, env, +r[1]);
      if (m === 'DELETE') { const b = await one(env, 'SELECT image_id FROM banners WHERE id = ?', +r[1]); await env.DB.prepare('DELETE FROM banners WHERE id = ?').bind(+r[1]).run(); if (b) await gcImage(env, b.image_id); return json({ ok: true }); }
    }
    if (m === 'GET' && a === 'settings') return adminSettings(env);
    if (m === 'PUT' && a === 'settings') return saveSettings(request, env);
    if (m === 'GET' && a === 'delivery-zones') return json({ items: (await getDeliveryZones(env)).map((z) => ({ id: z.id, name: z.name, fee: money(z.fee_cents), active: z.active })) });
    if (m === 'PUT' && a === 'delivery-zones') return saveDeliveryZones(request, env);
    if (m === 'GET' && a === 'orders') return adminOrders(env, url);
    if ((r = a.match(/^orders\/([A-Z0-9-]+)$/)) && m === 'GET') {
      const o = await one(env, 'SELECT * FROM orders WHERE order_no = ?', r[1]); if (!o) throw new HttpError(404, 'الطلب غير موجود');
      return json({ order: await orderDetail(env, o) });
    }
    if ((r = a.match(/^orders\/([A-Z0-9-]+)\/status$/)) && m === 'PUT') {
      const o = await one(env, 'SELECT * FROM orders WHERE order_no = ?', r[1]); if (!o) throw new HttpError(404, 'الطلب غير موجود');
      await changeStatus(env, o, (await readJson(request)).status);
      return json({ order: await orderDetail(env, await one(env, 'SELECT * FROM orders WHERE id = ?', o.id)) });
    }
    if (m === 'GET' && a === 'customers') return adminCustomers(env, url);
    if ((r = a.match(/^customers\/(\d+)\/active$/)) && m === 'PUT') {
      const b = await readJson(request);
      await env.DB.prepare("UPDATE users SET active = ? WHERE id = ? AND role = 'customer'").bind(bool01(b.active), +r[1]).run();
      return json({ ok: true });
    }
  }
  throw new HttpError(404, 'المسار غير موجود');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS ? env.ASSETS.fetch(request) : new Response('Not found', { status: 404 });
    try {
      return await route(request, env, url);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, ...(e.extra || {}) }, e.status);
      console.error('Unhandled', e && e.stack || e);
      return json({ error: 'حدث خطأ غير متوقع في الخادم' }, 500);
    }
  },
};
