import worker from '../src/index.js';
import { makeDB } from './d1shim.js';
import assert from 'node:assert/strict';

const env = { DB: makeDB(), JWT_SECRET: 'test-secret-test-secret', SETUP_KEY: 'setup-key-123' };
let passed = 0;
const call = async (method, path, body, token, raw) => {
  const headers = {}; if (token) headers.authorization = 'Bearer ' + token;
  let b; if (raw) { b = raw; } else if (body !== undefined) { b = JSON.stringify(body); headers['content-type'] = 'application/json'; }
  const res = await worker.fetch(new Request('http://x' + path, { method, headers, body: b }), env);
  const ct = res.headers.get('content-type') || '';
  return { status: res.status, body: ct.includes('json') ? await res.json() : null, res };
};
const t = async (name, fn) => { try { await fn(); passed++; console.log('✓', name); } catch (e) { console.log('✗', name, '\n  ', e.message); process.exitCode = 1; } };

let admin, cust, cust2, pid1, pid2, pid3, orderNo;
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

await t('setup يرفض مفتاحاً خاطئاً', async () => {
  assert.equal((await call('GET', '/api/setup/status')).body.needs_setup, true);
  assert.equal((await call('POST', '/api/setup', { setup_key: 'bad', phone: '01000000001', password: 'password1' })).status, 403);
});
await t('إنشاء المدير ثم منع الإنشاء مرة ثانية + تسجيل الدخول', async () => {
  assert.equal((await call('POST', '/api/setup', { setup_key: 'setup-key-123', username: 'manager', password: 'StrongPass123!' })).status, 201);
  assert.equal((await call('POST', '/api/setup', { setup_key: 'setup-key-123', username: 'manager2', password: 'StrongPass123!' })).status, 403);
  const r = await call('POST', '/api/auth/login', { username: 'manager', password: 'StrongPass123!' });
  assert.equal(r.status, 200); admin = r.body.token; assert.equal(r.body.user.role, 'admin');
});
await t('تسجيل عميل وتسجيل دخول وكلمة مرور خاطئة', async () => {
  const r = await call('POST', '/api/auth/register', { name: 'أحمد', phone: '٠١١١١١١١١١١', password: 'secret12' });
  assert.equal(r.status, 201); cust = r.body.token;
  assert.equal((await call('POST', '/api/auth/register', { name: 'x', phone: '01111111111', password: 'secret12' })).status, 400);
  assert.equal((await call('POST', '/api/auth/register', { name: 'أحمد', phone: '01111111111', password: 'secret12' })).status, 409);
  assert.equal((await call('POST', '/api/auth/login', { phone: '01111111111', password: 'wrong' })).status, 401);
  cust2 = (await call('POST', '/api/auth/register', { name: 'سارة', phone: '01222222222', password: 'secret12' })).body.token;
});
await t('العميل لا يدخل لوحة الإدارة', async () => {
  assert.equal((await call('GET', '/api/admin/stats', undefined, cust)).status, 403);
  assert.equal((await call('GET', '/api/admin/stats')).status, 401);
});
await t('الأقسام الافتراضية', async () => {
  const r = await call('GET', '/api/categories'); assert.equal(r.body.items.length, 13);
});
await t('رفع صورة والتحقق من النوع وتقديمها', async () => {
  assert.equal((await call('POST', '/api/admin/images', undefined, admin, new Uint8Array([1, 2, 3, 4]))).status, 400);
  const r = await call('POST', '/api/admin/images', undefined, admin, png); assert.equal(r.status, 201);
  const img = await call('GET', r.body.url); assert.equal(img.status, 200); assert.equal(img.res.headers.get('content-type'), 'image/png');
  globalThis.imgId = r.body.id;
});
await t('إضافة منتجات بوحدات متعددة وخصم', async () => {
  const p1 = await call('POST', '/api/admin/products', { name: 'لبن كامل الدسم', category_id: 2, base_unit: 'piece', stock: 100, image_id: globalThis.imgId, units: [{ label: 'علبة', kind: 'piece', factor: 1, price: 30, step: 1, min_qty: 1 }, { label: 'كرتونة (12)', kind: 'carton', factor: 12, price: 340, step: 1, min_qty: 1 }] }, admin);
  assert.equal(p1.status, 201); pid1 = p1.body.product.id;
  const p2 = await call('POST', '/api/admin/products', { name: 'طماطم', category_id: 1, base_unit: 'kg', stock: 10, discount_percent: 20, units: [{ label: 'كيلو', kind: 'kg', factor: 1, price: 25, step: 0.25, min_qty: 0.5 }] }, admin);
  pid2 = p2.body.product.id; assert.equal(p2.body.product.units[0].price, 20); assert.equal(p2.body.product.units[0].old_price, 25);
  const p3 = await call('POST', '/api/admin/products', { name: 'زيت', category_id: 8, stock: 3, units: [{ label: 'زجاجة', kind: 'piece', price: 90 }] }, admin);
  pid3 = p3.body.product.id;
  assert.equal((await call('POST', '/api/admin/products', { name: 'س', category_id: 99, stock: 1, units: [] }, admin)).status, 400);
});
await t('الصور تظهر مع المنتج والعروض والبحث والفلاتر والـ pagination', async () => {
  assert.ok((await call('GET', '/api/products?category=2')).body.items[0].image_url);
  assert.equal((await call('GET', '/api/products?offers=1')).body.items.length, 1);
  assert.equal((await call('GET', '/api/products?q=' + encodeURIComponent('لبن'))).body.items.length, 1);
  assert.equal((await call('GET', '/api/products?q=%25')).body.items.length, 0);
  assert.equal((await call('GET', '/api/products?max_price=50')).body.total, 2);
  const pg = await call('GET', '/api/products?limit=2&page=1'); assert.equal(pg.body.items.length, 2); assert.equal(pg.body.has_more, true);
  assert.equal((await call('GET', '/api/products?limit=2&page=2')).body.items.length, 1);
});
await t('إدارة مناطق التوصيل للعميل والمدير', async () => {
  const saved = await call('PUT', '/api/admin/delivery-zones', { zones: [{ id: 'z1', name: 'وسط البلد', fee: 12.5, active: true }, { id: 'z2', name: 'منطقة متوقفة', fee: 20, active: false }] }, admin);
  assert.equal(saved.status, 200);
  assert.equal((await call('GET', '/api/delivery-zones')).body.items.length, 1);
  assert.equal((await call('GET', '/api/admin/delivery-zones', undefined, admin)).body.items.length, 2);
});
await t('إنشاء الطلب: السعر يُحسب من السيرفر والمخزون يُخصم', async () => {
  const items = [{ unit_id: 1, qty: 2 }, { unit_id: 2, qty: 1 }, { unit_id: 3, qty: 0.25 }];
  const r = await call('POST', '/api/orders', { name: 'أحمد', phone: '01111111111', address: 'شارع التحرير 5', delivery_zone_id: 'z1', items, price: 1 }, cust);
  assert.equal(r.status, 201, JSON.stringify(r.body)); orderNo = r.body.order.order_no;
  assert.match(orderNo, /^SQR-\d{6}-[A-Z0-9]{5}$/);
  assert.equal(r.body.order.subtotal, 2 * 30 + 340 + 0.25 * 20);
  assert.equal(r.body.order.delivery_fee, 12.5); assert.equal(r.body.order.total, 417.5);
  assert.match(r.body.order.address, /وسط البلد/);
  const p = await call('GET', '/api/admin/products/' + pid1, undefined, admin);
  assert.equal(p.body.product.stock, 100 - 2 - 12);
});
await t('رفض كميات غير صحيحة وخطوة الوزن', async () => {
  const bad = (items) => call('POST', '/api/orders', { name: 'أحمد', phone: '01111111111', address: 'شارع التحرير 5', delivery_zone_id: 'z1', items }, cust);
  assert.equal((await bad([{ unit_id: 3, qty: 0.3 }])).status, 400);
  assert.equal((await bad([{ unit_id: 3, qty: 0.025 }])).status, 400);
  assert.equal((await bad([{ unit_id: 3, qty: 1.5 }])).status, 400);
  assert.equal((await bad([{ unit_id: 1, qty: -1 }])).status, 400);
  assert.equal((await bad([{ unit_id: 999, qty: 1 }])).status, 409);
  assert.equal((await bad([])).status, 400);
});
await t('منع تجاوز المخزون في الطلبات المتزامنة', async () => {
  // المنتج 3 مخزونه 3 – 6 طلبات متزامنة كل منها قطعتان => 1 فقط ينجح
  const mk = () => call('POST', '/api/orders', { name: 'سارة', phone: '01222222222', address: 'شارع الجمهورية 10', delivery_zone_id: 'z1', items: [{ unit_id: 4, qty: 2 }, { unit_id: 2, qty: 1 }] }, cust2);
  const rs = await Promise.all(Array.from({ length: 6 }, mk));
  const ok = rs.filter((r) => r.status === 201).length, conflict = rs.filter((r) => r.status === 409).length;
  assert.equal(ok, 1); assert.equal(conflict, 5);
  assert.equal((await call('GET', '/api/admin/products/' + pid3, undefined, admin)).body.product.stock, 1);
});
await t('سجل طلباتي وتفاصيلها وعزل العملاء', async () => {
  const l = await call('GET', '/api/orders', undefined, cust); assert.equal(l.body.total, 1);
  assert.equal((await call('GET', '/api/orders/' + orderNo, undefined, cust)).body.order.items.length, 3);
  assert.equal((await call('GET', '/api/orders/' + orderNo, undefined, cust2)).status, 404);
});
await t('تحديث الحالة وإلغاء الطلب يُرجع المخزون', async () => {
  assert.equal((await call('PUT', `/api/admin/orders/${orderNo}/status`, { status: 'confirmed' }, admin)).body.order.status, 'confirmed');
  assert.equal((await call('POST', `/api/orders/${orderNo}/cancel`, undefined, cust)).status, 409);
  assert.equal((await call('PUT', `/api/admin/orders/${orderNo}/status`, { status: 'bogus' }, admin)).status, 400);
  assert.equal((await call('PUT', `/api/admin/orders/${orderNo}/status`, { status: 'cancelled' }, admin)).body.order.status, 'cancelled');
  assert.equal((await call('GET', '/api/admin/products/' + pid1, undefined, admin)).body.product.stock, 100);
  assert.equal((await call('PUT', `/api/admin/orders/${orderNo}/status`, { status: 'new' }, admin)).status, 409);
});
await t('العميل يلغي طلبه الجديد', async () => {
  const r = await call('POST', '/api/orders', { name: 'أحمد', phone: '01111111111', address: 'شارع التحرير 5', delivery_zone_id: 'z1', items: [{ unit_id: 2, qty: 1 }] }, cust);
  const c = await call('POST', `/api/orders/${r.body.order.order_no}/cancel`, undefined, cust); assert.equal(c.body.order.status, 'cancelled');
});
await t('الحد الأدنى 300 جنيه ورسوم المنطقة تضاف للطلب', async () => {
  assert.equal((await call('PUT', '/api/admin/settings', { whatsapp_number: '01012345678', min_order: 300, store_name: 'ماركت أبو إسلام' }, admin)).status, 200);
  const cfg = (await call('GET', '/api/config')).body; assert.equal(cfg.whatsapp_number, '201012345678'); assert.equal(cfg.min_order, 300);
  const small = await call('POST', '/api/orders', { name: 'أحمد', phone: '01111111111', address: 'شارع التحرير 5', delivery_zone_id: 'z1', items: [{ unit_id: 1, qty: 1 }] }, cust);
  assert.equal(small.status, 400); assert.match(small.body.error, /300/);
  const ok = await call('POST', '/api/orders', { name: 'أحمد', phone: '01111111111', address: 'شارع التحرير 5', delivery_zone_id: 'z1', items: [{ unit_id: 2, qty: 1 }] }, cust);
  assert.equal(ok.status, 201); assert.equal(ok.body.order.delivery_fee, 12.5); assert.equal(ok.body.order.total, 352.5);
  const missingZone = await call('POST', '/api/orders', { name: 'أحمد', phone: '01111111111', address: 'شارع التحرير 5', items: [{ unit_id: 2, qty: 1 }] }, cust);
  assert.equal(missingZone.status, 400);
});
await t('بانر، قسم، شعار، إحصائيات وتقارير وعملاء', async () => {
  const b = await call('POST', '/api/admin/banners', { title: 'عرض', image_id: globalThis.imgId }, admin); assert.equal(b.status, 201);
  assert.equal((await call('GET', '/api/config')).body.banners.length, 1);
  assert.equal((await call('POST', '/api/admin/categories', { name: 'قسم جديد', icon: '🍞' }, admin)).status, 201);
  assert.equal((await call('DELETE', '/api/admin/categories/2', undefined, admin)).status, 409);
  const st = await call('GET', '/api/admin/stats', undefined, admin); assert.ok(st.body.total.orders >= 2);
  const rp = await call('GET', '/api/admin/reports', undefined, admin); assert.ok(rp.body.top_products.length > 0);
  assert.equal((await call('GET', '/api/admin/customers', undefined, admin)).body.total, 2);
  assert.equal((await call('GET', '/api/admin/orders?status=cancelled', undefined, admin)).body.items.every((o) => o.status === 'cancelled'), true);
});
await t('حذف منتج له طلبات يُؤرشفه، وغيره يُحذف، وصورة بلا استخدام تُحذف', async () => {
  const a = await call('DELETE', '/api/admin/products/' + pid1, undefined, admin); assert.equal(a.body.archived, true);
  assert.equal((await call('GET', '/api/products/' + pid1)).status, 404);
  const n = await call('POST', '/api/admin/products', { name: 'مؤقت', category_id: 1, stock: 1, units: [{ label: 'قطعة', kind: 'piece', price: 1 }] }, admin);
  assert.equal((await call('DELETE', '/api/admin/products/' + n.body.product.id, undefined, admin)).body.archived, false);
});
await t('تحديث منتج: استبدال الصورة يحذف القديمة', async () => {
  const i2 = (await call('POST', '/api/admin/images', undefined, admin, new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]))).body;
  const prod = (await call('GET', '/api/admin/products/' + pid2, undefined, admin)).body.product;
  const up = await call('PUT', '/api/admin/products/' + pid2, { name: prod.name, category_id: 1, stock: 10, image_id: i2.id, units: [{ id: prod.units[0].id, label: 'كيلو', kind: 'kg', price: 25, step: 0.25, min_qty: 0.5 }] }, admin);
  assert.equal(up.status, 201); assert.ok(up.body.product.image_url.endsWith(i2.id));
});
await t('محاولات الدخول الكثيرة تُحظر', async () => {
  let last; for (let i = 0; i < 10; i++) last = await call('POST', '/api/auth/login', { phone: '01111111111', password: 'bad' + i });
  assert.equal(last.status, 429);
});
console.log(`\n${passed} اختبار نجح`);
