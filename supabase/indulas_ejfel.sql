-- =====================================================================
-- Indulas ejfelkor (2026-11-27). MEG NEM FUTOTT: a user OK-ja utan,
-- elotte rollbackes probaval. Tobbszor is lefuttathato (a cron reszt
-- kiveve, az a vegen kulon).
--
--   1. eles_van(): 2026-11-28 00:00 Budapest-tol igaz. A szerver ugyanekkor
--      nyit, mint az oldal (src/data/eles.json), ora szerint, nem cron.
--      Vesz-kapcsolo: ebben a fuggvenyben tavoli datum.
--   2. uj_jogosult(): a partner kapcsolo (uj_bevaltas) csak eles_van()-tol
--      el; tesztelo mindig. Igy minden igenyles es beváltás (alap, ajandek,
--      drop) ejfelig csak tesztelonek megy.
--   3. alap_bevaltas_anonim(): ugyanez belepes nelkul (eles_van() kell).
--      A fuggveny az elo valtozat (anonim.sql, md5 egyezik), csak ez a sor valtozik.
--   4. Padel King: igenyelni 2027-01-10 23:59-ig (a kod legkesobb jan. 15.).
--      Ejfeltol el (partners.uj_bevaltas = true, az eles_van() kapuval),
--      ideiglenesen telefonos foglalassal: a foglalasi mod EGY beallitas az
--      ajanlaton (offers.foglalas, jsonb), a kinalat() adja ki. Holnap a
--      Playtomic kodra valtas csak ennek a mezonek a cserje (lasd lent).
--   5. Meres: meres_naplo nezet (beváltás, ajandek / drop igenyles, online
--      kod, foglalas kattintas; ido, partner, tipus, kod, letszam, belepve
--      igen/nem; e-mail es nev nelkul) es admin_meres(honap): napi es
--      partnerenkenti osszesites + a havi sorok a CSV-hez. Csak adminnak.
--   6. Indulasi takaritas es ellenorzes pg_cronnal (2026-11-27 23:55 es
--      23:58 Budapest = 22:55 es 22:58 UTC), mindketto egyszer fut, utana
--      torli a sajat utemezeset. Naplo: indulas_naplo tabla.
-- Az elo oldalon (main) nincs hatasa: az nem hiv Supabase-t.
-- =====================================================================

-- 1. Elesites ideje
create or replace function public.eles_van()
returns boolean
language sql
stable
set search_path = public
as $$
  select now() >= timestamptz '2026-11-28 00:00:00 Europe/Budapest'
$$;
revoke execute on function public.eles_van() from public, anon, authenticated;

-- 2. Jogosultsag: a partner kapcsoloja csak az elesitestol, tesztelo mindig
create or replace function public.uj_jogosult(p_uid uuid, p_partner text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (coalesce((select uj_bevaltas from public.partners where slug = p_partner), false) and public.eles_van())
      or coalesce((select tesztelo from public.profiles where id = p_uid), false)
$$;
revoke execute on function public.uj_jogosult(uuid, text) from public, anon, authenticated;

-- 3. Belepes nelkuli beváltás: csak az elesitestol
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
  -- Tesztelo nincs (nincs belepes): csak a bekapcsolt partnernel, es csak az elesitestol
  if not (coalesce(v_uj, false) and public.eles_van()) then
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

-- 4. Padel King: igenyelni jan. 10. vegeig; ejfeltol el, telefonos foglalassal
update public.offers set drop_vege = timestamptz '2027-01-10 23:59:59 Europe/Budapest'
where nev = 'padel-king-drop-2026-11';

alter table public.offers add column if not exists foglalas jsonb;
-- Holnap kodra valtas (pelda, NE most): update public.offers set foglalas =
--   '{"mod": "kod", "url": "https://playtomic.com/clubs/padel-king-savoya", "felirat": "Pályafoglalás",
--     "lepes": "Foglalj pénteki vagy hétvégi pályát a Playtomicon", "pipa": "..."}'::jsonb
--   where nev = 'padel-king-drop-2026-11';
update public.offers set foglalas = jsonb_build_object(
  'mod', 'telefon',
  'telefon', '+36 30 012 1489',
  'tel', '+36300121489',
  'mondd', 'Mondd, hogy SideQuesttel jössz, és a helyszínen fizetsz.',
  'megjegyzes', 'Ideiglenesen csak telefonon lehet foglalni a kedvezménnyel. Dolgozunk rajta, hogy hamarosan online is menjen.',
  'figyelmeztetes', 'Ne Playtomicon foglalj, ott csak előre lehet fizetni, és nem jár a kedvezmény.',
  'pipa', 'Megértettem: csak hétvégén, telefonos foglalással, helyszíni fizetéssel.'
)
where nev = 'padel-king-drop-2026-11';

