# وابستگی‌ها، مجوزها و ریسک زنجیرهٔ تأمین

این گزارش بر اساس URLهای موجود در `worker.js` و فرادادهٔ مخازن عمومی بررسی‌شده تهیه شده است. نسخه‌های CDN فعلی در کد پین شده‌اند؛ با این حال بارگیری آن‌ها همچنان به سرویس‌های بیرونی وابسته است.

## وابستگی‌های رابط کاربری

| وابستگی | نسخهٔ استفاده‌شده | مجوز اعلام‌شده | منبع |
|---|---:|---|---|
| Tailwind CSS Play CDN | 3.4.17 | MIT | https://github.com/tailwindlabs/tailwindcss |
| SortableJS | 1.15.2 | MIT | https://github.com/SortableJS/Sortable |
| QR Code Styling | 1.5.0 | MIT | https://github.com/kozakdenys/qr-code-styling |
| Vazirmatn | v33.003 | OFL-1.1 | https://github.com/rastikerdar/vazirmatn |
| flag-icons | 7.3.2 | MIT | https://github.com/lipis/flag-icons |
| Three.js | r128 | MIT | https://github.com/mrdoob/three.js |

نسخه‌ها در URLهای CDN مشخص‌اند. Tailwind Play CDN با نسخهٔ `3.4.17` در `assets/vendor/tailwindcss-3.4.17.min.js` ذخیره و از CDN مخزن خود پروژه بارگیری می‌شود؛ مجوز MIT آن در `third_party/licenses/tailwindcss-MIT.txt` ثبت شده است. برای Tailwind و پنج وابستگی دیگر SRI و `crossorigin=anonymous` فعال است. `CDN_INTEGRITY.json` و `scripts/verify-cdn-integrity.mjs` هش SHA-384 منبع و فایل vendored را کنترل می‌کنند؛ Workflow مستقل نیز فایل را فقط پس از تطبیق hash به شاخه commit می‌کند. فونت‌ها و SVGهای بارشده از داخل CSS همچنان وابستگی خارجی‌اند و SRI مستقیم جداگانه ندارند.

## منبع دادهٔ پروکسی عمومی

- منبع: https://github.com/aradava/proxy-atlas
- مخزن در زمان بررسی، مجوز SPDX و فایل `LICENSE` اعلام‌شده نداشت.
- README منبع می‌گوید فهرست‌ها دوره‌ای گردآوری می‌شوند و اتصال پروکسی‌ها پیش از انتشار آزمایش نمی‌شود.
- Worker این داده‌ها را از URLهای عمومی منبع می‌خواند؛ این منبع در Workflow همگام‌سازی فایل‌های ESKIMI کپی نمی‌شود.

**نتیجهٔ حقوقی و امنیتی:** تا زمان دریافت مجوز روشن، داده‌های ProxyAtlas را داخل مخزن ESKIMI کپی یا بازنشر نکنید. پروکسی عمومی را قابل‌اعتماد فرض نکنید؛ اپراتور پروکسی می‌تواند فرادادهٔ اتصال را ببیند و ممکن است ترافیک را دست‌کاری کند. برای حساب‌ها و داده‌های حساس از پروکسی عمومی ناشناس استفاده نکنید.

## کد مرجع ZEUS

مخزن دوست شما دارای مجوز اختصاصی All Rights Reserved و محدودیت صریح استفادهٔ مجدد، تغییر و انتشار است. کد ZEUS در ESKIMI کپی نشده است؛ فقط رفتارها و قابلیت‌ها به‌صورت مستقل بررسی و تست شده‌اند.

## یکپارچگی CDN
- هش‌های SHA-384 در `CDN_INTEGRITY.json` ثبت شده‌اند.
- `scripts/verify-cdn-integrity.mjs` در CI محتوای upstream را دانلود و با manifest تطبیق می‌دهد.
- هر شش فایل JS/CSS با SRI محافظت می‌شوند؛ Tailwind ابتدا در مخزن vendoring می‌شود تا محدودیت CORS منبع اصلی دور زده شود.
- `scripts/vendor-tailwind.mjs` فایل Tailwind را از CDN می‌گیرد و فقط در صورت تطبیق SHA-384 ثبت‌شده آن را ذخیره می‌کند؛ `scripts/verify-cdn-integrity.mjs` فایل محلی، منبع upstream و SRI tag را دوباره بررسی می‌کند.

## GitHub Actions

- `actions/checkout` و `actions/setup-node` در Workflow اعتبارسنجی با commit SHA ثابت شده‌اند، نه tag متغیر.
- Workflow همگام‌سازی فقط فایل‌ها و پوشه‌های فهرست‌شده را از مخزن ESKIMI قدیمی می‌گیرد و ساختار `vip-list` را به‌عنوان فایل نگه می‌دارد.
- قبل از انتشار، تغییرات منبع و فایل‌های داده را در Pull Request بازبینی کنید؛ دادهٔ عمومی پروکسی از نظر صحت و امنیت تضمین‌شده نیست.

## موارد باقی‌مانده برای انتشار کامل

1. میزبانی داخلی CSS فونت‌ها و SVGهای بارگیری‌شده از داخل stylesheetها، در صورت نیاز به کاهش وابستگی CDN.
2. تعیین سیاست مجوز روشن برای منبع دادهٔ پروکسی یا جایگزینی آن با منبع دارای مجوز مشخص.
3. آزمون مرورگر واقعی برای ورود، جدول کاربران، QR، نمودارها، حالت موبایل و رفتار CDN.
4. بررسی نهایی مجوزها و فایل‌های attribution در نسخهٔ Production.
