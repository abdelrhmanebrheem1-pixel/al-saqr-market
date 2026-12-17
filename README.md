# ماركت الصقر – AL SAQR MARKET

مشروع تطبيق Android (Kotlin + Jetpack Compose) مع Backend على Cloudflare Workers + D1 ولوحة إدارة عربية RTL.

## هيكل المشروع
- `android/`: مشروع Android Studio كامل (وحدة التطبيق داخل `android/app`).
- `backend/`: Worker API وD1 migrations والاختبارات.
- `admin/`: لوحة الإدارة الثابتة التي يقدمها Worker.

## متطلبات البناء
- Android: JDK 17 وGradle 8.9 (يُدار عبر GitHub Actions).
- Backend: Node.js 22 أو أحدث وnpm.
- Cloudflare: حساب Cloudflare وD1 database وWorkers API token للنشر.

## اختبار Backend محلياً
```bash
cd backend
npm install
npm test
```
الاختبارات تستخدم SQLite محلياً لمحاكاة واجهة D1؛ لا تثبت نشر Cloudflare أو سلوكه الإنتاجي.

## إعداد Cloudflare
قاعدة D1 باسم `al-saqr-market-db` تم إنشاؤها وربطها بالفعل في `backend/wrangler.toml`:
`a26323c9-54ab-4dfb-990d-62cfe6358b9a`
**لا تنشئ قاعدة جديدة ولا تغيّر هذا المعرّف.** تم تجهيز جداول قاعدة البيانات والبيانات الأساسية، وتسجيل ملفّي الترحيل في جدول `d1_migrations`.

بعد تجهيز أسرار Cloudflare:
1. من مجلد `backend` نفّذ `npm install`.
2. أضف الأسرار: `npx wrangler secret put JWT_SECRET` و`npx wrangler secret put SETUP_KEY`.
3. راجع الترحيلات أولاً باستخدام `npx wrangler d1 migrations list al-saqr-market-db --remote`؛ يجب ألا يعرض ترحيلات معلّقة.
4. انشر الـ Worker باستخدام `npx wrangler deploy`.
5. افتح رابط Worker لإنشاء حساب المدير مرة واحدة باستخدام SETUP_KEY.

## بناء Android
افتح مجلد `android/` في Android Studio، أو شغّل:
```bash
cd android
gradle assembleDebug
```
في GitHub Actions شغّل workflow المسمى **Android Build**. أضف GitHub Actions secret باسم `API_BASE_URL` يحتوي رابط Worker بعد نشره. ينتج workflow ملف APK debug وAAB release غير موقّع.

لإنتاج AAB موقّع للنشر على Google Play، أضف أسرار التوقيع التالية: `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`، ثم أضف خطوة فك keystore وتوقيع release قبل الاعتماد على الملف للنشر.

## الصور
لا يستخدم المشروع R2. الصور تحفظ في D1 وفق التنفيذ الحالي؛ انتبه إلى حدود حجم D1 والطلبات قبل استخدام صور كثيرة أو كبيرة. يمكن لاحقاً نقل الصور إلى Cloudflare Images عند إعداد الخدمة.

## الأمان
لا تضع كلمات مرور أو مفاتيح API داخل المستودع. عيّن `JWT_SECRET` و`SETUP_KEY` كـ Worker secrets. لا تعتبر الاختبارات المحلية بديلاً عن اختبار الإنتاج.
