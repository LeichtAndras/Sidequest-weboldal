-- =====================================================================
-- Javitasok 2026-11-29. LEFUTOTT 2026-11-29 (elotte rollbackes proba:
-- supabase/javitasok_1129_proba.sql, 12/12 rendben). Eredmeny: Padel keret 17,
-- szabad 17; 4 meglevo online kod felfedettnek jelolve.
-- Utana a supabase/sheet_export.sql is (a felfedes es a funnel javitas).
--
--   1. Padel King Playtomic drop: keret 1000 -> 17 (a kodbank 17 kodja). A
--      maradek hely = keret - igenylesek = a ki nem adott kodok szama, mert
--      minden igenyles egy kodot visz, es a kod nem adhato vissza.
--   2. claims.felfedve: mikor nezte meg a user az online kodjat ("Mutasd a
--      kódom"). A meglevo online kodos igenylesek (a 4 Pixity ajandek) a
--      valasztaskor mar latszottak: felfedve = igenyelve.
--   3. kod_felfedese(igenyles): a sajat online kod felfedese (egyszer szamit).
--   4. drop_igenyles: az egyedi online drop kod (Padel) az igenylessel fel is
--      van fedve (rogton latszik).
--   5. visszaadas: a felfedett online kod nem adhato vissza.
-- Tobbszor is lefuttathato.
-- =====================================================================

-- 1. Padel King keret
update public.offers set keret = 17 where nev = 'padel-king-drop-2026-12-playtomic' and keret <> 17;

-- 2. Felfedes
alter table public.claims add column if not exists felfedve timestamptz;
update public.claims set felfedve = igenyelve where kod is not null and felfedve is null;

-- 3. A sajat online kod felfedese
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

-- 4. Drop igenyles (a padel_playtomic.sql valtozata + felfedve)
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

-- 5. Visszaadas: a felfedett online kod nem adhato vissza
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

-- 6. Ellenorzes (csak olvas)
select json_build_object(
  'padel', (select json_build_object('keret', keret, 'szabad', public.ajanlat_szabad(id),
             'kodbank_szabad', (select count(*) from public.code_pool k where k.partner_slug = o.partner_slug and k.tipus = 'drop' and k.assigned_at is null))
            from public.offers o where nev = 'padel-king-drop-2026-12-playtomic'),
  'felfedve_oszlop', exists (select 1 from information_schema.columns where table_name = 'claims' and column_name = 'felfedve'),
  'felfedett_online_kodok', (select count(*) from public.claims where kod is not null and felfedve is not null),
  'nem_felfedett_online_kodok', (select count(*) from public.claims where kod is not null and felfedve is null),
  'anon_felfedhet', has_function_privilege('anon', 'public.kod_felfedese(uuid)', 'execute')
) as javitasok_1129;
