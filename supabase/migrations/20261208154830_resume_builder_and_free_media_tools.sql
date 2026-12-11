-- Resume builder quotas and Plus-only design extras.
insert into public.tool_quota_rules(
 feature_code,metric_code,free_access,free_daily_limit,free_monthly_limit,
 plus_access,plus_daily_limit,plus_monthly_limit,description
) values(
 'resume-builder','resumes',true,2,10,true,null,null,'تعداد رزومه‌های ساخته‌شده در روز و ماه'
)
on conflict(feature_code,metric_code) do update set
 free_access=excluded.free_access,free_daily_limit=excluded.free_daily_limit,
 free_monthly_limit=excluded.free_monthly_limit,plus_access=excluded.plus_access,
 plus_daily_limit=excluded.plus_daily_limit,plus_monthly_limit=excluded.plus_monthly_limit,
 description=excluded.description,updated_at=now();

-- DOCX is a normal export format and remains available to every plan.
insert into public.tool_feature_access(feature_code,free_enabled,plus_enabled,description) values
 ('resume.premium_templates',false,true,'قالب‌های حرفه‌ای رزومه'),
 ('resume.custom_colors',false,true,'پالت رنگ اختصاصی رزومه'),
 ('resume.saved_profiles',false,true,'ذخیره پروفایل رزومه روی دستگاه'),
 ('resume.export_docx',true,true,'خروجی Word رزومه برای همه کاربران')
on conflict(feature_code) do update set
 free_enabled=excluded.free_enabled,plus_enabled=excluded.plus_enabled,
 description=excluded.description,updated_at=now();

-- PDF, OCR, image and video utilities are free tools. Remove their quotas.
delete from public.tool_quota_rules
where feature_code in(
 'pdf-to-word','image-pdf-to-text','image-manager','video-manager',
 'pdf-scan-enhancer','pdf-merge','pdf-split','pdf-compress',
 'pdf-to-image','image-to-pdf','word-to-pdf'
);

-- Their advanced processing controls are also available without a Plus subscription.
update public.tool_feature_access
set free_enabled=true,plus_enabled=true,updated_at=now()
where feature_code in(
 'pdf-to-word.font_controls','pdf-to-word.table_reconstruction','pdf-to-word.advanced_layout',
 'pdf.batch_processing','pdf.advanced_export','scan.batch_processing','scan.advanced_cleanup',
 'image.batch_processing','image.custom_watermark','video.advanced_profiles'
);
