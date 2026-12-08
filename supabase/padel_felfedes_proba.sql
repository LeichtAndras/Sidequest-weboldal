-- ROLLBACKES PROBA: supabase/padel_felfedes.sql + supabase/sheet_export.sql +
-- supabase/magic_rooms_szunet.sql, aztan ugyanabban a tranzakcioban
-- a supabase/padel_felfedes_visszaallitas.sql. A vegen rollback, semmi nem marad.
begin;
-- =====================================================================
-- Drop kodok: foglalas, aztan felfedes; drop e-mailek naploja; drop tolcser.
-- 2026-12-08. MEG NEM FUTOTT. Elotte rollbackes proba
-- (supabase/padel_felfedes_proba.sql), eles csak OK utan, kozvetlenul a
-- kliens push elott. Visszaallitas: supabase/padel_felfedes_visszaallitas.sql.
-- Utana a supabase/sheet_export.sql (Osszesito 22-29. sor: drop tolcser).
--
-- Csak DROP ajanlatra, egyedi (kodbanki) online koddal, es csak ahol az
-- ajanlaton be van allitva a felfedes ideje (offers.felfedes_nap). Az udvozlo
-- ajandekok (welcome_valasztas) es a kozos kodos ajanlatok (Pixity) nem
-- valtoznak.
--
--   1. offers.felfedes_nap: a felfedes utani napok (ajanlatonkent). A
--      foglalas napjai a meglevo offers.ervenyes_nap. Padel King (31): 8 + 8.
--   2. Igenyles (drop_igenyles): a kodbank lefoglal egy kodot az igenyleshez
--      (code_pool.claim_id), de az igenyles soraba a kod NEM kerul (a
--      felhasznalo a sajat sorat letolti), csak claims.kod_foglalva = true.
--      Lejarat: igenyles + ervenyes_nap, legkesobb a beváltási ablak vege.
--      Az igenyles nem beváltás (bevaltva ures).
--   3. Felfedes (kod_felfedese): a kod ekkor kerul az igenylesbe; uj lejarat:
--      felfedes + felfedes_nap, legkesobb a beváltási ablak vege.
--   4. Kodbank: a lejart vagy visszaadott, FEL NEM FEDETT igenyles kodja
--      visszamegy (senki nem latta). A felfedett kod soha nem megy vissza.
--      A szabad hely ugyanigy (ajanlat_felhasznalt valtozatlan: a lejart, fel
--      nem fedett igenyles nem szamit).
--   5. Visszaadas: fel nem fedett foglalasnal a kod vissza a bankba.
--   6. A 24 oras varakozas es az egyszerre egy aktiv kod marad.
--   7. Az altalanos emlekezteto ezekre az igenylesekre nem megy (sajat
--      drop leveleik vannak: drop_levelek_kovetkezo).
--   8. drop_tolcser: lepesenkenti szamlalo (szemelyes adat nelkul).
--   9. kinalat: a felfedes_nap is kimegy (a kliens ebbol irja a szovegeket).
--  10. Padel (31) feltetele: a 3. sor az uj idozitessel.
-- Tobbszor is lefuttathato.
-- =====================================================================

-- 1. Beallitasok es uj oszlopok
alter table public.offers add column if not exists felfedes_nap integer;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'offers_felfedes_nap_tartomany') then
    alter table public.offers add constraint offers_felfedes_nap_tartomany
      check (felfedes_nap is null or felfedes_nap between 1 and 30);
  end if;
end;
$$;

alter table public.claims add column if not exists kod_foglalva boolean not null default false;
alter table public.code_pool add column if not exists claim_id uuid references public.claims (id) on delete set null;
create index if not exists code_pool_claim_idx on public.code_pool (claim_id);

update public.offers
set ervenyes_nap = 8, felfedes_nap = 8
where id = 31 and partner_slug = 'padel-king-savoya' and tipus = 'drop';

-- 10. Padel feltetel 3. sora (a 2026-12-08-i szovegbol)
update public.offers
set feltetel = replace(
  feltetel,
  'Foglalásonként egy kód. A kód az igényléstől 7 napig érvényes.',
  'Foglalásonként egy kód. Igénylés után 8 napig a tiéd a hely. Felfedés után még 8 napod van felhasználni (legkésőbb jan. 17-ig).'
)
where id = 31 and feltetel like '%A kód az igényléstől 7 napig érvényes.%';

-- 8. Drop tolcser (szemelyes adat nelkul: lepes, ajanlat, ido)
create table if not exists public.drop_tolcser (
  id bigint generated always as identity primary key,
  lepes text not null check (lepes in (
    'kartya_latta', 'igenylem', 'belepes_indult', 'belepes_kesz',
    'igenyles_kesz', 'felfedve', 'foglalj_most', 'megosztas'
  )),
  ajanlat_id bigint references public.offers (id) on delete set null,
  ido timestamptz not null default now()
);
create index if not exists drop_tolcser_ido on public.drop_tolcser (ido);
alter table public.drop_tolcser enable row level security;
revoke all on public.drop_tolcser from anon, authenticated;

-- A bongeszo lepesei (a weboldal csak a sidequestbp.hu-rol kuldi)
create or replace function public.drop_lepes(p_lepes text, p_ajanlat bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_lepes in ('kartya_latta', 'igenylem', 'belepes_indult', 'belepes_kesz', 'foglalj_most', 'megosztas')
     and exists (select 1 from public.offers where id = p_ajanlat and tipus = 'drop') then
    insert into public.drop_tolcser (lepes, ajanlat_id) values (p_lepes, p_ajanlat);
  end if;
end;
$$;
revoke execute on function public.drop_lepes(text, bigint) from public;
grant execute on function public.drop_lepes(text, bigint) to anon, authenticated;

-- A szerver lepesei (igenyles kesz, felfedve): tesztelo es PROBA nelkul
create or replace function public.drop_lepes_szerver(p_lepes text, p_ajanlat bigint, p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.profiles where id = p_user and tesztelo) then
    return;
  end if;
  if exists (select 1 from public.offers where id = p_ajanlat and (coalesce(nev, '') ilike 'PROBA%' or partner_slug ilike 'proba%')) then
    return;
  end if;
  insert into public.drop_tolcser (lepes, ajanlat_id) values (p_lepes, p_ajanlat);
end;
$$;
revoke execute on function public.drop_lepes_szerver(text, bigint, uuid) from public, anon, authenticated;

-- Admin: lepesenkent az utolso 7 nap es az osszes
create or replace function public.drop_tolcser_osszesito()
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
    'lepesek', (
      select json_agg(json_build_object('lepes', l.lepes, 'het', coalesce(d.het, 0), 'ossz', coalesce(d.ossz, 0)) order by l.n)
      from unnest(array['kartya_latta', 'igenylem', 'belepes_indult', 'belepes_kesz',
                        'igenyles_kesz', 'felfedve', 'foglalj_most', 'megosztas']) with ordinality as l(lepes, n)
      left join (
        select lepes,
               count(*) filter (where ido > now() - interval '7 days')::integer as het,
               count(*)::integer as ossz
        from public.drop_tolcser group by lepes
      ) d on d.lepes = l.lepes
    )
  );
end;
$$;
revoke execute on function public.drop_tolcser_osszesito() from public, anon;
grant execute on function public.drop_tolcser_osszesito() to authenticated;

-- 4. Kodbank: a lejart / visszaadott, fel nem fedett foglalasok kodja vissza
create or replace function public.kodbank_felszabaditas(p_partner text)
returns integer
language sql
security definer
set search_path = public
as $$
  with f as (
    update public.code_pool k
    set assigned_to = null, assigned_at = null, claim_id = null
    from public.claims c
    where k.claim_id = c.id
      and k.partner_slug = p_partner
      and c.kod_foglalva and c.felfedve is null and c.kod is null
      and (c.visszaadva is not null or c.lejarat <= now())
    returning k.id
  )
  select count(*)::integer from f
$$;
revoke execute on function public.kodbank_felszabaditas(text) from public, anon, authenticated;

-- A szabad hely: az egyedi kodos ajanlatnal a felszabadithato foglalasok kodja is szabad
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
      -- Alap, helyszini vagy kozos koddal: nincs keret
      when o.tipus = 'alap' and (o.mod = 'helyszini' or o.kozos_kod is not null) then 1000000
      -- Alap, online: csak a szabad kodok szama
      when o.tipus = 'alap' then
        (select count(*) from public.code_pool k
          where k.partner_slug = o.partner_slug and k.tipus = 'normal'
            and k.assigned_at is null
            and (k.valid_until is null or k.valid_until >= (now() at time zone 'Europe/Budapest')::date))::integer
      -- Welcome es drop: keret; online partnernel egyedi kodokkal a kodok is.
      -- 2026-12-08: a lejart / visszaadott, fel nem fedett foglalas kodja is szabad.
      when o.mod = 'online_kod' and o.kozos_kod is null then
        least(
          o.keret - public.ajanlat_felhasznalt(o.id),
          (select count(*) from public.code_pool k
            where k.partner_slug = o.partner_slug and k.tipus = o.tipus
              and (k.assigned_at is null
                   or exists (select 1 from public.claims c
                              where c.id = k.claim_id and c.kod_foglalva and c.felfedve is null and c.kod is null
                                and (c.visszaadva is not null or c.lejarat <= now())))
              and (k.valid_until is null or k.valid_until >= (now() at time zone 'Europe/Budapest')::date))::integer
        )
      else o.keret - public.ajanlat_felhasznalt(o.id)
    end
  )
  from public.offers o
  where o.id = p_ajanlat
$$;
revoke execute on function public.ajanlat_szabad(bigint) from public, anon, authenticated;

