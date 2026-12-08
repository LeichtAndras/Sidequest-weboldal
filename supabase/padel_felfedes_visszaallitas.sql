-- =====================================================================
-- VISSZAALLITAS: supabase/padel_felfedes.sql visszavonasa (csak vesz eseten).
-- 2026-12-08. NEM FUTOTT, csak keszenletben.
--
--   1. Ha mar van fel nem fedett foglalas: a kodja bekerul az igenylesbe, es
--      felfedettnek / kiadottnak szamit (a regi kliens es a regi fuggvenyek
--      igy kezelik: a kod rogton latszik). A lejarata nem valtozik.
--   2. drop_igenyles, kod_felfedese, visszaadas: a javitasok_1129.sql szerint.
--   3. ajanlat_szabad: az indulas.sql szerint.
--   4. kinalat: a 2026-12-08 elotti elo valtozat (felfedes_nap nelkul).
--   5. emlekezteto_kovetkezo: a "not c.kod_foglalva" sor ki.
--   6. Padel (31): ervenyes_nap 7, felfedes_nap ures, a feltetel 3. sora vissza.
--   7. Az uj levelezo es tolcser fuggvenyek ki (drop_levelek_kovetkezo,
--      drop_level_sikertelen); a drop_lepes marad (az uj kliens hivja, artalmatlan).
--   A tablak (drop_tolcser, drop_levelek) es az uj oszlopok MARADNAK (adat
--   nem vesz el; a regi fuggvenyek nem hasznaljak oket).
-- =====================================================================
begin;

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
commit;

-- Ellenorzes (csak olvas)
select json_build_object(
  'padel', (select json_build_object('ervenyes_nap', ervenyes_nap, 'felfedes_nap', felfedes_nap,
              'feltetel_3', split_part(feltetel, E'\n', 3)) from public.offers where id = 31),
  'fel_nem_fedett_aktiv', (select count(*) from public.claims where kod_foglalva and kod is null and visszaadva is null and lejarat > now()),
  'emlekezteto_kihagyja', position('and not c.kod_foglalva' in
      pg_get_functiondef('public.emlekezteto_kovetkezo(text, text, integer, timestamptz)'::regprocedure)) > 0
) as visszaallitas;
