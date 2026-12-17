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

## إعداد Cloudflare (بعد إنشاء قاعدة D1)
1. من مجلد `backend` أنشئ قاعدة: `npx wrangler d1 create al-saqr-market-db`.
2. انسخ `database_id` الناتج إلى `backend/wrangler.toml` بدلاً من `REPLACE_WITH_D1_DATABASE_ID`.
3. نفّذ `npx wrangler d1 migrations apply al-saqr-market-db --remote`.
4. أضف الأسرار: `npx wrangler secret put JWT_SECRET` و`npx wrangler secret put SETUP_KEY`.
5. انشر: `npx wrangler deploy`.
6. افتح رابط Worker لإنشاء حساب المدير باستخدام SETUP_KEY.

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