-- A partner kapcsoloja: az uj_jogosult() az eles_van()-nal egyutt nezi, igy ejfelig csak tesztelo
update public.partners set uj_bevaltas = true, updated_at = now() where slug = 'padel-king-savoya';

-- A kinalat a foglalasi beallitast is kiadja (a supabase/fomo.sql valtozata + foglalas)
create or replace function public.kinalat()
returns json
language sql
stable
security definer
set search_path = public
as $k$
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
          'szoveg', public.ajanlat_napi_szoveg(o, (now() at time zone 'Europe/Budapest')::date),
          'jelveny', public.ajanlat_napi_jelveny(o, (now() at time zone 'Europe/Budapest')::date),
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
          'kozos', o.kozos_kod is not null,
          'szabad', public.ajanlat_szabad(o.id),
          'napi_limit', o.napi_limit,
          'napok', o.napok,
          'ervenyes_nap', o.ervenyes_nap,
          'drop_kezdes', o.drop_kezdes,
          'drop_vege', o.drop_vege,
          'varakozas_ora', o.varakozas_ora,
          'foglalas', o.foglalas,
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
        and (o.tipus <> 'welcome' or o.igenyelheto_tol is null or o.igenyelheto_tol <= now())
    ), '[]'::json)
  )
$k$;
revoke execute on function public.kinalat() from public;
grant execute on function public.kinalat() to anon, authenticated;

-- 5. Meres: minden beváltás / igenyles / kattintas egy nezetben, szemelyes adat nelkul
create or replace view public.meres_naplo as
  -- Beváltás: BEVÁLTOM (alap, ajandek, drop a pultnal) es az online kod (Aktiválom)
  select c.bevaltva as ido, c.partner_slug as partner,
         case c.tipus when 'welcome' then 'ajandek' else c.tipus end as tipus,
         'bevaltas'::text as esemeny,
         coalesce(c.kod, c.rovid_kod) as kod, c.letszam, c.vegosszeg,
         (c.user_id is not null) as belepve
  from public.claims c
  where c.bevaltva is not null and c.visszaadva is null
  union all
  -- Igenyles: udvozlo ajandek valasztasa, drop igenylese
  select c.igenyelve, c.partner_slug,
         case c.tipus when 'welcome' then 'ajandek' else c.tipus end,
         'igenyles', coalesce(c.kod, c.rovid_kod), null, null, true
  from public.claims c
  where c.tipus in ('welcome', 'drop')
  union all
  -- Kattintas: foglalasi link, kod masolasa
  select k.ido, k.partner_slug, 'kattintas', k.gomb, null, null, null, null
  from public.kattintasok k;
revoke all on public.meres_naplo from public, anon, authenticated;

create or replace function public.admin_meres(p_honap date)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tol timestamptz := (date_trunc('month', p_honap)::timestamp at time zone 'Europe/Budapest');
  v_ig timestamptz := ((date_trunc('month', p_honap) + interval '1 month')::timestamp at time zone 'Europe/Budapest');
