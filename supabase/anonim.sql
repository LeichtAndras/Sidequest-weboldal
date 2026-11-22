-- =====================================================================
-- Alap kedvezmeny belepes nelkul (2026-11-22). Az alap kedvezmeny mindenkie,
-- a 16 even aluliake is, akik nem regisztralhatnak. Az udvozlo ajandek es a
-- drop tovabbra is csak belepve. Tobbszor is lefuttathato.
--
--   1. claims.anonim: a belepes nelkuli beváltás jelzese. A sor user_id-ja
--      ures; szemelyes adat (nev, e-mail, IP) nincs. A torolt fiokok sorai
--      (szinten ures user_id) igy nem keverednek az anonimokkal.
--   2. alap_bevaltas_anonim(): anon is hivhatja. Csak alap ajanlat, csak
--      bekapcsolt partnernel (partners.uj_bevaltas), csak helyszinen vagy
--      kozos online koddal (Pixity); kodbankos partnernel belepes_kell.
--      Ugyanaz a kepernyo (Mai Quest is), nev nelkul. Napi limit nincs (nincs
--      kihez kotni); a darab helyenkent, naponta szamolhato.
--   3. admin_bevaltasok(): +anonim mezo (regisztralt vagy anonim).
--   4. kinalat(): +kozos mezo (kozos online kod van-e), a supabase/indulas.sql-
--      bol kivagva, azzal betu szerint azonos.
-- Supabase anonim auth NEM kell hozza.
-- =====================================================================

-- 1. Anonim jelzes
alter table public.claims add column if not exists anonim boolean not null default false;

-- 2. Beváltás belepes nelkul
create or replace function public.alap_bevaltas_anonim(p_ajanlat bigint)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_o public.offers%rowtype;
  v_partner text;
  v_uj boolean;
  v_c public.claims%rowtype;
  v_ma date := (now() at time zone 'Europe/Budapest')::date;
  v_nap integer := extract(isodow from (now() at time zone 'Europe/Budapest'))::integer;
  v_mq json;
  v_mq_szazalek integer;
  v_szoveg text;
  v_jelveny text;
begin
  select * into v_o from public.offers where id = p_ajanlat and tipus = 'alap';
  if not found or not v_o.aktiv then
    return json_build_object('statusz', 'nincs_ajanlat');
  end if;

  select name, uj_bevaltas into v_partner, v_uj from public.partners where slug = v_o.partner_slug and active;
  if v_partner is null then
    return json_build_object('statusz', 'nincs_ajanlat');
  end if;
  -- Tesztelo nincs (nincs belepes): csak a bekapcsolt partnernel
  if not coalesce(v_uj, false) then
    return json_build_object('statusz', 'nem_elerheto');
  end if;
  -- Egyedi kodok (kodbank) csak belepve
  if v_o.mod = 'online_kod' and v_o.kozos_kod is null then
    return json_build_object('statusz', 'belepes_kell');
  end if;
  if v_o.napok is not null and not (v_nap = any (v_o.napok)) then
    return json_build_object('statusz', 'ma_nem_ervenyes');
  end if;
  if public.ajanlat_szabad(v_o.id) < 1 then
    return json_build_object('statusz', 'elfogyott');
  end if;

  -- A mai kedvezmeny (akcio), es a Mai Quest, ugyanugy, mint belepve
  v_szoveg := public.ajanlat_napi_szoveg(v_o, v_ma);
  v_jelveny := public.ajanlat_napi_jelveny(v_o, v_ma);
  v_mq := public.mai_quest(v_ma);
  if v_o.mod = 'helyszini' and v_mq is not null and v_mq->>'slug' = v_o.partner_slug then
    v_mq_szazalek := (v_mq->>'szazalek')::integer;
    v_szoveg := coalesce(v_mq_szazalek || '% kedvezmény', v_szoveg) || ' · Mai Quest'
      || coalesce(' · ' || (v_mq->>'szoveg'), '');
  end if;

  insert into public.claims (user_id, offer_id, partner_slug, tipus, szoveg, bevaltva, lejarat, kod, anonim)
  values (
    null, v_o.id, v_o.partner_slug, 'alap', v_szoveg, now(),
    case when v_o.mod = 'helyszini' then now() + interval '5 minutes'
         else now() + make_interval(days => v_o.ervenyes_nap) end,
    case when v_o.mod = 'online_kod' then v_o.kozos_kod end,
    true
  )
  returning * into v_c;

  v_jelveny := coalesce(substring(v_c.szoveg from '^(\d+%)'), v_o.jelveny);

  return json_build_object(
    'statusz', 'ok',
    'id', v_c.id,
    'tipus', v_c.tipus,
    'mod', v_o.mod,
    'partner', v_partner,
    'szoveg', v_c.szoveg,
    'jelveny', v_jelveny,
    'mai_quest', v_c.szoveg like '% · Mai Quest%',
    'keresztnev', null,
    'anonim', true,
    'rovid_kod', v_c.rovid_kod,
    'kod', v_c.kod,
    'bevaltva', v_c.bevaltva,
    'lejarat', v_c.lejarat,
    'most', now()
  );
end;
$$;
revoke execute on function public.alap_bevaltas_anonim(bigint) from public;
grant execute on function public.alap_bevaltas_anonim(bigint) to anon, authenticated;

-- 3. Admin lista: regisztralt vagy anonim
create or replace function public.admin_bevaltasok(p_partner text, p_honap date)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.admin_e() then
    return json_build_object('statusz', 'nem_admin');
  end if;

  return json_build_object(
    'statusz', 'ok',
    'sorok', coalesce((
      select json_agg(
        json_build_object(
          'kod', coalesce(c.kod, c.rovid_kod),
          'datum', to_char(c.bevaltva at time zone 'Europe/Budapest', 'YYYY-MM-DD'),
          'ido', to_char(c.bevaltva at time zone 'Europe/Budapest', 'HH24:MI'),
          'szoveg', c.szoveg,
          'tipus', c.tipus,
          'keresztnev', p.first_name,
          'anonim', c.anonim
        )
        order by c.bevaltva
      )
      from public.claims c
      left join public.profiles p on p.id = c.user_id
      where c.partner_slug = p_partner
        and c.bevaltva is not null
        and date_trunc('month', c.bevaltva at time zone 'Europe/Budapest')::date = date_trunc('month', p_honap)::date
    ), '[]'::json)
  );
end;
$$;
revoke execute on function public.admin_bevaltasok(text, date) from public, anon;
grant execute on function public.admin_bevaltasok(text, date) to authenticated;

-- 4. Kinalat: +kozos (a supabase/indulas.sql-bol)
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

notify pgrst, 'reload schema';
