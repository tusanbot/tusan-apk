-- Tosan Plus pricing update: amounts are stored in IRR (10x Toman).
-- The original discount ratios are preserved: ~5.4% for 3 months,
-- ~9.9% for 6 months, and 2 free months on the annual plan.
update public.subscription_periods
set price_amount = case duration_months
  when 1 then 1000000
  when 3 then 2840000
  when 6 then 5410000
  when 12 then 10000000
end,
currency = 'IRR',
updated_at = now()
where plan_code = 'plus'
  and duration_months in (1, 3, 6, 12);
