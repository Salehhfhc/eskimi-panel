# گزارش تست و بازبینی ESKIMI

## نتیجهٔ آخرین اعتبارسنجی

آخرین اجرای کامل موفق:
- [Worker validation – run 51376142781](https://github.com/Salehhfhc/eskimi-panel/actions/runs/51376142781)
- [Vendor pinned Tailwind runtime – run 51376126783](https://github.com/Salehhfhc/eskimi-panel/actions/runs/51376126783)

موارد موفق در Worker CI:
- `node --check worker.js` — Syntax معتبر.
- `node --test tests/smoke-test.mjs` — **۲۰ تست از ۲۰ تست موفق**.
- Clone مخزن قدیمی و اعتبارسنجی ساختار واقعی داده‌ها.
- بررسی ۳۷ ورودی JSON در `vip-list` و وجود فایل‌های متناظر در `proxy_vip/`.
- بررسی پوشه‌های `proxy/` و `proxy_vip/` و فایل‌های ضروری.
- دریافت و بررسی hash شش وابستگی CDN و تطبیق SRI tagها.
- اعتبارسنجی فایل vendored مربوط به Tailwind 3.4.17.
- بررسی SHA-256 فایل Worker با `SHA256SUMS.txt`.
- `git diff --check` و کنترل URLهای داده‌ای مخزن.

Workflow مستقل Tailwind نیز فایل نسخهٔ 3.4.17 را از منبع ثابت دریافت، SHA-384 آن را تأیید و در شاخه ثبت کرده است.

## امنیت و احراز هویت

- رمز ثابت Loader حذف شده است؛ Secret محیطی `LOADER_PASSWORD` با حداقل ۱۶ کاراکتر لازم است.
- مسیرهای محافظت‌شده در نبود Secret معتبر با خطای بسته پاسخ می‌دهند.
- تنظیم و تغییر رمز مدیر پنل حداقل ۱۲ کاراکتر می‌خواهد.
- نشست Loader و نشست مدیر با HMAC-SHA256، nonce تصادفی و انقضای قابل‌اعتبارسنجی ۳۰روزه امضا می‌شوند؛ کوکی دستکاری‌شده یا منقضی رد می‌شود.
- تغییر رمز، نشست‌های قبلی را بی‌اعتبار می‌کند؛ پس از انتشار این اصلاح ورود مجدد لازم است.
- توکن Cloudflare در صورت ذخیره در D1 با AES-GCM و IV تصادفی رمز می‌شود. توکن plaintext قدیمی `cf_token` هنگام اولین خواندن به‌صورت خودکار رمز و حذف می‌شود.
- کلید مستقل `CF_TOKEN_ENCRYPTION_KEY` با حداقل ۳۲ کاراکتر پشتیبانی می‌شود؛ در نبود آن از `LOADER_PASSWORD` استفاده می‌شود. کلید مستقل و پایدار توصیه می‌شود تا چرخش رمز Loader دادهٔ رمز‌شده را غیرقابل‌خواندن نکند.
- مسیر تنظیمات گروهی اجازهٔ خواندن یا بازنویسی `cf_token`، `cf_token_enc` و `panel_password` را نمی‌دهد.
- ورودی‌های نامطمئن مانند نام کاربر، نام پروکسی، دادهٔ Placement، نسخهٔ upstream و پیام خطا پیش از درج در HTML escape می‌شوند.
- به‌روزرسانی خودکار Worker، Bindingهای D1 و Durable Object، تنظیمات runtime، placement، compatibility flags، assets و Secretهای شناخته‌شدهٔ `LOADER_PASSWORD`، `CF_TOKEN_ENCRYPTION_KEY` و `PROXY_SECRET` را حفظ می‌کند. اگر خواندن تنظیمات قبلی ناموفق باشد، redeploy متوقف می‌شود تا پیکربندی ناخواسته حذف نشود.

## چرخش IP و سازگاری قابلیت‌ها

- `rotate_time` اکنون در مسیر انتخاب IP اعمال می‌شود.
- انتخاب برای هر نام کاربری در بازهٔ زمانی ثابت می‌ماند و در بازهٔ بعدی تغییر می‌کند.
- در حالت mixed، انتخاب IPv4، IPv6 و domain متوازن است.
- مقدار صفر رفتار انتخاب قبلی را حفظ می‌کند.
- تست‌ها مرز بازه، پایداری، تغییر انتخاب، حفظ endpoint فعلی و حالت legacy را بررسی می‌کنند.
- تست‌های محافظ قابلیت‌ها و ترتیب احراز هویت APIهای خصوصی نیز فعال‌اند.

## همگام‌سازی داده‌ها

- آدرس‌های runtime از مخزن قدیمی به `Salehhfhc/eskimi-panel` منتقل شده‌اند.
- دانلود سورس Worker از `worker.js` انجام می‌شود؛ نام `_worker.js` فقط برای نام فایل در مسیر Pages نگه داشته شده است.
- Workflow همگام‌سازی پس از تغییر `worker.js` در `main`، روزانه و با اجرای دستی اجرا می‌شود.
- `vip-list` به‌عنوان فایل JSON و پوشه‌های `proxy/` و `proxy_vip/` جداگانه همگام می‌شوند.
- پیش از commit، فایل‌ها و پوشه‌های ضروری و تطبیق ۳۷ ورودی VIP بررسی می‌شوند.

## وابستگی‌ها و مجوزها

- نسخه‌های وابستگی‌های رابط کاربری ثابت شده‌اند و هر شش فایل JS/CSS دارای SHA-384 SRI هستند.
- Tailwind 3.4.17 در `assets/vendor/tailwindcss-3.4.17.min.js` نگهداری می‌شود؛ مجوز MIT آن در `third_party/licenses/tailwindcss-MIT.txt` آمده است.
- `CDN_INTEGRITY.json` و `scripts/verify-cdn-integrity.mjs` هش upstream، فایل vendored و SRI tagها را بررسی می‌کنند.
- گزارش `DEPENDENCIES_AND_LICENSES_FA.md` نسخه‌ها و مجوزها را مستند می‌کند.
- ProxyAtlas در زمان بررسی مجوز اعلام‌شده نداشت؛ داده‌های آن در مخزن ESKIMI کپی نمی‌شوند و بازنشرشان بدون مجوز توصیه نمی‌شود.
- فونت‌ها و SVGهایی که stylesheetها بارگیری می‌کنند هنوز وابستگی خارجی‌اند.

## آزمون محیط واقعی Cloudflare

- مسیر عمومی `/_eskimi/health` یک `SELECT 1` روی D1 اجرا می‌کند و فقط وضعیت عمومی `ok/d1` را برمی‌گرداند؛ جزئیات خطا افشا نمی‌شود. مسیر `/healthz` برای Telegram WebProxy محفوظ مانده است.
- Workflow دستی `Cloudflare live smoke test` وضعیت D1 و قفل Loader را بررسی می‌کند. در صورت تنظیم Secret اختیاری `CLOUDFLARE_LOADER_PASSWORD`، Playwright ورود Loader و بارگذاری منابع JS/CSS با SRI را نیز بررسی می‌کند؛ هیچ تنظیم یا داده‌ای را تغییر نمی‌دهد.
- این Workflow هنوز روی Worker واقعی اجرا نشده است؛ URL Worker و در صورت نیاز Secret اختیاری GitHub Actions باید در محیط انتشار تنظیم شوند.
- موارد زیر فقط در حساب واقعی Cloudflare قابل تأییدند:
  - Binding و Schema واقعی D1.
  - Durable Objects و migrationهای XHTTP.
  - Cloudflare Sockets، WebSocketPair و مسیرهای packet-up/packet-down.
  - اتصال VLESS، Trojan و Shadowsocks روی WS/gRPC/XHTTP.
  - Telegram WebProxy و نشست‌های اختیاری `SESSIONS`.
  - ورود واقعی مرورگر، حالت موبایل و خطاهای CDN.

## وضعیت انتشار

تغییرات در Pull Request ثبت شده‌اند، اما Merge یا Production Deploy انجام نشده است. پیش از انتشار باید `LOADER_PASSWORD` و در صورت نیاز `CF_TOKEN_ENCRYPTION_KEY` در Cloudflare تنظیم شوند، Workflow همگام‌سازی داده‌ها پس از Merge موفق شود و تست دستی Cloudflare روی Worker آزمایشی بگذرد.