-- 2. Drop igenyles (a javitasok_1129.sql valtozata + foglalas felfedes elott)
create or replace function public.drop_igenyles(p_ajanlat bigint)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_o public.offers%rowtype;
  v_partner text;
  v_kod public.code_pool%rowtype;
  v_c public.claims%rowtype;
  v_elozo public.claims%rowtype;
  v_ujra timestamptz;
  v_lejarat timestamptz;
  v_ma date := (now() at time zone 'Europe/Budapest')::date;
  -- 2026-12-08: egyedi online kod foglalassal, felfedesig rejtve
  v_foglalas boolean;
begin
  if v_uid is null then
    return json_build_object('statusz', 'nincs_belepve');
  end if;

  if not exists (select 1 from public.profiles where id = v_uid) then
    return json_build_object('statusz', 'nincs_profil');
  end if;

  -- Az ajanlat sora zarolva: a dropra erkezo igenylesek egymas utan futnak
  select * into v_o from public.offers where id = p_ajanlat and tipus = 'drop' for update;
  if not found or not v_o.aktiv then
    return json_build_object('statusz', 'nincs_ajanlat');
  end if;

  select name into v_partner from public.partners where slug = v_o.partner_slug and active;
  if v_partner is null then
    return json_build_object('statusz', 'nincs_ajanlat');
  end if;

  if not public.uj_jogosult(v_uid, v_o.partner_slug) then
    return json_build_object('statusz', 'nem_elerheto');
  end if;

  if now() < v_o.drop_kezdes then
    return json_build_object('statusz', 'meg_nem_indult');
  end if;

  if now() >= v_o.drop_vege then
    return json_build_object('statusz', 'lezarult');
  end if;

  v_foglalas := v_o.mod = 'online_kod' and v_o.kozos_kod is null and v_o.felfedes_nap is not null;

  if v_o.varakozas_ora is null then
    -- Regi drop: fiokonkent egyszer
    if exists (select 1 from public.claims where user_id = v_uid and offer_id = v_o.id) then
      return json_build_object('statusz', 'mar_igenyelted');
    end if;
  else
    -- Ismetelheto drop: egyszerre egy aktiv kod a partner osszes dropjabol;
    -- a hasznalat, a lejarat vagy a visszaadas utan varakozas (pl. 24 ora).
    select c.* into v_elozo
    from public.claims c
    join public.offers o on o.id = c.offer_id
    where c.user_id = v_uid and o.partner_slug = v_o.partner_slug and o.tipus = 'drop'
    order by c.igenyelve desc
    limit 1;
    if found then
      if v_elozo.kod is not null or v_elozo.kod_foglalva then
        -- Online kod (felfedve vagy meg foglalva): a lejaratig aktiv
        if v_elozo.visszaadva is null and v_elozo.lejarat > now() then
          return json_build_object('statusz', 'van_aktiv', 'lejarat', v_elozo.lejarat);
        end if;
        v_ujra := coalesce(v_elozo.visszaadva, v_elozo.lejarat) + make_interval(hours => v_o.varakozas_ora);
      else
        if v_elozo.visszaadva is null and v_elozo.bevaltva is null and v_elozo.lejarat > now() then
          return json_build_object('statusz', 'van_aktiv', 'lejarat', v_elozo.lejarat);
        end if;
        v_ujra := least(coalesce(v_elozo.bevaltva, v_elozo.visszaadva, v_elozo.lejarat), now())
          + make_interval(hours => v_o.varakozas_ora);
      end if;
      if now() < v_ujra then
        return json_build_object('statusz', 'varakozas', 'ujra', v_ujra);
      end if;
    end if;
  end if;

  -- A lejart / visszaadott, fel nem fedett foglalasok kodja vissza a bankba
  if v_foglalas then
    perform public.kodbank_felszabaditas(v_o.partner_slug);
  end if;

  if public.ajanlat_szabad(v_o.id) < 1 then
    return json_build_object('statusz', 'elfogyott');
  end if;

  if v_o.mod = 'online_kod' and v_o.kozos_kod is not null then
    -- Kozos kod (pl. SIDEQUEST40): igenyles utan latszik, kodbank nelkul
    v_kod.code := v_o.kozos_kod;
  elsif v_o.mod = 'online_kod' then
    select * into v_kod
    from public.code_pool
    where partner_slug = v_o.partner_slug and tipus = 'drop' and assigned_at is null
      and (valid_until is null or valid_until >= v_ma)
    order by valid_until nulls last, id
    limit 1
    for update skip locked;

    if not found then
      return json_build_object('statusz', 'elfogyott');
    end if;

    if not v_foglalas then
      update public.code_pool set assigned_to = v_uid, assigned_at = now() where id = v_kod.id;
    end if;
  end if;

  v_lejarat := case when v_o.mod = 'online_kod'
    then coalesce((v_kod.valid_until + 1)::timestamp at time zone 'Europe/Budapest',
                  now() + make_interval(days => v_o.ervenyes_nap))
    else now() + make_interval(days => v_o.ervenyes_nap) end;
  if v_foglalas then
    -- Foglalas: az igenylestol ervenyes_nap, legkesobb a kod es a beváltási ablak vege
    v_lejarat := least(now() + make_interval(days => v_o.ervenyes_nap), v_lejarat);
  end if;

  begin
    insert into public.claims (user_id, offer_id, partner_slug, tipus, szoveg, bevaltva, lejarat, kod, ismetelheto, felfedve, kod_foglalva)
    values (
      v_uid, v_o.id, v_o.partner_slug, 'drop', v_o.szoveg,
      -- Az egyedi online kod kiadasa beváltás volt; a foglalas nem az
      case when v_o.mod = 'online_kod' and not v_foglalas then now() end,
      case
        -- Ismetelheto drop: az igenylestol szamitott napok, de legkesobb a
        -- beváltási ablak vege (pl. jan. 17. 23:59:59)
        when v_o.varakozas_ora is not null then least(v_lejarat, coalesce(v_o.bevalthato_ig, v_lejarat))
        -- Regi drop: ha fix beváltási vege van (pl. dec. 20. 23:59), az a lejarat
        else coalesce(v_o.bevalthato_ig, v_lejarat)
      end,
      -- Foglalasnal a kod felfedesig nincs az igenylesben (a user a sajat sorat letolti)
      case when v_foglalas then null else v_kod.code end,
      v_o.varakozas_ora is not null,
      -- A regi online drop kod az igenyles utan rogton latszott (fel volt fedve)
      case when v_o.mod = 'online_kod' and not v_foglalas then now() end,
      v_foglalas
    )
    returning * into v_c;
  exception when unique_violation then
    return json_build_object('statusz', 'mar_igenyelted');
  end;

  if v_foglalas then
    update public.code_pool set assigned_to = v_uid, assigned_at = now(), claim_id = v_c.id where id = v_kod.id;
  end if;

  perform public.drop_lepes_szerver('igenyles_kesz', v_o.id, v_uid);

  return json_build_object(
    'statusz', 'ok',
    'id', v_c.id,
    'partner', v_partner,
    'szoveg', v_c.szoveg,
    'mod', v_o.mod,
    'kod', v_c.kod,
    'kod_foglalva', v_c.kod_foglalva,
    'lejarat', v_c.lejarat
  );
end;
$$;
revoke execute on function public.drop_igenyles(bigint) from public, anon;
grant execute on function public.drop_igenyles(bigint) to authenticated;

