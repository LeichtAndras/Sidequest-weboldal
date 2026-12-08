-- =====================================================================
-- Drop kodok: foglalas, aztan felfedes; drop e-mailek naploja; drop tolcser.
-- 2026-12-08. ELES 2026-12-08 (korabban: MEG NEM FUTOTT). Elotte rollbackes proba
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

-- Ellenorzes (csak olvas)
select json_build_object(
  'padel', (select json_build_object('ervenyes_nap', ervenyes_nap, 'felfedes_nap', felfedes_nap,
              'feltetel_3', split_part(feltetel, E'\n', 3)) from public.offers where id = 31),
  'kodbank_szabad', public.ajanlat_szabad(31),
  'uj_tablak', json_build_array(to_regclass('public.drop_tolcser') is not null, to_regclass('public.drop_levelek') is not null),
  'anon_olvas', json_build_array(has_table_privilege('anon', 'public.drop_tolcser', 'select'),
                                 has_table_privilege('anon', 'public.drop_levelek', 'select')),
  'emlekezteto_kihagyja', position('and not c.kod_foglalva' in
      pg_get_functiondef('public.emlekezteto_kovetkezo(text, text, integer, timestamptz)'::regprocedure)) > 0,
  'token_nelkul', public.drop_levelek_kovetkezo('rossz-token')
) as padel_felfedes;
