# چک‌لیست آماده‌سازی Cloudflare برای ESKIMI

این سند از ارجاع‌های واقعی Worker استخراج شده است. مقدار هیچ Secret یا شناسهٔ محیطی نباید در GitHub یا چت ثبت شود.

## ۱) Bindingها و تنظیمات

| نام | نوع | وضعیت / کاربرد |
|---|---|---|
| `DB` | Cloudflare D1 database binding | الزامی؛ Worker در نبود آن با خطای 500 متوقف می‌شود. |
| `ZEUS_XHTTP_DO` | Durable Object namespace | برای مسیرهای XHTTP packet لازم است؛ در نبود آن همان مسیر با 503 پاسخ می‌دهد. مسیر `/api/xhttp-do/setup` می‌تواند Worker جداگانهٔ `zeus-xhttp-hub` با کلاس `ZeusXhttpHub` را بسازد و Binding را متصل کند. |
| `SESSIONS` | Durable Object namespace | اختیاری؛ برای مدیریت نشست‌های Telegram WebProxy. کد مسیر جایگزین داخلی هم دارد. |
| `LOADER_PASSWORD` | Secret | الزامی برای بازکردن Loader؛ حداقل ۱۶ کاراکتر. |
| `CF_TOKEN_ENCRYPTION_KEY` | Secret | برای رمزنگاری توکن Cloudflare ذخیره‌شده در D1؛ حداقل ۳۲ کاراکتر تصادفی و ثابت. آن را مستقل از رمز Loader نگه دارید. اگر تنظیم نشود، کد از `LOADER_PASSWORD` استفاده می‌کند و چرخاندن آن می‌تواند توکن ذخیره‌شده را غیرقابل‌خواندن کند. |
| `HTTP_TRANSPORTS` | Variable | اختیاری؛ مقدار `false` یا `"false"` ترنسپورت‌های HTTP را غیرفعال می‌کند. |
| `PUBLIC_HOSTNAME` | Variable | اختیاری؛ نام میزبان عمومی را برای مسیر Telegram WebProxy override می‌کند. |
| `PROXY_SECRET` | Secret | اختیاری؛ در مسیر پروکسی Telegram به‌عنوان منبع Secret استفاده می‌شود، در صورت نبود مقدار از تنظیمات داخلی خوانده می‌شود. |
| `CF_API_TOKEN` | Secret | اختیاری؛ برای به‌روزرسانی خودکار، Placement و راه‌اندازی خودکار XHTTP Hub. اگر به‌صورت Secret تنظیم شود اولویت دارد و در D1 ذخیره نمی‌شود. توکنی که از داخل پنل وارد شود با AES-GCM در D1 رمزنگاری می‌شود؛ دادهٔ قدیمی `cf_token` نیز هنگام اولین خواندن به‌صورت خودکار مهاجرت می‌کند. |

**مهم:** `CF_API_TOKEN` برای راه‌اندازی خودکار Hub باید مجوزهای لازم روی Workers Scripts و در حالت Pages مجوز ویرایش پروژهٔ Pages را داشته باشد. توکن را با کمترین سطح دسترسی بسازید و هرگز آن را در GitHub یا چت قرار ندهید. اگر از `CF_TOKEN_ENCRYPTION_KEY` استفاده می‌کنید، آن را ثابت و جدا از رمز Loader نگه دارید؛ تغییر کلید بدون رمزگذاری مجدد، توکن ذخیره‌شده را غیرقابل‌خواندن می‌کند.

به‌روزرسانی خودکار Worker، Bindingهای D1 و Durable Object و Secretهای شناخته‌شدهٔ `LOADER_PASSWORD`، `CF_TOKEN_ENCRYPTION_KEY` و `PROXY_SECRET` را حفظ می‌کند. اگر Secret جدیدی به کد اضافه شد، باید آن را نیز به فهرست حفظ Secretها در تابع نرمال‌سازی Bindingها اضافه و تست کنید.

Workflowهای همگام‌سازی داده‌ها و vendoring برای commit خودکار به مجوز `contents: write` نیاز دارند. اگر Branch protection شاخهٔ `main` جلوی push ربات GitHub Actions را بگیرد، Workflow مربوط باید به ساخت Pull Request تغییر کند؛ تا آن زمان seed خودکار داده‌ها کامل نمی‌شود.

## ۲) ترتیب انتشار امن

