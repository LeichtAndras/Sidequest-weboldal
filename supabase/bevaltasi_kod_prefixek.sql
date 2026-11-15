-- =====================================================================
-- A partnerek bevaltasi kod elotagjai. A supabase/bevaltasi_kod.sql UTAN,
-- a lista jovahagyasa utan. Csak az uj, ures code_prefix oszlopot tolti
-- (ahol mar van ertek, azt nem irja felul). Tobbszor is lefuttathato.
-- =====================================================================

update public.partners p
set code_prefix = v.elotag
from (values
  ('sugar-bowling', 'SB'),
  ('sugarmozi', 'SM'),
  ('timeheist', 'TH'),
  ('rage-room-budapest', 'RR'),
  ('leonoria-kvizbox', 'LK'),
  ('magic-rooms', 'MR'),
  ('szelfimuzeum', 'SZ'),
  ('pixity', 'PX'),
  ('yoaron', 'YO'),
  ('baltadobalas', 'BD'),
  ('base-bar', 'BB'),
  -- Teszt partnerek (a PROBA adatokkal egyutt torlodnek elesites elott)
  ('proba-hely', 'PH'),
  ('proba-online', 'PO')
) as v(slug, elotag)
where p.slug = v.slug and p.code_prefix is null;

select slug, name, mode, code_prefix from public.partners order by code_prefix nulls last;
