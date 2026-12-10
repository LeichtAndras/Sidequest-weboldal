-- =====================================================================
-- Magic Rooms ajandek bekapcsolasa (2026-12-11), a supabase/magic_rooms_ajandek.sql
-- es a kliens deploy UTAN (kulonben a regi kliens latna).
-- Kikapcsolas: update public.offers set aktiv = false where nev = 'magic-rooms-welcome-2026-12';
-- =====================================================================
update public.offers set aktiv = true where nev = 'magic-rooms-welcome-2026-12';

-- Ellenorzes (csak olvas)
select json_build_object(
  'aktiv', (select aktiv from public.offers where nev = 'magic-rooms-welcome-2026-12'),
  'kinalatban', (select json_agg(json_build_object('tipus', a->>'tipus', 'szabad', a->'szabad', 'jelveny', a->'jelveny'))
                 from json_array_elements(public.kinalat()->'ajanlatok') a where a->>'partner_slug' = 'magic-rooms')
) as magic_rooms_inditas;