1. در محیط مقصد D1 database را به‌عنوان Binding با نام دقیق `DB` متصل کنید.
2. برای XHTTP، پس از تنظیم توکن Cloudflare، مسیر راه‌اندازی داخل پنل (`/api/xhttp-do/setup`) را اجرا کنید تا Hub و Binding ساخته شوند؛ اگر Namespace از قبل متصل است، وضعیت آن را در داشبورد تطبیق دهید.
3. Secret با نام `LOADER_PASSWORD` و حداقل ۱۶ کاراکتر تصادفی تنظیم کنید. مقدار را در GitHub یا چت قرار ندهید. مسیر `/loader-unlock` در خود Worker حداکثر ۱۰ تلاش ناموفق در ۱۵ دقیقه را به‌صورت best-effort در حافظهٔ هر isolate محدود می‌کند؛ برای محدودیت سراسری و مقاوم در Production، یک Cloudflare Rate Limiting/WAF rule روی همین مسیر نیز فعال کنید.
4. Secret مستقل `CF_TOKEN_ENCRYPTION_KEY` را با حداقل ۳۲ کاراکتر تصادفی تنظیم و ثابت نگه دارید. اگر تنظیم نشود، رمز `LOADER_PASSWORD` کلید رمزنگاری می‌شود؛ در این حالت تغییر رمز Loader بدون ذخیرهٔ مجدد توکن، دسترسی به توکن رمز‌شده را از بین می‌برد.
5. پس از ورود به پنل، رمز مدیر را به یک عبارت قوی حداقل ۱۲ کاراکتری تغییر دهید؛ تغییر رمز نشست‌های قبلی مدیر را باطل می‌کند.
6. در صورت استفاده از Telegram WebProxy، تنظیمات `SESSIONS` و `PROXY_SECRET` را با معماری موجود تطبیق دهید.
7. پس از Merge، به‌روزرسانی `worker.js` در `main` گردش‌کار همگام‌سازی داده‌ها را خودکار اجرا می‌کند؛ پس از موفقیت Workflow، وجود فایل‌ها و پوشه‌های داده را بررسی کنید.
8. ابتدا روی Worker آزمایشی منتشر کنید؛ Production را تا عبور تست‌های زیر تغییر ندهید.

## ۳) آزمون‌های پس از انتشار

- از GitHub Actions، Workflow با نام `Cloudflare live smoke test` را اجرا و URL Worker را وارد کنید؛ این تست مسیر `/_eskimi/health` را با اجرای `SELECT 1` روی D1 واقعی بررسی می‌کند و سپس با Playwright صفحهٔ Loader را باز کرده، با Secret `CLOUDFLARE_LOADER_PASSWORD` وارد پنل می‌شود و بارگذاری شش وابستگی، SRI/CORS و خطاهای JavaScript را بررسی می‌کند. مسیر `/healthz` برای Telegram WebProxy نگه داشته شده است. این آزمون تنظیمات یا داده‌های D1 را تغییر نمی‌دهد و فقط یک نشست ورود ایجاد می‌کند. پیش از اجرا، متغیر مخزن GitHub با نام `CLOUDFLARE_ALLOWED_HOST` را روی hostname دقیق Worker تنظیم کنید؛ اسکریپت فقط همان hostname را می‌پذیرد تا Secret ورود به مقصد دیگری ارسال نشود. رمز Loader را در این Secret GitHub Actions قرار دهید و هرگز آن را در ورودی Workflow یا URL ننویسید.
- بازشدن Loader، ورود با رمز جدید، ردشدن رمز اشتباه و حفظ نشست معتبر.
- ردشدن APIهای خصوصی بدون نشست معتبر.
- خواندن داده‌ها و فهرست‌های IP / IPv6 / domain از مخزن جدید.
- ایجاد و دریافت اشتراک برای پروتکل‌ها و ترنسپورت‌های فعال.
- اتصال واقعی VLESS / Trojan / Shadowsocks روی WS و gRPC.
- XHTTP با Durable Object: مسیر packet-up و packet-down؛ Workflow دود زنده جایگزین این تست کلاینتی نیست.
- Telegram WebProxy با و بدون binding اختیاری `SESSIONS`.
- ایجاد/ویرایش کاربر، سهمیه، محدودیت IP/دستگاه و ریست خودکار.
- بررسی لاگ‌های Worker برای خطاهای 1101، D1، Durable Object و WebSocket.

## ۴) وضعیت فعلی

CI مخزن فقط Syntax، تست‌های Node.js، checksum و مسیرهای URL را بررسی می‌کند. این تست‌ها اثبات‌کنندهٔ عملکرد واقعی Cloudflare نیستند. تا وقتی Bindingها، Secret، همگام‌سازی داده‌ها و آزمون‌های انتهابه‌انتها تأیید نشده‌اند، انتشار Production ایمن تلقی نمی‌شود.
