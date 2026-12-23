# بسته پنل ESKIMI

## وضعیت این نسخه
- `worker.js`: نسخه Worker با مسیرهای دارایی داخلی همین مخزن و احراز هویت Loader مبتنی بر Cloudflare Secret.
- تست‌های Node.js و CI در GitHub Actions.
- همگام‌سازی روزانه/دستی داده‌های مخزن قدیمی تحت مالکیت پروژه.

## راه‌اندازی امنیتی الزامی
رمز ثابت قدیمی از کد حذف شده است. پیش از استفاده از پنل، در Cloudflare Worker یک Secret با نام دقیق `LOADER_PASSWORD` تعریف کنید. مقدار باید حداقل ۱۶ کاراکتر و ترجیحاً تصادفی و طولانی باشد.

با Wrangler:
```bash
npx wrangler secret put LOADER_PASSWORD
```

یا از مسیر Cloudflare Dashboard → Workers & Pages → انتخاب Worker → Settings → Variables and Secrets → Add → Secret اقدام کنید. مقدار Secret را در GitHub، فایل‌های تنظیمات یا چت قرار ندهید.

اگر Secret تنظیم نشده یا کوتاه باشد، مسیرهای محافظت‌شده پنل با پاسخ 503 بسته می‌شوند؛ احراز هویت به‌صورت ناامن غیرفعال نمی‌شود. پس از تغییر Secret، نشست‌های قبلی ممکن است نیاز به ورود مجدد داشته باشند.

## منابع و همگام‌سازی
Worker فایل‌های داده را از همین مخزن دریافت می‌کند. گردش‌کار `.github/workflows/mirror-eskimi-assets.yml` فایل‌های منتخب مخزن قدیمی `Salehhfhc/eskimi` را روزانه یا با اجرای دستی همگام می‌کند. برای اجرای آن پس از ادغام، GitHub Actions باید اجازه نوشتن محتوا داشته باشد.

## وابستگی‌های باقیمانده
- منبع داده `aradava/proxy-atlas` در کد باقی مانده؛ تا وقتی مجوز بازنشر داده‌های آن روشن نباشد، کپی‌کردن آن درست نیست.
- CDNهای کتابخانه‌ها، فونت‌ها و CSS همچنان خارجی‌اند. حذف آن‌ها نیازمند بسته‌بندی UI و تست رگرسیون جداگانه است.
- اجرای واقعی همچنان به Bindingهای Cloudflare از جمله D1 و Durable Objects و قابلیت‌های شبکه Worker نیاز دارد.

## چک‌لیست انتشار Cloudflare
جزئیات Bindingها، Secretها، ترتیب انتشار و آزمون‌های پس از استقرار در فایل [CLOUDFLARE_DEPLOYMENT_FA.md](CLOUDFLARE_DEPLOYMENT_FA.md) آمده است. تا پیش از تکمیل این چک‌لیست، نسخه را روی Production منتشر نکنید.

## تست و استقرار
CI شامل `node --check worker.js` و `node --test tests/smoke-test.mjs` است. تست محلی Node.js جایگزین تست انتها‌به‌انتهای Cloudflare با Bindingهای واقعی نیست. قبل از استقرار، Secret و Bindingها را در محیط مقصد تنظیم و مسیرهای پنل، API، WebSocket و XHTTP را آزمایش کنید.
