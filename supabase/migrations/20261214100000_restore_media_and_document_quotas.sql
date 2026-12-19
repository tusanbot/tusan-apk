-- Restore the agreed free quotas and Plus feature gates for document/media tools.
-- The 20261208154830 migration cleared these rules; keep this corrective migration
-- after it so the database policy matches the client and the published access policy.

insert into public.tool_quota_rules(
  feature_code, metric_code, free_access, free_daily_limit, free_monthly_limit,
  plus_access, plus_daily_limit, plus_monthly_limit, description
) values
  ('pdf-to-word','files',true,2,20,true,null,null,'تعداد فایل تبدیل‌شده PDF به Word'),
  ('pdf-to-word','pages',true,100,500,true,null,null,'تعداد صفحات تبدیل‌شده PDF به Word'),
  ('image-pdf-to-text','files',true,3,30,true,null,null,'تعداد فایل OCR'),
  ('image-pdf-to-text','pages',true,30,200,true,null,null,'تعداد صفحات OCR'),
  ('image-manager','images',true,10,150,true,null,null,'تعداد تصاویر پردازش‌شده'),
  ('video-manager','files',true,2,15,true,null,null,'تعداد فایل ویدیو'),
  ('video-manager','minutes',true,10,60,true,null,null,'دقایق ویدیوی پردازش‌شده'),
  ('pdf-scan-enhancer','files',true,3,30,true,null,null,'تعداد فایل اسکن'),
  ('pdf-scan-enhancer','pages',true,30,200,true,null,null,'تعداد صفحات اسکن‌شده'),
  ('pdf-merge','operations',true,3,30,true,null,null,'عملیات ادغام PDF'),
  ('pdf-split','operations',true,3,30,true,null,null,'عملیات تقسیم PDF'),
  ('pdf-compress','files',true,3,30,true,null,null,'فایل‌های فشرده‌شده PDF'),
  ('pdf-to-image','files',true,3,30,true,null,null,'فایل‌های تبدیل‌شده به تصویر'),
  ('image-to-pdf','operations',true,5,50,true,null,null,'عملیات تبدیل تصویر به PDF'),
  ('word-to-pdf','files',true,3,30,true,null,null,'فایل‌های تبدیل‌شده Word به PDF')
on conflict(feature_code,metric_code) do update set
  free_access = excluded.free_access,
  free_daily_limit = excluded.free_daily_limit,
  free_monthly_limit = excluded.free_monthly_limit,
  plus_access = excluded.plus_access,
  plus_daily_limit = excluded.plus_daily_limit,
  plus_monthly_limit = excluded.plus_monthly_limit,
  description = excluded.description,
  updated_at = now();

insert into public.tool_feature_access(feature_code, free_enabled, plus_enabled, description) values
  ('pdf-to-word.font_controls',false,true,'انتخاب فونت اختصاصی در PDF به Word'),
  ('pdf-to-word.table_reconstruction',false,true,'بازسازی جدول‌ها در PDF به Word'),
  ('pdf-to-word.advanced_layout',false,true,'تنظیمات پیشرفته چیدمان PDF به Word'),
  ('pdf.batch_processing',false,true,'پردازش گروهی PDF'),
  ('pdf.advanced_export',false,true,'تنظیمات پیشرفته خروجی PDF'),
  ('scan.batch_processing',false,true,'پردازش گروهی صفحات اسکن'),
  ('scan.advanced_cleanup',false,true,'پاک‌سازی پیشرفته اسکن'),
  ('image.batch_processing',false,true,'پردازش گروهی تصاویر'),
  ('image.custom_watermark',false,true,'واترمارک اختصاصی تصاویر'),
  ('video.advanced_profiles',false,true,'پروفایل‌های پیشرفته ویدیو')
on conflict(feature_code) do update set
  free_enabled = excluded.free_enabled,
  plus_enabled = excluded.plus_enabled,
  description = excluded.description,
  updated_at = now();
