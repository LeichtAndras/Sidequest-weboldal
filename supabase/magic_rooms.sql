-- =====================================================================
-- Magic Rooms: uj beváltás (BEVÁLTOM + kodkepernyo) a kozlemenyes lepes
-- mellett (2026-11-27). MEG NEM FUTOTT: a user OK-ja utan, elotte
-- rollbackes probaval. Az alap ajanlat (25%, hetkoznap) es a beváltási
-- elotag (MR) mar megvan; csak a szerver kapcsolo kell, hogy belepes nelkul
-- is mukodjon (alap_bevaltas_anonim). Az elo oldalon (main) nincs hatasa.
-- =====================================================================
update public.partners set uj_bevaltas = true where slug = 'magic-rooms';

-- Ellenorzes (csak olvas)
select p.slug, p.uj_bevaltas, o.id as alap_ajanlat, o.szoveg, o.napok, o.aktiv
from public.partners p
left join public.offers o on o.partner_slug = p.slug and o.tipus = 'alap'
where p.slug = 'magic-rooms';
