# نظام إدارة التوصيل (Delivery Fleet Manager) - المرحلة الأولى

واجهة عربية RTL، Node.js + SQLite، لوحة تحكم بالرسوم البيانية.

## التشغيل
    npm install
    ADMIN_PASSWORD=كلمة_سر_قوية node server.js     # المنفذ 3000، قاعدة البيانات data.db
أول تشغيل ينشئ المستخدم admin (إن لم تحدد ADMIN_PASSWORD تظهر كلمة سر عشوائية في السجل).
بيانات تجريبية: `SEED_DEMO=1` (admin/admin123، acc/acc123، viewer/view123) - للتجربة فقط.

## Docker
    docker build -t delivery . && docker run -d -p 80:3000 -v delivery-data:/data -e ADMIN_PASSWORD=... delivery

## الوحدات
السائقون، السيارات، طلبات المنصات (طلبات/كيتا/ديليفرو)، التوصيل المباشر، العملاء، التحصيلات، المخالفات، السلف، المصروفات والإيرادات، المستخدمون وصلاحيات (admin/accountant/viewer)، سجل العمليات، تصدير CSV، تنبيهات انتهاء الوثائق.
التعريفات في schema.js (إضافة حقل/وحدة = سطر واحد).

## ملاحظات
- للإنتاج ضع التطبيق خلف HTTPS (nginx/Caddy). الجلسات في الذاكرة.
- خط Cairo يُحمّل من Google Fonts (يعمل بدونه بخط Tahoma).
- لاحقاً: استيراد ملفات Excel، الرواتب، المحاسبة الكاملة، العقود، PostgreSQL.

## Railway
1. New Project > Deploy from GitHub repo (or upload) with these files.
2. Variables: ADMIN_PASSWORD=<strong password>, DB_FILE=/data/data.db (PORT is set by Railway).
3. Add a Volume mounted at /data (keeps the SQLite database across deploys).
4. Generate a public domain in Settings > Networking.
