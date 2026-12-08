-- =====================================================================
-- Magic Rooms: a mostani -25% ajanlat szunetel, 2026-12-08. ELES 2026-12-08 (korabban: MEG NEM FUTOTT).
-- Elotte rollbackes proba (a supabase/padel_felfedes_proba.sql-ben), eles
-- csak OK utan, a kliens push elott.
--
-- Csak az ajanlat (offers 2, magic-rooms-alap) kapcsol ki: a kinalatbol, igy
-- a kartyarol, a Mai Questbol es a beváltásbol is kikerul. A partner aktiv
-- marad (a /magic-rooms/ oldal, a regi igenylesek es kattintasok megmaradnak).
-- Visszaallitas:
--   update public.offers set aktiv = true where id = 2 and partner_slug = 'magic-rooms';
-- =====================================================================
update public.offers
set aktiv = false
where id = 2 and partner_slug = 'magic-rooms' and nev = 'magic-rooms-alap';

-- Ellenorzes (csak olvas)
select json_build_object(
  'aktiv_ajanlat', (select count(*) from public.offers where partner_slug = 'magic-rooms' and aktiv),
  'partner_aktiv', (select active from public.partners where slug = 'magic-rooms'),
  'regi_igenylesek', (select count(*) from public.claims where partner_slug = 'magic-rooms'),
  'regi_kattintasok', (select count(*) from public.kattintasok where partner_slug = 'magic-rooms'),
  'kinalatban', (select count(*) from json_array_elements(public.kinalat()->'ajanlatok') a where a->>'partner_slug' = 'magic-rooms')
) as magic_rooms;
