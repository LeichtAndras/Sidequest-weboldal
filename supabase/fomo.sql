-- =====================================================================
-- FOMO kor, adatbazis resz (2026-11-27). MEG NEM FUTOTT: a user OK-ja
-- utan, elotte rollbackes probaval. Tobbszor is lefuttathato.
--
--   1. A user sajat fiokja tesztelo lesz (a 19:13:28-as Pixity 40%
--      valasztas, T97H), igy a teszt_torles.sql a valasztasat is torli, es
--      induláskor mind a 4 Pixity szabad.
--   2. Pixity 40%: a kod az igenylestol 7 napig ervenyes (eddig 14), de
--      legkesobb dec. 20. 23:59 marad (a welcome_valasztas least()-je).
--      A mar meglevo igenyleseket nem modositja.
--   3. kinalat(): +ma_igenyelt: hany igenyles (beváltás) volt ma, budapesti
--      ido szerint, a visszaadottak nelkul. Csak egy szam ajanlatonkent,
--      szemelyes adat nelkul. A "Ma már X-en igényelték" sor ebbol jon
--      (a weboldal csak 3-tol mutatja). Mas mezo nem valtozik.
-- Az elo oldalon (main) nincs hatasa: az nem hiv Supabase-t.
-- =====================================================================

-- 1. Tesztelo
update public.profiles set tesztelo = true
where id = (select user_id from public.claims
            where rovid_kod = 'T97H' and partner_slug = 'pixity' and tipus = 'welcome' and user_id is not null);

-- 2. Pixity 40%: 7 nap
update public.offers set ervenyes_nap = 7 where nev = 'pixity-welcome-2026-11';

-- 3. Kinalat: +ma_igenyelt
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
          -- A mai kedvezmeny (akcios idoszakban az akcio)
          'szoveg', public.ajanlat_napi_szoveg(o, (now() at time zone 'Europe/Budapest')::date),
          'jelveny', public.ajanlat_napi_jelveny(o, (now() at time zone 'Europe/Budapest')::date),
          -- Ha most akcio van: az utolso napja (pl. "dec. 6-ig, bármelyik nap")
          'akcio_ig', case when public.ajanlat_akcio_el(o, (now() at time zone 'Europe/Budapest')::date)
            then o.akcio_ig end,
          'feltetel', o.feltetel,
          'bevalthato_tol', o.bevalthato_tol,
          'bevalthato_ig', o.bevalthato_ig,
          'igenyelheto_ig', o.igenyelheto_ig,
          'keret_osszesen', o.keret_osszesen,
          'mod', o.mod,
          'keret', o.keret,
          'korlatlan', o.tipus = 'alap',
          -- Kozos online kod (pl. Pixity SIDEQUEST10): belepes nelkul is kerheto.
          -- Maga a kod nincs itt, csak a kereskor jon.
          'kozos', o.kozos_kod is not null,
          'szabad', public.ajanlat_szabad(o.id),
          'napi_limit', o.napi_limit,
          'napok', o.napok,
          'ervenyes_nap', o.ervenyes_nap,
          'drop_kezdes', o.drop_kezdes,
          'drop_vege', o.drop_vege,
          -- Ismetelheto drop: ennyi ora varakozas a hasznalat / lejarat utan
          'varakozas_ora', o.varakozas_ora,
          -- Ma (budapesti nap) ennyi igenyles volt, a visszaadottak nelkul
          'ma_igenyelt', (select count(*)::integer from public.claims c
                          where c.offer_id = o.id and c.visszaadva is null
                            and (c.igenyelve at time zone 'Europe/Budapest')::date
                                = (now() at time zone 'Europe/Budapest')::date),
          'utolso_igenyles', case when o.tipus = 'drop'
            then (select max(c.igenyelve) from public.claims c where c.offer_id = o.id) end
        )
        order by o.tipus, o.drop_kezdes nulls last, p.name
      )
      from public.offers o
      join public.partners p on p.slug = o.partner_slug
      where o.aktiv and p.active
        and (o.tipus <> 'drop' or o.drop_vege > now() - interval '7 days')
        -- Welcome: a kezdes elott nem latszik; utana mindig (lejarva szurken)
        and (o.tipus <> 'welcome' or o.igenyelheto_tol is null or o.igenyelheto_tol <= now())
    ), '[]'::json)
  )
$$;

revoke execute on function public.kinalat() from public;
grant execute on function public.kinalat() to anon, authenticated;

-- 4. Ellenorzes (csak olvas)
select json_build_object(
  'tesztelok', (select count(*) from public.profiles where tesztelo),
  'pixity_ervenyes_nap', (select ervenyes_nap from public.offers where nev = 'pixity-welcome-2026-11'),
  'kinalat_ma_igenyelt', (select json_agg(json_build_object('hely', a->>'partner_slug', 'tipus', a->>'tipus', 'ma', a->'ma_igenyelt'))
                          from json_array_elements(public.kinalat()->'ajanlatok') a)
) as fomo;