-- 3. Felfedes ("Mutasd a kódom")
create or replace function public.kod_felfedese(p_igenyles uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.claims%rowtype;
  v_o public.offers%rowtype;
  v_kod public.code_pool%rowtype;
begin
  if v_uid is null then
    return json_build_object('statusz', 'nincs_belepve');
  end if;
  select * into v_c from public.claims where id = p_igenyles and user_id = v_uid for update;
  if not found or (v_c.kod is null and not v_c.kod_foglalva) then
    return json_build_object('statusz', 'nincs_igenyles');
  end if;
  if v_c.visszaadva is not null then
    return json_build_object('statusz', 'mar_visszaadva');
  end if;

  if v_c.kod_foglalva and v_c.felfedve is null then
    -- Foglalas: csak a lejarat elott; a kod ekkor kerul az igenylesbe, uj lejarattal
    if v_c.lejarat <= now() then
      return json_build_object('statusz', 'lejart');
    end if;
    select * into v_o from public.offers where id = v_c.offer_id;
    select * into v_kod from public.code_pool where claim_id = v_c.id for update;
    if not found then
      return json_build_object('statusz', 'nincs_kod');
    end if;
    update public.claims
    set kod = v_kod.code,
        felfedve = now(),
        lejarat = least(
          now() + make_interval(days => coalesce(v_o.felfedes_nap, v_o.ervenyes_nap)),
          coalesce(v_o.bevalthato_ig, 'infinity'::timestamptz),
          coalesce((v_kod.valid_until + 1)::timestamp at time zone 'Europe/Budapest', 'infinity'::timestamptz)
        )
    where id = v_c.id
    returning * into v_c;
    perform public.drop_lepes_szerver('felfedve', v_c.offer_id, v_uid);
  elsif v_c.felfedve is null then
    update public.claims set felfedve = now() where id = v_c.id returning * into v_c;
  end if;
  return json_build_object('statusz', 'ok', 'kod', v_c.kod, 'felfedve', v_c.felfedve, 'lejarat', v_c.lejarat);
end;
$$;
revoke execute on function public.kod_felfedese(uuid) from public, anon;
grant execute on function public.kod_felfedese(uuid) to authenticated;

-- 5. Visszaadas (a javitasok_1129.sql valtozata + a foglalt kod vissza a bankba)
create or replace function public.visszaadas(p_igenyles uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.claims%rowtype;
  v_o public.offers%rowtype;
begin
  if v_uid is null then
    return json_build_object('statusz', 'nincs_belepve');
  end if;

  select * into v_c from public.claims where id = p_igenyles and user_id = v_uid and tipus in ('drop', 'welcome');
  if not found then
    return json_build_object('statusz', 'nincs_igenyles');
  end if;

  -- Ugyanaz a zarolasi sorrend, mint az igenylesnel: elobb a user (welcome),
  -- aztan az ajanlat, vegul az igenyles
  if v_c.tipus = 'welcome' then
    perform pg_advisory_xact_lock(hashtext('welcome|' || v_uid::text));
  end if;
  select * into v_o from public.offers where id = v_c.offer_id for update;
  select * into v_c from public.claims where id = p_igenyles for update;

  if v_c.visszaadva is not null then
    return json_build_object('statusz', 'mar_visszaadva');
  end if;
  if v_c.lejarat <= now() then
    return json_build_object('statusz', 'lejart');
  end if;
  -- Beváltott nem adhato vissza. Welcome-nal a kodbanki online kod kiadasa
  -- beváltás (bevaltva ki van toltve); a kozos online kod (Pixity) nem, az
  -- visszaadhato. Dropnal a kozos online kod visszaadhato, az egyedi
  -- (kodbanki, pl. Playtomic) nem: a user mar latta es felhasznalhatta.
  if v_c.bevaltva is not null
     and (v_c.tipus = 'welcome' or v_c.kod is null or v_o.kozos_kod is distinct from v_c.kod) then
    return json_build_object('statusz', 'mar_bevaltva');
  end if;
  -- A felfedett online kod ("Mutasd a kódom") nem adhato vissza: masolas nelkul
  -- is leolvashato, a user felhasznalhatta
  if v_c.kod is not null and v_c.felfedve is not null then
    return json_build_object('statusz', 'mar_felfedve');
  end if;

  update public.claims set visszaadva = now() where id = v_c.id;

  -- Egyedi kodbanki kod vissza a bankba (kozos kodnal nincs mit)
  if v_c.kod is not null and v_o.kozos_kod is distinct from v_c.kod then
    update public.code_pool set assigned_to = null, assigned_at = null
    where partner_slug = v_c.partner_slug and code = v_c.kod and assigned_to = v_uid;
  end if;
  -- 2026-12-08: fel nem fedett foglalas: a kodot senki nem latta, vissza a bankba
  if v_c.kod_foglalva and v_c.felfedve is null then
    update public.code_pool set assigned_to = null, assigned_at = null, claim_id = null
    where claim_id = v_c.id;
  end if;

  return json_build_object('statusz', 'ok', 'szabad', public.ajanlat_szabad(v_o.id));
end;
$$;
revoke execute on function public.visszaadas(uuid) from public, anon;
grant execute on function public.visszaadas(uuid) to authenticated;

-- Mar aktiv, felfedett igenylesek az uj szabaly szerint (2026-12-08-an 0 db):
-- lejarat = felfedes + felfedes_nap, legkesobb a beváltási ablak vege
update public.claims c
set lejarat = least(c.felfedve + make_interval(days => o.felfedes_nap), coalesce(o.bevalthato_ig, 'infinity'::timestamptz))
from public.offers o
where o.id = c.offer_id and o.tipus = 'drop' and o.felfedes_nap is not null
  and o.mod = 'online_kod' and o.kozos_kod is null
  and c.visszaadva is null and c.lejarat > now() and c.felfedve is not null and c.kod is not null;

-- 7. Az altalanos emlekezteto ne menjen a foglalasos drop igenylesekre (sajat leveleik vannak)
do $$
declare
  v_def text := pg_get_functiondef('public.emlekezteto_kovetkezo(text, text, integer, timestamptz)'::regprocedure);
  v_regi text := '      and not exists (select 1 from public.emlekeztetok e where e.igenyles_id = c.id)';
  v_uj text := '      -- 2026-12-08: a foglalasos drop igenylesnek sajat levelei vannak (drop_levelek_kovetkezo)
      and not c.kod_foglalva
      and not exists (select 1 from public.emlekeztetok e where e.igenyles_id = c.id)';
begin
  if position('and not c.kod_foglalva' in v_def) > 0 then
    return;
  end if;
  if position(v_regi in v_def) = 0 then
    raise exception 'emlekezteto_kovetkezo: a csere helye nem talalhato';
  end if;
  execute replace(v_def, v_regi, v_uj);
end;
$$;

-- Drop levelek naploja: igenylesenkent es fajtankent egy level
create table if not exists public.drop_levelek (
  igenyles_id uuid not null references public.claims (id) on delete cascade,
  fajta text not null check (fajta in ('igenyles', 'nap2', 'foglalas_lejar', 'felfedes', 'kod_lejar')),
  kuldve timestamptz not null default now(),
  primary key (igenyles_id, fajta)
);
alter table public.drop_levelek enable row level security;
revoke all on public.drop_levelek from public, anon, authenticated;

-- A kikuldendo drop levelek (az Apps Script percenkent hivja), egyben naplozva.
--   igenyles:       igenyles utan azonnal (24 oran belul), ha meg nincs felfedve
--   nap2:           fel nem fedett, az igenyles utan 2 nappal ("Megvan már az időpont?")
--   foglalas_lejar: fel nem fedett, 2 nappal a foglalas lejarta elott
--   felfedes:       felfedeskor azonnal (24 oran belul), a koddal
--   kod_lejar:      felfedett, 2 nappal a kod lejarta elott
-- Emlekeztetok csak 8 es 22 ora kozott; igenylesenkent egyszerre egy level.
-- Visszaadott, beváltott vagy lejart igenylesre nem megy semmi.
create or replace function public.drop_levelek_kovetkezo(
  p_token text,
  p_teszt_email text default null,
  p_max integer default 50,
  p_most timestamptz default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_most timestamptz := coalesce(p_most, now());
  v_ora integer := extract(hour from v_most at time zone 'Europe/Budapest')::int;
  v_nappal boolean := v_ora >= 8 and v_ora < 22;
  v_lista json;
begin
  if not public.emlekezteto_token_ervenyes(p_token) then
    return json_build_object('hiba', 'nincs_jogosultsag');
  end if;

  with alap as (
    select c.id, c.igenyelve, c.lejarat, c.felfedve, c.kod, c.offer_id,
           u.email, p.first_name, pr.name as partner, o.szoveg, o.foglalas->>'url' as foglalas_url,
           o.ervenyes_nap, o.felfedes_nap, o.bevalthato_ig
    from public.claims c
    join public.offers o on o.id = c.offer_id
    join public.profiles p on p.id = c.user_id
    join auth.users u on u.id = c.user_id
    join public.partners pr on pr.slug = c.partner_slug
    where c.tipus = 'drop' and c.kod_foglalva
      and c.visszaadva is null and c.bevaltva is null
      and c.lejarat > v_most
      and u.email is not null
      and case
            when p_teszt_email is null
              then not p.tesztelo and coalesce(o.nev, '') not ilike 'PROBA%' and c.partner_slug not ilike 'proba%'
            else lower(u.email) = lower(btrim(p_teszt_email))
          end
  ),
  jeloltek as (
    select a.*, f.fajta, f.esedekes, f.sorrend
    from alap a
    cross join lateral (values
      ('igenyles', a.igenyelve, 1, a.felfedve is null and v_most < a.igenyelve + interval '24 hours'),
      ('felfedes', a.felfedve, 2, a.felfedve is not null and v_most < a.felfedve + interval '24 hours'),
      ('foglalas_lejar', a.lejarat - interval '48 hours', 3,
         a.felfedve is null and v_nappal and a.lejarat - v_most >= interval '12 hours'),
      ('nap2', a.igenyelve + interval '48 hours', 4,
         a.felfedve is null and v_nappal and a.lejarat - v_most >= interval '12 hours'),
      ('kod_lejar', a.lejarat - interval '48 hours', 5,
         a.felfedve is not null and v_nappal and a.lejarat - v_most >= interval '12 hours')
    ) as f(fajta, esedekes, sorrend, mehet)
    where f.mehet and f.esedekes is not null and v_most >= f.esedekes
      and not exists (select 1 from public.drop_levelek d where d.igenyles_id = a.id and d.fajta = f.fajta)
  ),
  -- Igenylesenkent egyszerre egy level (a legfontosabb)
  egy as (
    select distinct on (id) * from jeloltek order by id, sorrend
  ),
  kivalasztott as (
    select * from egy order by esedekes limit greatest(0, least(coalesce(p_max, 50), 90))
  ),
  naplozott as (
    insert into public.drop_levelek (igenyles_id, fajta, kuldve)
    select id, fajta, v_most from kivalasztott
    on conflict (igenyles_id, fajta) do nothing
    returning igenyles_id, fajta
  )
  select coalesce(json_agg(json_build_object(
           'igenyles', k.id,
           'fajta', k.fajta,
           'email', k.email,
           'keresztnev', k.first_name,
           'partner', k.partner,
           'ajanlat', k.szoveg,
           -- A kod csak felfedes utan
           'kod', case when k.felfedve is not null then k.kod end,
           'lejarat', public.emlekezteto_ido(k.lejarat),
           'lejarat_iso', k.lejarat,
           'felfedes_nap', k.felfedes_nap,
           'foglalas_url', k.foglalas_url,
           'link', 'https://sidequestbp.hu/fiokom/#kod-' || k.id
         ) order by k.esedekes), '[]'::json)
  into v_lista
  from kivalasztott k
  join naplozott n on n.igenyles_id = k.id and n.fajta = k.fajta;

  return json_build_object('nappal', v_nappal, 'lista', v_lista);
end;
$$;
revoke execute on function public.drop_levelek_kovetkezo(text, text, integer, timestamptz) from public;
grant execute on function public.drop_levelek_kovetkezo(text, text, integer, timestamptz) to anon;

-- Sikertelen kuldes: a naplo vissza (kovetkezo futaskor ujra megy)
create or replace function public.drop_level_sikertelen(p_token text, p_igenyles uuid, p_fajta text)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.emlekezteto_token_ervenyes(p_token) then
    return json_build_object('hiba', 'nincs_jogosultsag');
  end if;
  delete from public.drop_levelek where igenyles_id = p_igenyles and fajta = p_fajta;
  return json_build_object('statusz', 'ok');
end;
$$;
revoke execute on function public.drop_level_sikertelen(text, uuid, text) from public;
grant execute on function public.drop_level_sikertelen(text, uuid, text) to anon;

-- 9. kinalat: a felfedes_nap is (az elo 2026-12-08-i valtozat + egy mezo)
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
          'szoveg', public.ajanlat_napi_szoveg(o, (now() at time zone 'Europe/Budapest')::date),
          'jelveny', public.ajanlat_napi_jelveny(o, (now() at time zone 'Europe/Budapest')::date),
          'akcio_ig', case when public.ajanlat_akcio_el(o, (now() at time zone 'Europe/Budapest')::date) then o.akcio_ig end,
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
          'felfedes_nap', o.felfedes_nap,
          'drop_kezdes', o.drop_kezdes,
          'drop_vege', o.drop_vege,
          'varakozas_ora', o.varakozas_ora,
          'foglalas', o.foglalas,
          'ma_igenyelt', (select count(*)::integer from public.claims c
                           where c.offer_id = o.id and c.visszaadva is null
                             and (c.igenyelve at time zone 'Europe/Budapest')::date = (now() at time zone 'Europe/Budapest')::date),
          'utolso_igenyles', case when o.tipus = 'drop' then (select max(c.igenyelve) from public.claims c where c.offer_id = o.id) end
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
$$;
revoke execute on function public.kinalat() from public;
grant execute on function public.kinalat() to anon, authenticated;

notify pgrst, 'reload schema';


-- ===== supabase/sheet_export.sql =====
-- =====================================================================
-- Supabase -> Google Sheets export (csak olvas). 2026-11-28.
--
-- A Sheet ("SideQuest bevaltasok") Apps Scriptje (scripts/sheet/WebExport.gs)
-- orankent meghivja a sheet_export(p_token) fuggvenyt az anon kulccsal es
-- egy kulon export tokennel. Service key sehol nincs.
--
--   1. export_tokenek: a tokenek SHA-256 hash-e (maga a token sehol nincs
--      tarolva). RLS, senki nem olvashatja kivulrol.
--   2. export_token_uj(nev): uj token, CSAK az SQL szerkesztobol futtathato.
--      A tokent egyszer mutatja meg; azt kell a Script Properties-be irni.
--      Visszavonas: delete from public.export_tokenek where nev = '...';
--   3. sheet_export(p_token): ervenyes tokennel egy JSON a 6 ful soraival.
--      Csak olvas (stable). Tesztelok es PROBA ajanlatok / partnerek nelkul,
--      e-mail es nev nelkul, budapesti idovel.
--
-- Tobbszor is lefuttathato.
--
-- 2026-11-29: "Online kód kiadva" a felfedest is szamolja (claims.felfedve,
-- supabase/javitasok_1129.sql), es a funnel "Regisztráció kész" sora csak a
-- funnel meres indulasa utani regisztraciokat (nem lehet 100% folott).
-- Kesobb (emlekezteto): Beváltások ket uj oszlop a vegen (Felfedve,
-- Emlékeztető kiküldve), uj kulcs: emlekeztetok; lezart dropnal nincs keszlet.
-- 2026-12-01: a kezi kampanyok (egyszeri_kuldesek) is latszanak; a
-- supabase/egyszeri_kuldes.sql UTAN kell futtatni.
-- 2026-12-02: Osszesito 20. sor: kozos kod lejarat figyelmeztetes; a
-- supabase/pixity_lejarat.sql UTAN kell futtatni.
-- 2026-12-08: Osszesito 22-29. sor: drop tolcser; a supabase/padel_felfedes.sql
-- UTAN kell futtatni.
-- 2026-12-07: Osszesito 21. sor: Megosztás (kattintasok gomb = 'megosztas'); a
-- supabase/foglalas_megosztas.sql UTAN kell futtatni.
-- A supabase/emlekezteto.sql UTAN kell futtatni (az emlekeztetok tabla miatt).
-- 2026-11-30: uj kulcs osztalykeresek (ful: Osztálykérések); a supabase/
-- osztalyprogram.sql UTAN kell futtatni.
-- =====================================================================

-- 1. Tokenek (csak hash)
create table if not exists public.export_tokenek (
  id bigint generated always as identity primary key,
  nev text not null unique,
  token_hash text not null unique,
  letrehozva timestamptz not null default now()
);
alter table public.export_tokenek enable row level security;
revoke all on public.export_tokenek from public, anon, authenticated;

-- 2. Uj token (csak az SQL szerkesztobol: anon / authenticated nem hivhatja)
create or replace function public.export_token_uj(p_nev text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
begin
  delete from public.export_tokenek where nev = p_nev;
  insert into public.export_tokenek (nev, token_hash)
  values (p_nev, encode(sha256(convert_to(v_token, 'UTF8')), 'hex'));
  return v_token;
end;
$$;
revoke execute on function public.export_token_uj(text) from public, anon, authenticated;

-- 3. Az export
create or replace function public.sheet_export(p_token text)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ma date := (now() at time zone 'Europe/Budapest')::date;
  v_eredmeny json;
begin
  if p_token is null or not exists (
    select 1 from public.export_tokenek
    where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
  ) then
    return json_build_object('hiba', 'nincs_jogosultsag');
  end if;

  with
  tesztelo as (select id from public.profiles where tesztelo),
  partner as (select slug, name from public.partners where slug not ilike 'proba%'),
  -- Igenylesek: tesztelok es PROBA nelkul, allapottal es budapesti napokkal
  c as (
    select
      c.*,
      pr.name as partner_nev,
      coalesce(o.mod, p.mode) as mod,
      case
        when c.visszaadva is not null then 'visszaadva'
        when c.bevaltva is not null then 'beváltva'
        when c.lejarat is not null and c.lejarat < now() then 'lejárt'
        else 'igényelve'
      end as allapot,
      (c.igenyelve at time zone 'Europe/Budapest')::date as ig_nap,
      (c.bevaltva at time zone 'Europe/Budapest')::date as bev_nap,
      (c.lejarat at time zone 'Europe/Budapest')::date as lej_nap,
      (c.visszaadva at time zone 'Europe/Budapest')::date as vissza_nap
    from public.claims c
    join partner pr on pr.slug = c.partner_slug
    left join public.offers o on o.id = c.offer_id
    left join public.partners p on p.slug = c.partner_slug
    where (c.user_id is null or c.user_id not in (select id from tesztelo))
      and coalesce(o.nev, '') not ilike 'PROBA%'
  ),
  -- Esemenyek egy oszlopban: (nap, mutato) az osszesitohoz
  esemeny as (
    select (p.created_at at time zone 'Europe/Budapest')::date as nap, 'reg' as m
      from public.profiles p where not p.tesztelo
    union all select bev_nap, 'alap_pult' from c where tipus = 'alap' and mod = 'helyszini' and bevaltva is not null and visszaadva is null
    union all select ig_nap, 'online' from c where tipus = 'alap' and mod = 'online_kod' and kod is not null and visszaadva is null
    -- Online kod kiadva: az ajandek / drop kodjanak felfedese ("Mutasd a kódom")
    union all select (felfedve at time zone 'Europe/Budapest')::date, 'online' from c
      where tipus in ('welcome', 'drop') and kod is not null and felfedve is not null
    union all select ig_nap, 'udv_val' from c where tipus = 'welcome'
    union all select bev_nap, 'udv_bev' from c where tipus = 'welcome' and bevaltva is not null and visszaadva is null
    union all select ig_nap, 'drop_ig' from c where tipus = 'drop'
    union all select bev_nap, 'drop_bev' from c where tipus = 'drop' and bevaltva is not null and visszaadva is null
    union all select lej_nap, 'lejart' from c where allapot = 'lejárt'
    union all select vissza_nap, 'vissza' from c where allapot = 'visszaadva'
    union all select (k.ido at time zone 'Europe/Budapest')::date, 'katt_' || k.gomb
      from public.kattintasok k join partner pr on pr.slug = k.partner_slug
    union all select (f.ido at time zone 'Europe/Budapest')::date, 'f_' || f.esemeny
      from public.funnel_esemenyek f where f.esemeny in ('popup_shown', 'registration_started')
    -- 2026-12-08: drop tolcser (supabase/padel_felfedes.sql)
    union all select (d.ido at time zone 'Europe/Budapest')::date, 'd_' || d.lepes
      from public.drop_tolcser d
    -- A funnel "kesz" lepese: csak a funnel meres indulasa (az elso esemeny) utani
    -- regisztraciok, kulonben a szazalek tobb lehet 100-nal (a tabla ujraindult)
    union all select (p.created_at at time zone 'Europe/Budapest')::date, 'reg_funnel'
      from public.profiles p
      where not p.tesztelo and p.created_at >= (select min(ido) from public.funnel_esemenyek)
  ),
  idoszak as (
    select m,
      count(*) filter (where nap = v_ma) as ma,
      count(*) filter (where nap > v_ma - 7) as het,
      count(*) filter (where nap >= date_trunc('month', v_ma)::date) as honap,
      count(*) as ossz
    from esemeny group by m
  ),
  ertek as (
    select s.m, coalesce(i.ma, 0) as ma, coalesce(i.het, 0) as het, coalesce(i.honap, 0) as honap, coalesce(i.ossz, 0) as ossz
    from unnest(array['reg','alap_pult','online','udv_val','udv_bev','drop_ig','drop_bev','lejart','vissza',
                      'katt_foglalas','katt_masolas','f_popup_shown','f_registration_started','reg_funnel',
                      'katt_megosztas',
                      'd_kartya_latta','d_igenylem','d_belepes_indult','d_belepes_kesz',
                      'd_igenyles_kesz','d_felfedve','d_foglalj_most','d_megosztas']) as s(m)
    left join idoszak i on i.m = s.m
  ),
  felirat (sorrend, m, nev) as (values
    (1, 'reg', 'Regisztrációk'),
    (2, 'alap_pult', 'Alap beváltás (pult)'),
    (3, 'online', 'Online kód kiadva'),
    (4, 'udv_val', 'Üdvözlő ajándék választva'),
    (5, 'udv_bev', 'Üdvözlő ajándék beváltva'),
    (6, 'drop_ig', 'Drop igényelve'),
    (7, 'drop_bev', 'Drop beváltva'),
    (8, 'lejart', 'Lejárt'),
    (9, 'vissza', 'Visszaadva'),
    (10, 'katt_foglalas', 'Foglalás link kattintás'),
    (11, 'katt_masolas', 'Kódmásolás kattintás'),
    (12, 'f_popup_shown', 'Popup megjelent'),
    (13, 'f_registration_started', 'Regisztráció elkezdve'),
    (14, 'reg_funnel', 'Regisztráció kész'),
    -- 2026-12-07: "Küldd el a haverodnak" sikeres megosztas (a 20. sor utan, a vegen)
    (21, 'katt_megosztas', 'Megosztás'),
    -- 2026-12-08: drop tolcser, lepesenkent (a vegen)
    (22, 'd_kartya_latta', 'Drop: kártya látta'),
    (23, 'd_igenylem', 'Drop: Igénylem koppintás'),
    (24, 'd_belepes_indult', 'Drop: belépés elkezdve'),
    (25, 'd_belepes_kesz', 'Drop: belépés kész'),
    (26, 'd_igenyles_kesz', 'Drop: igénylés kész'),
    (27, 'd_felfedve', 'Drop: kód felfedve'),
    (28, 'd_foglalj_most', 'Drop: Foglalj most'),
    (29, 'd_megosztas', 'Drop: megosztás')
  ),
  pct as (
    -- Konverzio szazalekban, idoszakonkent: a = szamlalo, b = nevezo
    select x.nev, x.sorrend,
      round(100.0 * a.ma / nullif(b.ma, 0), 1) as ma,
      round(100.0 * a.het / nullif(b.het, 0), 1) as het,
      round(100.0 * a.honap / nullif(b.honap, 0), 1) as honap,
      round(100.0 * a.ossz / nullif(b.ossz, 0), 1) as ossz
    from (values
      (15, 'Popup → elkezdte %', 'f_registration_started', 'f_popup_shown'),
      (16, 'Elkezdte → kész %', 'reg_funnel', 'f_registration_started'),
      (17, 'Popup → kész %', 'reg_funnel', 'f_popup_shown')
    ) as x(sorrend, nev, szamlalo, nevezo)
    join ertek a on a.m = x.szamlalo
    join ertek b on b.m = x.nevezo
  ),
  -- Welcome igenyles felhasznalonkent (a legutolso)
  welcome as (
    select distinct on (user_id) user_id, partner_nev, allapot
    from c where tipus = 'welcome' and user_id is not null
    order by user_id, igenyelve desc
  )
  select json_build_object(
    'frissitve', to_char(now() at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'),

    'osszesito', (
      select json_agg(sor order by sorrend) from (
        select f.sorrend, json_build_array(f.nev, e.ma, e.het, e.honap, e.ossz) as sor
        from felirat f join ertek e on e.m = f.m
        union all
        select sorrend, json_build_array(nev, ma, het, honap, ossz) from pct
        union all
        select 18, json_build_array('Heti tippek feliratkozók (összesen)', null, null, null,
          (select count(*) from public.profiles where marketing_opt_in and not tesztelo))
        union all
        select 19, json_build_array('Drop értesítőt kér (összesen)', null, null, null,
          (select count(*) from public.profiles where drop_notify and not tesztelo))
        union all
        -- 2026-12-02: kozos kodos igenyles a partner hataridejenel korabban jarna le,
        -- vagy kozos kodos ajandek / drop partnerhatarido nelkul. 0 = rendben.
        select 20, json_build_array('FIGYELMEZTETÉS: közös kód lejárata (0 = rendben)', null, null, null,
          public.kozos_kod_hibak_szama())
      ) x
    ),

    'regisztraciok', (
      select coalesce(json_agg(json_build_array(
        'U-' || upper(substr(md5(p.id::text), 1, 6)),
        to_char(p.created_at at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'),
        case when p.marketing_opt_in then 'igen' else 'nem' end,
        case when p.drop_notify then 'igen' else 'nem' end,
        coalesce(w.partner_nev, ''),
        coalesce(w.allapot, ''),
        (select count(*) from c where c.user_id = p.id and c.bevaltva is not null and c.visszaadva is null)
      ) order by p.created_at desc), '[]'::json)
      from public.profiles p
      left join welcome w on w.user_id = p.id
      where not p.tesztelo
    ),

    'bevaltasok', (
      select coalesce(json_agg(json_build_array(
        to_char(igenyelve at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'),
        coalesce(to_char(bevaltva at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'), ''),
        partner_nev,
        case tipus when 'welcome' then 'üdvözlő' else tipus end,
        case mod when 'helyszini' then 'helyszíni' when 'online_kod' then 'online kód' else coalesce(mod, '') end,
        coalesce(rovid_kod, ''),
        allapot,
        coalesce(to_char(lejarat at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'), ''),
        letszam,
        vegosszeg,
        case when user_id is null then 'nem' else 'igen' end,
        -- Uj oszlopok a vegen (2026-11-29): online kod felfedese, emlekezteto
        coalesce(to_char(felfedve at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'), ''),
        -- 2026-12-01: a kezi kampanyok (egyszeri_kuldesek) is; tobb kuldesnel a legutolso
        coalesce((select to_char(max(k.kuldve) at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI')
                  from (select em.kuldve from public.emlekeztetok em where em.igenyles_id = c.id and not em.teszt
                        union all
                        select x.kuldve from public.egyszeri_kuldesek x where x.igenyles_id = c.id) k), '')
      ) order by igenyelve desc), '[]'::json)
      from c
    ),

    'ajanlatok', (
      select coalesce(json_agg(json_build_array(
        o.szoveg,
        pr.name,
        case o.tipus when 'welcome' then 'üdvözlő' else o.tipus end,
        case when o.aktiv then 'igen' else 'nem' end,
        coalesce(to_char(coalesce(o.igenyelheto_tol, o.drop_kezdes) at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'), ''),
        coalesce(to_char(coalesce(o.igenyelheto_ig, o.drop_vege) at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'), ''),
        o.keret,
        (select count(*) from c where c.offer_id = o.id),
        (select count(*) from c where c.offer_id = o.id and c.allapot = 'beváltva'),
        (select count(*) from c where c.offer_id = o.id and c.allapot = 'lejárt'),
        (select count(*) from c where c.offer_id = o.id and c.allapot = 'visszaadva'),
        -- Lezart (pl. felvaltott) dropnal nincs keszlet
        case when o.aktiv and not (o.tipus = 'drop' and o.drop_vege <= now()) then public.ajanlat_szabad(o.id) end
      ) order by o.aktiv desc, o.tipus, pr.name), '[]'::json)
      from public.offers o
      join partner pr on pr.slug = o.partner_slug
      where o.tipus in ('welcome', 'drop') and o.nev not ilike 'PROBA%'
    ),

    'kattintasok', (
      select coalesce(json_agg(json_build_array(nap, partner_nev, foglalas, masolas, foglalas + masolas)
        order by nap desc, partner_nev), '[]'::json)
      from (
        select to_char((k.ido at time zone 'Europe/Budapest')::date, 'YYYY-MM-DD') as nap, pr.name as partner_nev,
               count(*) filter (where k.gomb = 'foglalas') as foglalas,
               count(*) filter (where k.gomb = 'masolas') as masolas
        from public.kattintasok k join partner pr on pr.slug = k.partner_slug
        group by 1, 2
      ) x
    ),

    -- Emlekeztetok: naponta (a teszt kuldesek nelkul) kiment, utana beváltva / felfedve.
    -- 2026-12-01: a kezi kampanyok (egyszeri_kuldesek) kulon sorban: "YYYY-MM-DD (kézi: kampany)"
    'emlekeztetok', (
      with kuldes as (
        select em.igenyles_id, em.kuldve,
               to_char((em.kuldve at time zone 'Europe/Budapest')::date, 'YYYY-MM-DD') as nap
        from public.emlekeztetok em where not em.teszt
        union all
        select x.igenyles_id, x.kuldve,
               to_char((x.kuldve at time zone 'Europe/Budapest')::date, 'YYYY-MM-DD') || ' (kézi: ' || x.kampany || ')'
        from public.egyszeri_kuldesek x
      )
      select coalesce(json_agg(json_build_array(nap, kuldve, utana, round(100.0 * utana / nullif(kuldve, 0), 1)) order by sorrend, nap desc), '[]'::json)
      from (
        select 1 as sorrend, 'Összesen' as nap, count(*) as kuldve,
               count(*) filter (where cc.bevaltva > k.kuldve or cc.felfedve > k.kuldve) as utana
        from kuldes k join public.claims cc on cc.id = k.igenyles_id
        union all
        select 2, k.nap, count(*),
               count(*) filter (where cc.bevaltva > k.kuldve or cc.felfedve > k.kuldve)
        from kuldes k join public.claims cc on cc.id = k.igenyles_id
        group by k.nap
      ) x
    ),

    -- Osztalyprogram-keresek (/osztalyprogram/): minden mezo, legujabb elol
    'osztalykeresek', (
      select coalesce(json_agg(json_build_array(
        to_char(k.created_at at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'),
        k.iskola_osztaly, k.tanar_nev, k.email, k.telefon,
        array_to_string(k.helyek, ', '), k.letszam,
        public.osztalykeres_idopontok(k.idopontok),
        coalesce(k.megjegyzes, ''), coalesce(k.suli, ''),
        coalesce(to_char(k.email_kiment at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI'), '')
      ) order by k.created_at desc), '[]'::json)
      from public.osztalykeresek k
    ),

    'havonta', (
      select coalesce(json_agg(json_build_array(
        honap, partner_nev, alap_pult, online, udv_val, udv_bev, drop_ig, drop_bev,
        alap_pult + online + udv_bev + drop_bev, letszam, vegosszeg, foglalas, masolas
      ) order by honap desc, partner_nev), '[]'::json)
      from (
        select honap, partner_nev,
          count(*) filter (where m = 'alap_pult') as alap_pult,
          count(*) filter (where m = 'online') as online,
          count(*) filter (where m = 'udv_val') as udv_val,
          count(*) filter (where m = 'udv_bev') as udv_bev,
          count(*) filter (where m = 'drop_ig') as drop_ig,
          count(*) filter (where m = 'drop_bev') as drop_bev,
          coalesce(sum(letszam), 0) as letszam,
          coalesce(sum(vegosszeg), 0) as vegosszeg,
          count(*) filter (where m = 'katt_foglalas') as foglalas,
          count(*) filter (where m = 'katt_masolas') as masolas
        from (
          select to_char(bev_nap, 'YYYY-MM') as honap, partner_nev, 'alap_pult' as m, letszam, vegosszeg
            from c where tipus = 'alap' and mod = 'helyszini' and bevaltva is not null and visszaadva is null
          union all select to_char(ig_nap, 'YYYY-MM'), partner_nev, 'online', null, null
            from c where tipus = 'alap' and mod = 'online_kod' and kod is not null and visszaadva is null
          union all select to_char((felfedve at time zone 'Europe/Budapest')::date, 'YYYY-MM'), partner_nev, 'online', null, null
            from c where tipus in ('welcome', 'drop') and kod is not null and felfedve is not null
          union all select to_char(ig_nap, 'YYYY-MM'), partner_nev, 'udv_val', null, null from c where tipus = 'welcome'
          union all select to_char(bev_nap, 'YYYY-MM'), partner_nev, 'udv_bev', letszam, vegosszeg
            from c where tipus = 'welcome' and bevaltva is not null and visszaadva is null
          union all select to_char(ig_nap, 'YYYY-MM'), partner_nev, 'drop_ig', null, null from c where tipus = 'drop'
          union all select to_char(bev_nap, 'YYYY-MM'), partner_nev, 'drop_bev', letszam, vegosszeg
            from c where tipus = 'drop' and bevaltva is not null and visszaadva is null
          union all select to_char((k.ido at time zone 'Europe/Budapest')::date, 'YYYY-MM'), pr.name, 'katt_' || k.gomb, null, null
            from public.kattintasok k join partner pr on pr.slug = k.partner_slug
        ) e
        group by honap, partner_nev
      ) x
    )
  ) into v_eredmeny;

  return v_eredmeny;
end;
$$;
revoke execute on function public.sheet_export(text) from public;
grant execute on function public.sheet_export(text) to anon;

-- 4. Ellenorzes (csak olvas; token nelkul nem ad adatot)
select json_build_object(
  'token_tabla', to_regclass('public.export_tokenek') is not null,
  'tokenek', (select count(*) from public.export_tokenek),
  'token_nelkul', public.sheet_export('rossz-token'),
  'anon_futtathat_exportot', has_function_privilege('anon', 'public.sheet_export(text)', 'execute'),
  'anon_futtathat_tokengyartast', has_function_privilege('anon', 'public.export_token_uj(text)', 'execute')
) as sheet_export;

-- ===== supabase/magic_rooms_szunet.sql =====
-- =====================================================================
-- Magic Rooms: a mostani -25% ajanlat szunetel, 2026-12-08. MEG NEM FUTOTT.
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


-- ===================== PROBA =====================
-- Harom ideiglenes (nem tesztelo) proba felhasznalo: A felfed, B lejar
-- felfedes nelkul, C visszaadja. Kod erteket nem ir ki.
create temp table t on commit drop as
  select gen_random_uuid() as a, gen_random_uuid() as b, gen_random_uuid() as c;
create temp table e (n text primary key, v json) on commit drop;
grant select on t to authenticated;
grant insert, select on e to authenticated;
insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
select x, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'proba-' || left(x::text, 8) || '@example.com', now(), now()
from t, unnest(array[t.a, t.b, t.c]) as x;
insert into public.profiles (id, first_name, age_16_confirmed_at, privacy_accepted_at)
select x, 'Próba', now(), now() from t, unnest(array[t.a, t.b, t.c]) as x
on conflict (id) do update set first_name = excluded.first_name;

insert into e select '0_szabad_elotte', to_json(public.ajanlat_szabad(31));
insert into e select '0_tolcser_elotte', to_json((select count(*) from public.drop_tolcser));

-- A: igenyel, aztan felfed
select set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into e select 'a_igenyles', public.drop_igenyles(31);
insert into e select 'a_sor_felfedes_elott', (select json_build_object('kod_van', kod is not null, 'kod_foglalva', kod_foglalva,
    'felfedve', felfedve is not null, 'bevaltva', bevaltva is not null,
    'napok', round(extract(epoch from (lejarat - igenyelve)) / 86400, 2)) from public.claims where user_id = (select a from t));
insert into e select 'a_felfedes', (select json_build_object('statusz', v->>'statusz', 'kod_hossz', length(coalesce(v->>'kod', '')))
    from (select public.kod_felfedese((select id from public.claims where user_id = (select a from t))) as v) x);
insert into e select 'a_ujra_felfedes', (select json_build_object('statusz', v->>'statusz', 'ugyanaz_a_kod',
    v->>'kod' = (select kod from public.claims where user_id = (select a from t)))
    from (select public.kod_felfedese((select id from public.claims where user_id = (select a from t))) as v) x);
insert into e select 'a_visszaadas_felfedve', public.visszaadas((select id from public.claims where user_id = (select a from t)));
reset role;
insert into e select 'a_sor_felfedes_utan', (select json_build_object('kod_van', kod is not null,
    'napok_felfedestol', round(extract(epoch from (lejarat - felfedve)) / 86400, 2)) from public.claims where user_id = (select a from t));
insert into e select '1_szabad_a_utan', to_json(public.ajanlat_szabad(31));

-- B: igenyel, a foglalas lejar felfedes nelkul
select set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into e select 'b_igenyles', (select json_build_object('statusz', v->>'statusz', 'kod_van', v->>'kod' is not null) from (select public.drop_igenyles(31) as v) x);
reset role;
insert into e select '2_szabad_b_igenyles_utan', to_json(public.ajanlat_szabad(31));
update public.claims set lejarat = now() - interval '1 minute', igenyelve = now() - interval '8 days'
where user_id = (select b from t);
insert into e select '3_szabad_b_lejarat_utan', to_json(public.ajanlat_szabad(31));
select set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into e select 'b_felfedes_lejart', public.kod_felfedese((select id from public.claims where user_id = (select b from t)));
insert into e select 'b_ujra_igenyel_24_oran_belul', (select json_build_object('statusz', v->>'statusz') from (select public.drop_igenyles(31) as v) x);
reset role;

-- C: igenyel, visszaadja (fel nem fedve: a kod vissza a bankba)
select set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into e select 'c_igenyles', (select json_build_object('statusz', v->>'statusz') from (select public.drop_igenyles(31) as v) x);
reset role;
insert into e select '4_szabad_c_utan', to_json(public.ajanlat_szabad(31));
select set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into e select 'c_visszaadas', public.visszaadas((select id from public.claims where user_id = (select c from t)));
reset role;
insert into e select '5_szabad_c_visszaadas_utan', to_json(public.ajanlat_szabad(31));
insert into e select 'c_kod_bankban', to_json((select count(*) from public.code_pool k join public.claims cl on cl.id = k.claim_id
    where cl.user_id = (select c from t)));

-- Kodbank: B lejart foglalasanak kodja felszabadithato
insert into e select '6_felszabaditas_b', to_json(public.kodbank_felszabaditas('padel-king-savoya'));
insert into e select '7_kiadott_kodok', (select json_build_object(
    'kiadott', count(*) filter (where assigned_at is not null),
    'a_kodja_a_felfedettnel', count(*) filter (where claim_id = (select id from public.claims where user_id = (select a from t))))
    from public.code_pool where partner_slug = 'padel-king-savoya');

-- Tolcser: szerver lepesek (A igenyles + felfedes, B, C igenyles) es a bongeszo lepesei
set local role anon;
select public.drop_lepes('igenylem', 31);
select public.drop_lepes('nincs_ilyen', 31);
select public.drop_lepes('igenylem', 2);
reset role;
insert into e select '8_tolcser_uj', (select json_object_agg(lepes, db) from (select lepes, count(*) as db from public.drop_tolcser
    where id > (select max(id) - 10 from public.drop_tolcser) and ido >= now() - interval '1 minute' group by lepes) x);
insert into e select '8_tolcser_admin_nelkul', public.drop_tolcser_osszesito();

-- Drop levelek: ideiglenes emlekezteto token (a tranzakcioban; a valodi token a rollbackkel visszaall)
update public.export_tokenek set token_hash = encode(sha256(convert_to('proba-token-1208', 'UTF8')), 'hex') where nev = 'emlekezteto';
-- C foglalasa ujra aktiv (ma 10:00-hoz kepest 2 napja foglalt, 6 nap van hatra), uj koddal
update public.claims set visszaadva = null, lejarat = (date_trunc('day', now() at time zone 'Europe/Budapest') at time zone 'Europe/Budapest' + interval '10 hours') + interval '6 days', igenyelve = (date_trunc('day', now() at time zone 'Europe/Budapest') at time zone 'Europe/Budapest' + interval '10 hours') - interval '2 days 1 hour'
where user_id = (select c from t);
update public.code_pool set assigned_to = (select c from t), assigned_at = now(),
       claim_id = (select id from public.claims where user_id = (select c from t))
where id = (select min(id) from public.code_pool where partner_slug = 'padel-king-savoya' and assigned_at is null);
-- C: 2 napja foglalt, nincs felfedve -> "igenyles" mar nem (24 oran tul), a "nap2" igen (nappal)
insert into e select '9_levelek_c_nappal', (select json_agg(json_build_object('fajta', x->>'fajta', 'kod', x->>'kod'))
    from json_array_elements(public.drop_levelek_kovetkezo('proba-token-1208',
      (select 'proba-' || left(c::text, 8) || '@example.com' from t), 50,
      date_trunc('day', now() at time zone 'Europe/Budapest') at time zone 'Europe/Budapest' + interval '10 hours')->'lista') x);
insert into e select '9_levelek_c_ujra', to_json((select json_array_length(public.drop_levelek_kovetkezo('proba-token-1208',
      (select 'proba-' || left(c::text, 8) || '@example.com' from t), 50,
      date_trunc('day', now() at time zone 'Europe/Budapest') at time zone 'Europe/Budapest' + interval '10 hours')->'lista')));
-- A: felfedve most -> "felfedes" level a koddal (ejjel is)
insert into e select '9_levelek_a_ejjel', (select json_agg(json_build_object('fajta', x->>'fajta', 'kod_van', x->>'kod' is not null))
    from json_array_elements(public.drop_levelek_kovetkezo('proba-token-1208',
      (select 'proba-' || left(a::text, 8) || '@example.com' from t), 50, now())->'lista') x);
insert into e select '9_levelek_rossz_token', public.drop_levelek_kovetkezo('rossz');
-- Az altalanos emlekezteto a foglalasos igenylest kihagyja
insert into e select '9_altalanos_emlekezteto_c', to_json((select json_array_length(public.emlekezteto_kovetkezo('proba-token-1208',
      (select 'proba-' || left(c::text, 8) || '@example.com' from t), 50, (date_trunc('day', now() at time zone 'Europe/Budapest') at time zone 'Europe/Budapest' + interval '10 hours') + interval '4 days')->'lista')));

-- kinalat es a tobbi ajanlat
insert into e select '10_kinalat_padel', (select json_build_object('ervenyes_nap', a->>'ervenyes_nap', 'felfedes_nap', a->>'felfedes_nap', 'szabad', a->>'szabad')
    from json_array_elements(public.kinalat()->'ajanlatok') a where (a->>'id')::int = 31);
insert into e select '10_mas_ajanlat_felfedes_nap', to_json((select count(*) from public.offers where id <> 31 and felfedes_nap is not null));
insert into e select '10_feltetel_3', to_json((select split_part(feltetel, E'\n', 3) from public.offers where id = 31));
insert into e select '10_emlekezteto_csere', to_json(position('and not c.kod_foglalva' in
      pg_get_functiondef('public.emlekezteto_kovetkezo(text, text, integer, timestamptz)'::regprocedure)) > 0);

insert into e select '10_magic_rooms', (select json_build_object(
  'aktiv_ajanlat', (select count(*) from public.offers where partner_slug = 'magic-rooms' and aktiv),
  'partner_aktiv', (select active from public.partners where slug = 'magic-rooms'),
  'regi_igenylesek', (select count(*) from public.claims where partner_slug = 'magic-rooms'),
  'regi_kattintasok', (select count(*) from public.kattintasok where partner_slug = 'magic-rooms'),
  'kinalatban', (select count(*) from json_array_elements(public.kinalat()->'ajanlatok') a where a->>'partner_slug' = 'magic-rooms')));

-- Sheet Osszesito (a token kulon utasitasban)
create temp table tok on commit drop as select public.export_token_uj('proba-felfedes-1208') as token;
create temp table proba_export on commit drop as select public.sheet_export((select token from tok)) as v;
insert into e select '10_sheet_sorok_szama', to_json((select json_array_length(v->'osszesito') from proba_export));
insert into e select '10_sheet_drop_sorok', (select json_agg(r) from proba_export, json_array_elements(v->'osszesito') r where r->>0 like 'Drop:%');

-- ===================== A VISSZAALLITAS PROBAJA (ugyanebben a tranzakcioban) =====================


-- 1. Fel nem fedett foglalasok: a kod az igenylesbe, felfedve + kiadva
update public.claims c
set kod = k.code, felfedve = now(), bevaltva = coalesce(c.bevaltva, now())
from public.code_pool k
where k.claim_id = c.id and c.kod_foglalva and c.kod is null
  and c.visszaadva is null and c.lejarat > now();

-- 2. Regi fuggvenyek (javitasok_1129.sql)
create or replace function public.drop_igenyles(p_ajanlat bigint)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_o public.offers%rowtype;
  v_partner text;
  v_kod public.code_pool%rowtype;
  v_c public.claims%rowtype;
  v_elozo public.claims%rowtype;
  v_ujra timestamptz;
  v_lejarat timestamptz;
  v_ma date := (now() at time zone 'Europe/Budapest')::date;
begin
  if v_uid is null then
    return json_build_object('statusz', 'nincs_belepve');
  end if;

  if not exists (select 1 from public.profiles where id = v_uid) then
    return json_build_object('statusz', 'nincs_profil');
  end if;

  -- Az ajanlat sora zarolva: a dropra erkezo igenylesek egymas utan futnak
  select * into v_o from public.offers where id = p_ajanlat and tipus = 'drop' for update;
  if not found or not v_o.aktiv then
    return json_build_object('statusz', 'nincs_ajanlat');
  end if;

  select name into v_partner from public.partners where slug = v_o.partner_slug and active;
  if v_partner is null then
    return json_build_object('statusz', 'nincs_ajanlat');
  end if;

  if not public.uj_jogosult(v_uid, v_o.partner_slug) then
    return json_build_object('statusz', 'nem_elerheto');
  end if;

  if now() < v_o.drop_kezdes then
    return json_build_object('statusz', 'meg_nem_indult');
  end if;

  if now() >= v_o.drop_vege then
    return json_build_object('statusz', 'lezarult');
  end if;

  if v_o.varakozas_ora is null then
    -- Regi drop: fiokonkent egyszer
    if exists (select 1 from public.claims where user_id = v_uid and offer_id = v_o.id) then
      return json_build_object('statusz', 'mar_igenyelted');
    end if;
  else
    -- Ismetelheto drop: egyszerre egy aktiv kod a partner osszes dropjabol
    -- (pl. a regi telefonos Padel King igenyles is szamit); a hasznalat, a
    -- lejarat vagy a visszaadas utan varakozas (pl. 24 ora).
    select c.* into v_elozo
    from public.claims c
    join public.offers o on o.id = c.offer_id
    where c.user_id = v_uid and o.partner_slug = v_o.partner_slug and o.tipus = 'drop'
    order by c.igenyelve desc
    limit 1;
    if found then
      if v_elozo.kod is not null then
        -- Online kod: a kiadas nem beváltás, a kod a lejaratig aktiv
        if v_elozo.visszaadva is null and v_elozo.lejarat > now() then
          return json_build_object('statusz', 'van_aktiv', 'lejarat', v_elozo.lejarat);
        end if;
        v_ujra := coalesce(v_elozo.visszaadva, v_elozo.lejarat) + make_interval(hours => v_o.varakozas_ora);
      else
        if v_elozo.visszaadva is null and v_elozo.bevaltva is null and v_elozo.lejarat > now() then
          return json_build_object('statusz', 'van_aktiv', 'lejarat', v_elozo.lejarat);
        end if;
        v_ujra := least(coalesce(v_elozo.bevaltva, v_elozo.visszaadva, v_elozo.lejarat), now())
          + make_interval(hours => v_o.varakozas_ora);
      end if;
      if now() < v_ujra then
        return json_build_object('statusz', 'varakozas', 'ujra', v_ujra);
      end if;
    end if;
  end if;

  if public.ajanlat_szabad(v_o.id) < 1 then
    return json_build_object('statusz', 'elfogyott');
  end if;

  if v_o.mod = 'online_kod' and v_o.kozos_kod is not null then
    -- Kozos kod (pl. SIDEQUEST40): igenyles utan latszik, kodbank nelkul
    v_kod.code := v_o.kozos_kod;
  elsif v_o.mod = 'online_kod' then
    select * into v_kod
    from public.code_pool
    where partner_slug = v_o.partner_slug and tipus = 'drop' and assigned_at is null
      and (valid_until is null or valid_until >= v_ma)
    order by valid_until nulls last, id
    limit 1
    for update skip locked;

    if not found then
      return json_build_object('statusz', 'elfogyott');
    end if;

    update public.code_pool set assigned_to = v_uid, assigned_at = now() where id = v_kod.id;
  end if;

  v_lejarat := case when v_o.mod = 'online_kod'
    then coalesce((v_kod.valid_until + 1)::timestamp at time zone 'Europe/Budapest',
                  now() + make_interval(days => v_o.ervenyes_nap))
    else now() + make_interval(days => v_o.ervenyes_nap) end;

  begin
    insert into public.claims (user_id, offer_id, partner_slug, tipus, szoveg, bevaltva, lejarat, kod, ismetelheto, felfedve)
    values (
      v_uid, v_o.id, v_o.partner_slug, 'drop', v_o.szoveg,
      case when v_o.mod = 'online_kod' then now() end,
      case
        -- Ismetelheto drop: az igenylestol szamitott napok, de legkesobb a
        -- beváltási ablak vege (pl. jan. 17. 23:59:59)
        when v_o.varakozas_ora is not null then least(v_lejarat, coalesce(v_o.bevalthato_ig, v_lejarat))
        -- Regi drop: ha fix beváltási vege van (pl. dec. 20. 23:59), az a lejarat
        else coalesce(v_o.bevalthato_ig, v_lejarat)
      end,
      v_kod.code,
      v_o.varakozas_ora is not null,
      -- Az online drop kod az igenyles utan rogton latszik (Padel King): fel van fedve
      case when v_o.mod = 'online_kod' then now() end
    )
    returning * into v_c;
  exception when unique_violation then
    return json_build_object('statusz', 'mar_igenyelted');
  end;

  return json_build_object(
    'statusz', 'ok',
    'id', v_c.id,
    'partner', v_partner,
    'szoveg', v_c.szoveg,
    'mod', v_o.mod,
    'kod', v_c.kod,
    'lejarat', v_c.lejarat
  );
end;
$$;
revoke execute on function public.drop_igenyles(bigint) from public, anon;
grant execute on function public.drop_igenyles(bigint) to authenticated;

create or replace function public.kod_felfedese(p_igenyles uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.claims%rowtype;
begin
  if v_uid is null then
    return json_build_object('statusz', 'nincs_belepve');
  end if;
  select * into v_c from public.claims where id = p_igenyles and user_id = v_uid for update;
  if not found or v_c.kod is null then
    return json_build_object('statusz', 'nincs_igenyles');
  end if;
  if v_c.visszaadva is not null then
    return json_build_object('statusz', 'mar_visszaadva');
  end if;
  if v_c.felfedve is null then
    update public.claims set felfedve = now() where id = v_c.id returning * into v_c;
  end if;
  return json_build_object('statusz', 'ok', 'kod', v_c.kod, 'felfedve', v_c.felfedve);
end;
$$;
revoke execute on function public.kod_felfedese(uuid) from public, anon;
grant execute on function public.kod_felfedese(uuid) to authenticated;

create or replace function public.visszaadas(p_igenyles uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_c public.claims%rowtype;
  v_o public.offers%rowtype;
begin
  if v_uid is null then
    return json_build_object('statusz', 'nincs_belepve');
  end if;

  select * into v_c from public.claims where id = p_igenyles and user_id = v_uid and tipus in ('drop', 'welcome');
  if not found then
    return json_build_object('statusz', 'nincs_igenyles');
  end if;

  -- Ugyanaz a zarolasi sorrend, mint az igenylesnel: elobb a user (welcome),
  -- aztan az ajanlat, vegul az igenyles
  if v_c.tipus = 'welcome' then
    perform pg_advisory_xact_lock(hashtext('welcome|' || v_uid::text));
  end if;
  select * into v_o from public.offers where id = v_c.offer_id for update;
  select * into v_c from public.claims where id = p_igenyles for update;

  if v_c.visszaadva is not null then
    return json_build_object('statusz', 'mar_visszaadva');
  end if;
  if v_c.lejarat <= now() then
    return json_build_object('statusz', 'lejart');
  end if;
  -- Beváltott nem adhato vissza. Welcome-nal a kodbanki online kod kiadasa
  -- beváltás (bevaltva ki van toltve); a kozos online kod (Pixity) nem, az
  -- visszaadhato. Dropnal a kozos online kod visszaadhato, az egyedi
  -- (kodbanki, pl. Playtomic) nem: a user mar latta es felhasznalhatta.
  if v_c.bevaltva is not null
     and (v_c.tipus = 'welcome' or v_c.kod is null or v_o.kozos_kod is distinct from v_c.kod) then
    return json_build_object('statusz', 'mar_bevaltva');
  end if;
  -- A felfedett online kod ("Mutasd a kódom") nem adhato vissza: masolas nelkul
  -- is leolvashato, a user felhasznalhatta
  if v_c.kod is not null and v_c.felfedve is not null then
    return json_build_object('statusz', 'mar_felfedve');
  end if;

  update public.claims set visszaadva = now() where id = v_c.id;

  -- Egyedi kodbanki kod vissza a bankba (kozos kodnal nincs mit)
  if v_c.kod is not null and v_o.kozos_kod is distinct from v_c.kod then
    update public.code_pool set assigned_to = null, assigned_at = null
    where partner_slug = v_c.partner_slug and code = v_c.kod and assigned_to = v_uid;
  end if;

  return json_build_object('statusz', 'ok', 'szabad', public.ajanlat_szabad(v_o.id));
end;
$$;
revoke execute on function public.visszaadas(uuid) from public, anon;
grant execute on function public.visszaadas(uuid) to authenticated;

-- 3. Regi szabad hely (indulas.sql)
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
      -- Alap, helyszini vagy kozos koddal: nincs keret
      when o.tipus = 'alap' and (o.mod = 'helyszini' or o.kozos_kod is not null) then 1000000
      -- Alap, online: csak a szabad kodok szama
      when o.tipus = 'alap' then
        (select count(*) from public.code_pool k
          where k.partner_slug = o.partner_slug and k.tipus = 'normal'
            and k.assigned_at is null
            and (k.valid_until is null or k.valid_until >= (now() at time zone 'Europe/Budapest')::date))::integer
      -- Welcome es drop: keret; online partnernel egyedi kodokkal a kodok is
      when o.mod = 'online_kod' and o.kozos_kod is null then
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

-- 4. Regi kinalat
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
          'szoveg', public.ajanlat_napi_szoveg(o, (now() at time zone 'Europe/Budapest')::date),
          'jelveny', public.ajanlat_napi_jelveny(o, (now() at time zone 'Europe/Budapest')::date),
          'akcio_ig', case when public.ajanlat_akcio_el(o, (now() at time zone 'Europe/Budapest')::date) then o.akcio_ig end,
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
                             and (c.igenyelve at time zone 'Europe/Budapest')::date = (now() at time zone 'Europe/Budapest')::date),
          'utolso_igenyles', case when o.tipus = 'drop' then (select max(c.igenyelve) from public.claims c where c.offer_id = o.id) end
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
$$;
revoke execute on function public.kinalat() from public;
grant execute on function public.kinalat() to anon, authenticated;


-- 5. Az emlekezteto ujra minden igenylesre
do $$
declare
  v_def text := pg_get_functiondef('public.emlekezteto_kovetkezo(text, text, integer, timestamptz)'::regprocedure);
  v_sor text := '      -- 2026-12-08: a foglalasos drop igenylesnek sajat levelei vannak (drop_levelek_kovetkezo)
      and not c.kod_foglalva
';
begin
  if position(v_sor in v_def) > 0 then
    execute replace(v_def, v_sor, '');
  end if;
end;
$$;

-- 6. Padel (31)
update public.offers
set ervenyes_nap = 7, felfedes_nap = null,
    feltetel = replace(feltetel,
      'Foglalásonként egy kód. Igénylés után 8 napig a tiéd a hely. Felfedés után még 8 napod van felhasználni (legkésőbb jan. 17-ig).',
      'Foglalásonként egy kód. A kód az igényléstől 7 napig érvényes.')
where id = 31 and partner_slug = 'padel-king-savoya';

-- 7. Az uj levelezo fuggvenyek ki
drop function if exists public.drop_levelek_kovetkezo(text, text, integer, timestamptz);
drop function if exists public.drop_level_sikertelen(text, uuid, text);

notify pgrst, 'reload schema';

insert into e select '11_vissza_kinalat_felfedes_nap', to_json(position('felfedes_nap' in pg_get_functiondef('public.kinalat()'::regprocedure)) > 0);
insert into e select '11_vissza_emlekezteto', to_json(position('and not c.kod_foglalva' in
      pg_get_functiondef('public.emlekezteto_kovetkezo(text, text, integer, timestamptz)'::regprocedure)) > 0);
insert into e select '11_vissza_padel', (select json_build_object('ervenyes_nap', ervenyes_nap, 'felfedes_nap', felfedes_nap,
    'feltetel_3', split_part(feltetel, E'\n', 3)) from public.offers where id = 31);
insert into e select '11_vissza_c_kod_igenylesben', (select json_build_object('kod_van', kod is not null, 'felfedve', felfedve is not null)
    from public.claims where user_id = (select c from t));
insert into e select '11_vissza_levelek_fv', to_json(to_regprocedure('public.drop_levelek_kovetkezo(text, text, integer, timestamptz)') is not null);

select json_object_agg(n, v order by n) as proba from e;
rollback;
