# گزارش تست و بازبینی ESKIMI

## تست‌های خودکار GitHub Actions
- `node --check worker.js` — موفق.
- `node --test tests/smoke-test.mjs` — موفق؛ ۱۹ تست از ۱۹ تست، شامل Loader، نشست امضاشده مدیر، ضد XSS، کنترل API خصوصی، چرخش IP و Workflow همگام‌سازی.
- بررسی URLهای Worker — موفق؛ آدرس‌های مخزن قدیمی در مسیرهای داده‌ای باقی نمانده‌اند و مسیر دانلود به `worker.js` اشاره می‌کند.
- اجرای موفق CI روی آخرین نسخهٔ شاخه: [51375758350](https://github.com/Salehhfhc/eskimi-panel/actions/runs/51375758350).

## اصلاح امنیتی
- رمز ثابت `ESKIMI` حذف شده است.
- Loader به Secret محیطی `LOADER_PASSWORD` نیاز دارد (حداقل ۱۶ کاراکتر).
- تعریف و تغییر رمز مدیر پنل اکنون حداقل ۱۲ کاراکتر می‌خواهد؛ رمزهای موجود فقط هنگام تغییر رمز باید ارتقا یابند.
- توکن Cloudflare ذخیره‌شده در D1 با AES-256-GCM و IV تصادفی رمز می‌شود؛ توکن plaintext قدیمی هنگام اولین خواندن به‌صورت خودکار رمز و از D1 حذف می‌شود. کلید مستقل `CF_TOKEN_ENCRYPTION_KEY` حداقل ۳۲ کاراکتر است و در نبود آن از `LOADER_PASSWORD` استفاده می‌شود.
- نبود Secret معتبر باعث بسته‌شدن مسیرهای محافظت‌شده با HTTP 503 می‌شود.
- نشست Loader و نشست ورود مدیر پنل با HMAC-SHA256، nonce تصادفی و انقضای ۳۰روزه امضا می‌شوند؛ کوکی دستکاری‌شده یا منقضی رد می‌شود. تغییر رمز، نشست‌های قبلی را بی‌اعتبار می‌کند و پس از انتشار این اصلاح، ورود مجدد لازم است.
- هنگام redeploy، Bindingهای D1 و Durable Object، تنظیمات Worker، placement، compatibility flags، assetها و Secretهای شناخته‌شدهٔ `LOADER_PASSWORD`، `CF_TOKEN_ENCRYPTION_KEY` و `PROXY_SECRET` حفظ می‌شوند. اگر خواندن تنظیمات قبلی ناموفق باشد، به‌روزرسانی fail-closed متوقف می‌شود تا تنظیمات از بین نروند.
- پیش از استفاده در Cloudflare، Secret را با `npx wrangler secret put LOADER_PASSWORD` تعریف کنید.

## مواردی که فقط در محیط Cloudflare قابل تأییدند
- اجرای واقعی با D1 و Schema عملیاتی.
- Durable Objects، WebSocketPair و Cloudflare Sockets.
- مسیرهای کامل پنل/API/پروکسی و ارتباط با کلاینت‌ها.
- تأیید عدم بروز 1101 در محیط واقعی.

## نتیجه
آخرین CI با موفقیت کامل شده است: [۲۰ تست از ۲۰ تست](https://github.com/Salehhfhc/eskimi-panel/actions/runs/51376312708), Syntax، اعتبارسنجی ساختار واقعی دارایی‌های مخزن قدیمی، محاسبه و تأیید SHA-256، بررسی SRI و هش شش وابستگی CDN، `git diff --check` و کنترل URLها همگی موفق‌اند. این نتیجه صحت Syntax، تست‌های دود و کنترل URLها را تأیید می‌کند، اما جایگزین تست انتها‌به‌انتها Cloudflare با Bindingهای واقعی نیست.


## اصلاح امنیت نشست‌ها و XSS
- توکن‌های ثابت Loader و هش خام رمز مدیر پنل جایگزین نشست‌های HMAC-SHA256 با nonce تصادفی و زمان انقضای قابل‌اعتبارسنجی شدند.
- آزمون‌ها اعتبار امضا، رمز اشتباه، دستکاری کوکی، انقضای نشست، بی‌اعتباری نشست‌های قدیمی و حداقل طول رمز مدیر را بررسی می‌کنند.
- تست رندر HTML، escape شدن نام کاربر و داده‌های خارجی را در sinkهای حساس بررسی می‌کند.
- تست رمزنگاری، دستکاری ciphertext، مهاجرت توکن plaintext و پایداری کلید مستقل در برابر چرخش رمز Loader را بررسی می‌کند.

## اصلاح چرخش IP
- مقدار `rotate_time` اکنون در مسیر انتخاب IP اعمال می‌شود.
- برای هر نام کاربری و هر بازه زمانی، انتخاب IP قطعی و پایدار است؛ انتخاب بین IPv4/IPv6/دامنه در حالت mixed به‌صورت متوازن انجام می‌شود.
- مقدار بازه برحسب دقیقه و در محدوده ۱ تا ۴۳۲۰۰ دقیقه محدود می‌شود.
- تست جدید پایداری خروجی، یکتایی و توازن خانواده‌های IP را بررسی می‌کند.


## همگام‌سازی داده‌ها
- `vip-list` در منبع فعلی یک فایل JSON بدون پسوند است؛ Workflow آن را به‌عنوان فایل همگام می‌کند و پوشه‌های `proxy` و `proxy_vip` را جداگانه کپی می‌کند.
- Workflow خالی‌بودن فایل‌های ضروری و پوشه‌های داده را کنترل می‌کند.
- CI منبع قدیمی را clone و اسکریپت اعتبارسنجی دارایی‌ها را اجرا می‌کند؛ ۳۷ ورودی `vip-list` و فایل‌های متناظر `proxy_vip` و پوشه‌های `proxy`/`proxy_vip` بررسی می‌شوند.
- Tailwind 3.4.17 با hash ثابت در `assets/vendor/tailwindcss-3.4.17.min.js` vendoring شده و مجوز MIT آن ثبت شده است. Workflow مستقل دانلود، hash و commit آن را کنترل می‌کند.
- `vip-list` به‌عنوان فایل JSON همگام می‌شود، نه پوشه؛ این تفاوت ساختاری با نسخهٔ ZEUS جداگانه بررسی شده است.

## چک‌لیست انتشار
- فایل `CLOUDFLARE_DEPLOYMENT_FA.md` به‌عنوان راهنمای دقیق Bindingها، Secretها، ترتیب انتشار و آزمون‌های پس از استقرار اضافه شد.


## وابستگی‌ها و مجوزها
- گزارش `DEPENDENCIES_AND_LICENSES_FA.md` نسخه و مجوز کتابخانه‌های CDN و وضعیت مجوز ProxyAtlas را ثبت می‌کند.
- مخزن ProxyAtlas در زمان بررسی مجوز اعلام‌شده نداشت؛ داده‌های آن در مخزن ESKIMI کپی نمی‌شوند و بازنشرشان بدون مجوز توصیه نمی‌شود.
- هر شش وابستگی JS/CSS نسخهٔ ثابت و SRI دارند؛ Tailwind از فایل vendored پروژه سرو می‌شود. فونت‌ها و SVGهای بارگیری‌شده از CSS هنوز خارجی‌اند و تست مرورگر واقعی انجام نشده است.


## دارایی‌های vendored
- `assets/vendor/tailwindcss-3.4.17.min.js` با SHA-384 تطبیق داده شد و `third_party/licenses/tailwindcss-MIT.txt` همراه آن ثبت شد.


## Tailwind و SRI
- [CI Worker validation](https://github.com/Salehhfhc/eskimi-panel/actions/runs/51376312708) موفق شد: ۲۰ تست، ساختار upstream، SRI، checksum و URLها.
- [Workflow vendoring Tailwind](https://github.com/Salehhfhc/eskimi-panel/actions/runs/51375029585) فایل 3.4.17 را با hash ثبت‌شده دریافت، تأیید و در شاخه commit کرد.


## آزمون محیط واقعی
- Workflow دستی `Cloudflare live smoke test` اضافه شد؛ با URL Worker، `/_eskimi/health` و قفل Loader را در محیط واقعی بررسی می‌کند. تا زمان فراهم‌شدن URL استقرار، این تست اجرا نشده است.


## Smoke test واقعی Cloudflare
- Workflow دستی `Cloudflare live smoke test` فقط GET انجام می‌دهد و ``/_eskimi/health`` را با `SELECT 1` روی D1 واقعی و صفحهٔ Loader را بررسی می‌کند؛ هیچ تنظیم یا داده‌ای را تغییر نمی‌دهد.
- تست واحد برای پاسخ موفق، خطای D1، نبود Binding و روش HTTP نامعتبر اضافه شده است.
- این Workflow هنوز روی Worker واقعی اجرا نشده، چون محیط Cloudflare متصل نیست.
