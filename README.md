# ماركت الصقر – AL SAQR MARKET

تطبيق تسوق أندرويد (Kotlin + Jetpack Compose) + Backend على Cloudflare Workers + D1 + لوحة إدارة عربية RTL.
الهوية: كحلي + ذهبي + أوف وايت. الصور تُخزَّن داخل D1 (بدون R2).

## الهيكل
- `backend/` الـ API (Worker) + `migrations/` + اختبارات `test/`
- `admin/` لوحة الإدارة (تُخدم من نفس الـ Worker على `/`)
- `android/` مشروع أندرويد
- `.github/workflows/` بناء APK/AAB ونشر الـ Backend

## 1) نشر الـ Backend
```bash
cd backend && npm install
npx wrangler login
npx wrangler d1 create al-saqr-market-db      # انسخ database_id داخل wrangler.toml
npx wrangler d1 migrations apply al-saqr-market-db --remote
npx wrangler secret put JWT_SECRET            # سلسلة عشوائية طويلة
npx wrangler secret put SETUP_KEY             # مفتاح لمرة واحدة لإنشاء المدير
npx wrangler deploy
```
افتح رابط الـ Worker ← تظهر شاشة «إنشاء حساب المدير» (تطلب SETUP_KEY). بعدها: أضف المنتجات، ارفع الشعار وصورة الصفحة الرئيسية، واضبط رقم واتساب ورسوم التوصيل من «إعدادات المتجر».

تشغيل محلي: انسخ `.dev.vars.example` إلى `.dev.vars` ثم `npm run migrate:local && npm run dev`.
اختبار: `npm test` (19 اختباراً للـ API).

## 2) بناء التطبيق
اضبط رابط الـ Worker في `android/gradle.properties` (`API_BASE_URL`) أو كسر GitHub `API_BASE_URL`.
- محلياً: افتح `android/` في Android Studio، أو `gradle assembleDebug` (Gradle 8.9 + JDK 17).
- GitHub Actions: شغّل workflow «Build Android» وحمّل APK/AAB من Artifacts.
- للتوقيع: أضف أسرار `KEYSTORE_BASE64, KEYSTORE_PASSWORD, KEY_ALIAS, KEY_PASSWORD`.
> لم يُرفق `gradle-wrapper.jar` (لا يمكن توليده بدون إنترنت). نفّذ `gradle wrapper` مرة واحدة إن أردت `./gradlew`.

## الأمان
الأسعار والمجاميع والخصومات تُحسب في السيرفر فقط. المخزون يُخصم داخل transaction مع `CHECK(stock>=0)` فيفشل أي طلب يتجاوزه. كلمات المرور PBKDF2، الجلسات JWT، حدّ محاولات الدخول، ولا أسرار في الكود.

## ما لم يُختبر (صراحةً)
راجع تقرير التسليم: لم يُبنَ تطبيق الأندرويد ولم يُشغَّل على جهاز، ولم تُجرَّب لوحة الإدارة في متصفح، ولم يُنشر شيء على Cloudflare.
