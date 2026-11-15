-- =====================================================================
-- Kiemelt hely a fooldalon (a "Mai Quest" helyen). Futtasd a Supabase
-- SQL Editorban, egyben. Tobbszor is lefuttathato.
--
-- CSAK HOZZAADAS: uj oszlopok (alter table ... add column if not exists),
-- egy uj fuggveny. Nincs drop, delete, truncate, nincs meglevo oszlop
-- vagy adat modositasa, es meglevo fuggvenyt sem ir felul.
--
--   1. Drop kiemelese: offers.featured_from / featured_until. Amig most
--      e ketto koze esik, a drop a kiemelt helyen all (a kezdes elott is,
--      "Hamarosan drop" teaserkent). Mindketto ures: nincs kiemelve.
--   2. Mai Quest extra partnerenkent: partners.mai_quest_extra_percent
--      (a NAPI teljes kedvezmeny, pl. 15, ha a sima 10%) es/vagy
--      partners.mai_quest_extra_text (pl. "+1 ingyen ital"). A napi
--      forgatas csak azokat valasztja, akiknel van extra; ha senkinel
--      nincs, a regi forgatas marad.
--   3. kiemeles(): nyilvanos (kijelentkezve is), csak olvas.
-- =====================================================================

alter table public.offers add column if not exists featured_from timestamptz;
alter table public.offers add column if not exists featured_until timestamptz;

alter table public.partners add column if not exists mai_quest_extra_percent integer
  check (mai_quest_extra_percent is null or mai_quest_extra_percent between 1 and 100);
alter table public.partners add column if not exists mai_quest_extra_text text
  check (mai_quest_extra_text is null or char_length(btrim(mai_quest_extra_text)) between 1 and 40);

-- A most kiemelt dropok (csak az id es az ablak; a tobbi adat a kinalat()-bol
-- jon) es a Mai Quest extrak
create or replace function public.kiemeles()
returns json
language sql
stable
security definer
set search_path = public
as $$
  select json_build_object(
    'most', now(),
    'dropok', coalesce((
      select json_agg(
        json_build_object('id', o.id, 'featured_from', o.featured_from, 'featured_until', o.featured_until)
        order by o.featured_from
      )
      from public.offers o
      join public.partners p on p.slug = o.partner_slug
      where o.tipus = 'drop' and o.aktiv and p.active
        and o.featured_from is not null and o.featured_until is not null
        and o.featured_from <= now() and o.featured_until > now()
    ), '[]'::json),
    'extrak', coalesce((
      select json_agg(
        json_build_object('slug', p.slug, 'szazalek', p.mai_quest_extra_percent, 'szoveg', btrim(p.mai_quest_extra_text))
        order by p.slug
      )
      from public.partners p
      where p.active and (p.mai_quest_extra_percent is not null or p.mai_quest_extra_text is not null)
    ), '[]'::json)
  )
$$;

revoke execute on function public.kiemeles() from public;
grant execute on function public.kiemeles() to anon, authenticated;

notify pgrst, 'reload schema';