begin
  if not public.admin_e() then
    return json_build_object('statusz', 'nem_admin');
  end if;
  return json_build_object(
    'statusz', 'ok',
    'napok', coalesce((
      select json_agg(json_build_object('nap', nap, 'esemeny', esemeny, 'tipus', tipus, 'db', db) order by nap, esemeny, tipus)
      from (select to_char(ido at time zone 'Europe/Budapest', 'YYYY-MM-DD') as nap, esemeny, tipus, count(*) as db
            from public.meres_naplo where ido >= v_tol and ido < v_ig group by 1, 2, 3) n
    ), '[]'::json),
    'partnerek', coalesce((
      select json_agg(json_build_object('partner', partner, 'esemeny', esemeny, 'tipus', tipus, 'db', db) order by partner, esemeny, tipus)
      from (select partner, esemeny, tipus, count(*) as db
            from public.meres_naplo where ido >= v_tol and ido < v_ig group by 1, 2, 3) p
    ), '[]'::json),
    'sorok', coalesce((
      select json_agg(json_build_object(
        'ido', to_char(ido at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'),
        'partner', partner, 'tipus', tipus, 'esemeny', esemeny, 'kod', kod,
        'letszam', letszam, 'vegosszeg', vegosszeg, 'belepve', belepve) order by ido)
      from public.meres_naplo where ido >= v_tol and ido < v_ig
    ), '[]'::json)
  );
end;
$$;
revoke execute on function public.admin_meres(date) from public, anon;
grant execute on function public.admin_meres(date) to authenticated;

-- 6. Indulasi takaritas es ellenorzes (pg_cron)
create extension if not exists pg_cron;

create table if not exists public.indulas_naplo (
  id bigint generated always as identity primary key,
  ido timestamptz not null default now(),
  lepes text not null,
  adat json
);
alter table public.indulas_naplo enable row level security;
revoke all on public.indulas_naplo from anon, authenticated;

-- 23:55: a teszt_torles.sql 1. resze (a tesztelok, koztuk a user Pixity
-- valasztasa; a 21 fiok nelkuli; az anonim teszt beváltások; a tesztelok
-- kodbank kodjai; a sorszamok; a teszt kattintasok es funnel esemenyek)
create or replace function public.indulas_takaritas()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_elotte json;
begin
  v_elotte := json_build_object(
    'osszes', (select count(*) from public.claims),
    'tesztelo', (select count(*) from public.claims c join public.profiles p on p.id = c.user_id where p.tesztelo),
    'fiok_nelkul', (select count(*) from public.claims where user_id is null and not anonim),
    'anonim', (select count(*) from public.claims where anonim),
    'nem_teszt_user', (select count(*) from public.claims c join public.profiles p on p.id = c.user_id where not p.tesztelo),
    'kattintas', (select count(*) from public.kattintasok),
    'funnel', (select count(*) from public.funnel_esemenyek)
  );
  delete from public.claims c using public.profiles p where p.id = c.user_id and p.tesztelo;
  delete from public.claims where user_id is null and not anonim;
  delete from public.claims where anonim;
  update public.code_pool k set assigned_to = null, assigned_at = null
  from public.profiles p where p.id = k.assigned_to and p.tesztelo;
  if not exists (select 1 from public.claims) then
    delete from public.bevaltas_szamlalo;
  end if;
  delete from public.kattintasok;
  delete from public.funnel_esemenyek;
  insert into public.indulas_naplo (lepes, adat)
  values ('takaritas', json_build_object('elotte', v_elotte, 'maradt_igenyles', (select count(*) from public.claims)));
  begin
    perform cron.unschedule('sq-takaritas');
  exception when others then
    null;
  end;
end;
$$;
revoke execute on function public.indulas_takaritas() from public, anon, authenticated;

-- 23:58: ellenorzo sor (elvart: Pixity 4, Balta 50% 10, Padel 20, 0 igenyles, mai szamok 0)
create or replace function public.indulas_ellenorzes()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v json;
begin
  v := json_build_object(
    'pixity_40_szabad', (select public.ajanlat_szabad(id) from public.offers where nev = 'pixity-welcome-2026-11'),
    'balta_50_szabad', (select public.ajanlat_szabad(id) from public.offers where nev = 'baltadobalas-welcome-2026-11'),
    'padel_szabad', (select public.ajanlat_szabad(id) from public.offers where nev = 'padel-king-drop-2026-11'),
    'igenylesek', (select count(*) from public.claims),
    'ma_igenyelt', (select coalesce(sum((a->>'ma_igenyelt')::integer), 0) from json_array_elements(public.kinalat()->'ajanlatok') a)
  );
  insert into public.indulas_naplo (lepes, adat)
  values ('ellenorzes', (v::jsonb || jsonb_build_object('rendben',
    (v->>'pixity_40_szabad')::int = 4 and (v->>'balta_50_szabad')::int = 10 and (v->>'padel_szabad')::int = 20
    and (v->>'igenylesek')::int = 0 and (v->>'ma_igenyelt')::int = 0))::json);
  begin
    perform cron.unschedule('sq-ellenorzes');
  exception when others then
    null;
  end;
end;
$$;
revoke execute on function public.indulas_ellenorzes() from public, anon, authenticated;

-- Az utemezes (UTC-ben: 23:55 Budapest = 22:55 UTC). Ha mar van ilyen nevu, felulirja.
select cron.schedule('sq-takaritas', '55 22 27 11 *', 'select public.indulas_takaritas()');
select cron.schedule('sq-ellenorzes', '58 22 27 11 *', 'select public.indulas_ellenorzes()');

-- 7. Ellenorzes (csak olvas)
select json_build_object(
  'eles_van_most', public.eles_van(),
  'cron_idozona', current_setting('cron.timezone', true),
  'cron_jobok', (select json_agg(json_build_object('nev', jobname, 'mikor', schedule, 'parancs', command)) from cron.job where jobname like 'sq-%'),
  'padel_igenyelheto_ig', (select to_char(drop_vege at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI') from public.offers where nev = 'padel-king-drop-2026-11'),
  'padel_kapcsolo', (select uj_bevaltas from public.partners where slug = 'padel-king-savoya'),
  'padel_foglalas_a_kinalatban', (select a->'foglalas'->>'mod' from json_array_elements(public.kinalat()->'ajanlatok') a where a->>'partner_slug' = 'padel-king-savoya'),
  'meres_sorok', (select count(*) from public.meres_naplo)
) as indulas;
