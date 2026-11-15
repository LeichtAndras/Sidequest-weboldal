-- =====================================================================
-- Funnel, 1. fazis, B RESZ: korlatlan alap kedvezmeny. Futtasd a
-- supabase/funnel.sql UTAN. Tobbszor is lefuttathato.
--
-- Ket MEGLEVO fuggvenyt ir felul (create or replace), mas nem valtozik:
--   - ajanlat_szabad(): alap kedvezmenynel nincs havi keret. Helyszini
--     partnernel mindig van szabad; online partnernel csak a kodbank
--     korlatoz (kod nelkul nincs mit kiadni). A useronkenti napi limit
--     (napi_limit) marad. Welcome es drop: valtozatlan.
--   - kinalat(): uj 'korlatlan' mezo (alap ajanlatnal igaz), hogy a kartya
--     ne mutasson darabszamot. A tobbi mezo valtozatlan.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Alap kedvezmeny: korlatlan
-- ---------------------------------------------------------------------
create or replace function public.ajanlat_szabad(p_ajanlat bigint)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select greatest(
    0,
    case
      -- Alap, helyszini: nincs keret
      when o.tipus = 'alap' and o.mod = 'helyszini' then 1000000
      -- Alap, online: csak a szabad kodok szama
      when o.tipus = 'alap' then
        (select count(*) from public.code_pool k
          where k.partner_slug = o.partner_slug and k.tipus = 'normal'
            and k.assigned_at is null
            and (k.valid_until is null or k.valid_until >= (now() at time zone 'Europe/Budapest')::date))::integer
      -- Welcome es drop: keret, online partnernel a kodok is
      when o.mod = 'online_kod' then
        least(
          o.keret - public.ajanlat_felhasznalt(o.id),
          (select count(*) from public.code_pool k
            where k.partner_slug = o.partner_slug and k.tipus = o.tipus
              and k.assigned_at is null
              and (k.valid_until is null or k.valid_until >= (now() at time zone 'Europe/Budapest')::date))::integer
        )
      else o.keret - public.ajanlat_felhasznalt(o.id)
    end
  )
  from public.offers o
  where o.id = p_ajanlat
$$;

revoke execute on function public.ajanlat_szabad(bigint) from public, anon, authenticated;

-- A kinalat jelzi, ha egy ajanlat korlatlan: ilyenkor a kartya nem mutat darabszamot
create or replace function public.kinalat()
returns json
language sql
stable
security definer
set search_path = public
as $$
  select json_build_object(
    'most', now(),
    'uj_keret', (public.ez_a_honap() + interval '1 month')::date,
    'ajanlatok', coalesce((
      select json_agg(
        json_build_object(
          'id', o.id,
          'tipus', o.tipus,
          'partner_slug', o.partner_slug,
          'partner', p.name,
          'szoveg', o.szoveg,
          'jelveny', o.jelveny,
          'mod', o.mod,
          'keret', o.keret,
          'korlatlan', o.tipus = 'alap',
          'szabad', public.ajanlat_szabad(o.id),
          'napi_limit', o.napi_limit,
          'napok', o.napok,
          'ervenyes_nap', o.ervenyes_nap,
          'drop_kezdes', o.drop_kezdes,
          'drop_vege', o.drop_vege,
          'utolso_igenyles', case when o.tipus = 'drop'
            then (select max(c.igenyelve) from public.claims c where c.offer_id = o.id) end
        )
        order by o.tipus, o.drop_kezdes nulls last, p.name
      )
      from public.offers o
      join public.partners p on p.slug = o.partner_slug
      where o.aktiv and p.active
        and (o.tipus <> 'drop' or o.drop_vege > now() - interval '7 days')
    ), '[]'::json)
  )
$$;

revoke execute on function public.kinalat() from public;
grant execute on function public.kinalat() to anon, authenticated;

notify pgrst, 'reload schema';
