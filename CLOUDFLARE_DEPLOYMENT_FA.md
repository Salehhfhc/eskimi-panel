# چک‌لیست آماده‌سازی Cloudflare برای ESKIMI

این سند از ارجاع‌های واقعی Worker استخراج شده است. مقدار هیچ Secret یا شناسهٔ محیطی نباید در GitHub یا چت ثبت شود.

## ۱) Bindingها و تنظیمات

| نام | نوع | وضعیت / کاربرد |
|---|---|---|
| `DB` | Cloudflare D1 database binding | الزامی؛ Worker در نبود آن با خطای 500 متوقف می‌شود. |
| `ZEUS_XHTTP_DO` | Durable Object namespace | برای مسیرهای XHTTP packet لازم است؛ در نبود آن همان مسیر با 503 پاسخ می‌دهد. |
| `SESSIONS` | Durable Object namespace | اختیاری؛ برای مدیریت نشست‌های Telegram WebProxy. کد مسیر جایگزین داخلی هم دارد. |
| `LOADER_PASSWORD` | Secret | الزامی برای بازکردن Loader؛ حداقل ۱۶ کاراکتر. |
| `HTTP_TRANSPORTS` | Variable | اختیاری؛ مقدار `false` یا `"false"` ترنسپورت‌های HTTP را غیرفعال می‌کند. |
| `PUBLIC_HOSTNAME` | Variable | اختیاری؛ نام میزبان عمومی را برای مسیر Telegram WebProxy override می‌کند. |
| `PROXY_SECRET` | Secret | اختیاری؛ در مسیر پروکسی Telegram به‌عنوان منبع Secret استفاده می‌شود، در صورت نبود مقدار از تنظیمات داخلی خوانده می‌شود. |
| `CF_API_TOKEN` | Secret | اختیاری؛ وضعیت وجود توکن Cloudflare در پنل نمایش داده می‌شود؛ در صورت نبود، کد مقدار ذخیره‌شده در تنظیمات D1 را بررسی می‌کند. |

**مهم:** این جدول جایگزین تطبیق Bindingهای موجود در داشبورد با نام دقیق Worker و محیط Production نیست. برای ساخت Durable Objectها، migration و نام کلاس‌ها باید تنظیمات فعلی Cloudflare پروژه بررسی شود؛ از روی نام Binding به‌تنهایی نباید Migration حدس زد.

## ۲) ترتیب انتشار امن

1. در محیط مقصد D1 database را به‌عنوان Binding با نام دقیق `DB` متصل کنید.
2. Durable Object namespace و migrationهای موجود پروژه را بررسی کنید؛ `ZEUS_XHTTP_DO` را فقط مطابق کلاس و migration واقعی Worker متصل کنید.
3. Secret با نام `LOADER_PASSWORD` و حداقل ۱۶ کاراکتر تصادفی تنظیم کنید. مقدار را در GitHub یا چت قرار ندهید.
5. در صورت استفاده از Telegram WebProxy، تنظیمات `SESSIONS` و `PROXY_SECRET` را با معماری موجود تطبیق دهید.
6. پس از Merge، Workflow همگام‌سازی داده‌ها را اجرا کنید و مطمئن شوید فایل‌ها و پوشه‌های داده در شاخهٔ `main` موجودند.
7. ابتدا روی Worker آزمایشی منتشر کنید؛ Production را تا عبور تست‌های زیر تغییر ندهید.

## ۳) آزمون‌های پس از انتشار

- بازشدن Loader، ورود با رمز جدید، ردشدن رمز اشتباه و حفظ نشست معتبر.
- ردشدن APIهای خصوصی بدون نشست معتبر.
- خواندن داده‌ها و فهرست‌های IP / IPv6 / domain از مخزن جدید.
- ایجاد و دریافت اشتراک برای پروتکل‌ها و ترنسپورت‌های فعال.
- اتصال واقعی VLESS / Trojan / Shadowsocks روی WS و gRPC.
- XHTTP با Durable Object: مسیر packet-up و packet-down.
- Telegram WebProxy با و بدون binding اختیاری `SESSIONS`.
- ایجاد/ویرایش کاربر، سهمیه، محدودیت IP/دستگاه و ریست خودکار.
- بررسی لاگ‌های Worker برای خطاهای 1101، D1، Durable Object و WebSocket.

## ۴) وضعیت فعلی

CI مخزن فقط Syntax، تست‌های Node.js، checksum و مسیرهای URL را بررسی می‌کند. این تست‌ها اثبات‌کنندهٔ عملکرد واقعی Cloudflare نیستند. تا وقتی Bindingها، Secret، همگام‌سازی داده‌ها و آزمون‌های انتهابه‌انتها تأیید نشده‌اند، انتشار Production ایمن تلقی نمی‌شود.
