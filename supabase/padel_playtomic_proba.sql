-- PROBA (padel_playtomic.sql): a vegen rollback, semmi nem marad.
-- A valodi kodok helyett 3 PROBA kod; ideiglenes felhasznalo (a tranzakcioban).
begin;
-- 1. Drop igenyles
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
    insert into public.claims (user_id, offer_id, partner_slug, tipus, szoveg, bevaltva, lejarat, kod, ismetelheto)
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
      v_o.varakozas_ora is not null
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

-- 2. Visszaadas: egyedi online drop kod nem adhato vissza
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

-- 3a. A feltetelek hossza: 160 -> 300 karakter (a Padel King harom sora ~220)
alter table public.offers drop constraint if exists offers_feltetel_check;
alter table public.offers add constraint offers_feltetel_check
  check (feltetel is null or (char_length(btrim(feltetel)) >= 1 and char_length(btrim(feltetel)) <= 300));

-- 3. A regi, telefonos drop igenylese lezarul (a meglevo 3 igenyles marad)
update public.offers set drop_vege = now()
where nev = 'padel-king-drop-2026-11' and drop_vege > now();

-- 4. Az uj drop: egyedi Playtomic kodok (az uj ajanlat drop_kezdes-e = a regi drop_vege)
insert into public.offers
  (nev, tipus, partner_slug, szoveg, jelveny, mod, keret, ervenyes_nap, napok,
   drop_kezdes, drop_vege, bevalthato_ig, feltetel, varakozas_ora, foglalas, aktiv)
values (
  'padel-king-drop-2026-12-playtomic',
  'drop',
  'padel-king-savoya',
  '3 000 Ft kedvezmény a pályafoglalásból',
  '25%',
  'online_kod',
  1000,
  7,
  null,
  now(),
  timestamptz '2027-01-17 23:59:59 Europe/Budapest',
  timestamptz '2027-01-17 23:59:59 Europe/Budapest',
  E'3 000 Ft kedvezmény a pályafoglalásból: a 60 perces játékra ez 25%, a 90 és 120 percesre is 3 000 Ft jár.\nHétköznap 7:00–17:00, hétvégén egész nap, január 17-ig.\nFoglalásonként egy kód. A kód az igényléstől 7 napig érvényes.',
  24,
  jsonb_build_object(
    'mod', 'kod',
    'url', 'https://playtomic.com/clubs/padel-king-savoya',
    'felirat', 'Foglalás a Playtomicon',
    'lepes', '60 perces játékra 25% (3 000 Ft), 90 és 120 percesre is 3 000 Ft. Foglalásnál a Playtomicon illeszd be a kódot.'
  ),
  true
)
on conflict (nev) do nothing;

-- PROBA kodok a valodiak helyett
insert into public.code_pool (partner_slug, code, tipus) values
  ('padel-king-savoya', 'PROBA-PK-001', 'drop'),
  ('padel-king-savoya', 'PROBA-PK-002', 'drop'),
  ('padel-king-savoya', 'PROBA-PK-003', 'drop');

-- Ideiglenes, nem tesztelo felhasznalo
insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
values ('7e57e57e-0000-4000-8000-0000000000a1', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'padel-playtomic-proba@example.invalid', now(), now());
insert into public.profiles (id, first_name, age_16_confirmed_at, privacy_accepted_at, tesztelo)
values ('7e57e57e-0000-4000-8000-0000000000a1', 'Proba', now(), now(), false);

create temp table e (n serial, eset text, vart text, kapott text) on commit drop;
create temp table v (k text primary key, j json) on commit drop;
select set_config('sq.uj', (select id::text from public.offers where nev = 'padel-king-drop-2026-12-playtomic'), true);
select set_config('sq.regi', (select id::text from public.offers where nev = 'padel-king-drop-2026-11'), true);

insert into e (eset, vart, kapott) select 'Uj drop: keszlet a kodbankbol', '3', public.ajanlat_szabad(current_setting('sq.uj')::bigint)::text;
insert into e (eset, vart, kapott) select 'Regi drop: igenylesi vege <= uj kezdes', 'true',
  ((select drop_vege from public.offers where id = current_setting('sq.regi')::bigint) <= (select drop_kezdes from public.offers where id = current_setting('sq.uj')::bigint))::text;

-- Az ideiglenes felhasznalo neveben
select set_config('request.jwt.claims', json_build_object('sub', '7e57e57e-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
insert into v select 'i1', public.drop_igenyles(current_setting('sq.uj')::bigint);
insert into e (eset, vart, kapott) select '1. igenyles', 'ok PROBA-PK-001', (select (j->>'statusz') || ' ' || coalesce(j->>'kod', '-') from v where k = 'i1');
insert into e (eset, vart, kapott) select '1. igenyles lejarata (7 nap)', '7', (select round(extract(epoch from (j->>'lejarat')::timestamptz - now()) / 86400)::int from v where k = 'i1')::text;
insert into e (eset, vart, kapott) select 'Keszlet 1 igenyles utan', '2', public.ajanlat_szabad(current_setting('sq.uj')::bigint)::text;
insert into v select 'i2', public.drop_igenyles(current_setting('sq.uj')::bigint);
insert into e (eset, vart, kapott) select '2. igenyles aktiv koddal', 'van_aktiv', (select j->>'statusz' from v where k = 'i2');
insert into v select 'vissza', public.visszaadas((select (j->>'id')::uuid from v where k = 'i1'));
insert into e (eset, vart, kapott) select 'Egyedi online kod visszaadasa', 'mar_bevaltva', (select j->>'statusz' from v where k = 'vissza');
insert into e (eset, vart, kapott) select 'Kod a bankban kiosztva marad', '1',
  (select count(*) from public.code_pool where code = 'PROBA-PK-001' and assigned_to = '7e57e57e-0000-4000-8000-0000000000a1')::text;
-- A kod lejart 1 oraja: meg 23 ora varakozas
update public.claims set lejarat = now() - interval '1 hour' where id = (select (j->>'id')::uuid from v where k = 'i1');
insert into v select 'i3', public.drop_igenyles(current_setting('sq.uj')::bigint);
insert into e (eset, vart, kapott) select 'Lejarat utan 1 oraval', 'varakozas ~23 ora',
  (select (j->>'statusz') || ' ' || round(extract(epoch from (j->>'ujra')::timestamptz - now()) / 3600)::text || ' ora' from v where k = 'i3');
-- A kod lejart 25 oraja: ujra igenyelheto, a kovetkezo kod
update public.claims set lejarat = now() - interval '25 hours' where id = (select (j->>'id')::uuid from v where k = 'i1');
insert into v select 'i4', public.drop_igenyles(current_setting('sq.uj')::bigint);
insert into e (eset, vart, kapott) select 'Lejarat utan 25 oraval', 'ok PROBA-PK-002', (select (j->>'statusz') || ' ' || coalesce(j->>'kod', '-') from v where k = 'i4');
insert into e (eset, vart, kapott) select 'Keszlet 2 igenyles utan', '1', public.ajanlat_szabad(current_setting('sq.uj')::bigint)::text;
insert into v select 'r1', public.drop_igenyles(current_setting('sq.regi')::bigint);
insert into e (eset, vart, kapott) select 'Regi (telefonos) drop igenyles', 'lezarult', (select j->>'statusz' from v where k = 'r1');

-- Egy meglevo (telefonos) igenylo neveben
select set_config('sq.regi_user', (select user_id::text from public.claims where offer_id = current_setting('sq.regi')::bigint order by igenyelve limit 1), true);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('sq.regi_user'), 'role', 'authenticated')::text, true);
insert into v select 'm1', public.drop_igenyles(current_setting('sq.uj')::bigint);
insert into e (eset, vart, kapott) select 'Meglevo igenylo: uj kod aktiv telefonos koddal', 'van_aktiv', (select j->>'statusz' from v where k = 'm1');
insert into v select 'm2', public.igenyles_bevaltas((select id from public.claims where user_id = current_setting('sq.regi_user')::uuid and offer_id = current_setting('sq.regi')::bigint order by igenyelve desc limit 1));
insert into e (eset, vart, kapott) select 'Meglevo igenyles a pultnal beváltható', 'ok helyszini', (select (j->>'statusz') || ' ' || coalesce(j->>'mod', '-') from v where k = 'm2');
insert into e (eset, vart, kapott) select 'Meglevo igenylesek erintetlenek (kod nelkul)', '3',
  (select count(*) from public.claims where offer_id = current_setting('sq.regi')::bigint and kod is null)::text;

-- A kinalat mindket ajanlatot kiadja (a regit a Fiókomnak)
insert into e (eset, vart, kapott) select 'Kinalat: regi + uj Padel drop', '2',
  (select count(*) from json_array_elements(public.kinalat()->'ajanlatok') a where a->>'partner_slug' = 'padel-king-savoya' and a->>'tipus' = 'drop')::text;
insert into e (eset, vart, kapott) select 'Kinalat: uj drop mod / foglalas', 'online_kod kod',
  (select (a->>'mod') || ' ' || (a->'foglalas'->>'mod') from json_array_elements(public.kinalat()->'ajanlatok') a where (a->>'id')::bigint = current_setting('sq.uj')::bigint);

select json_agg(json_build_object('n', n, 'eset', eset, 'vart', vart, 'kapott', kapott, 'rendben', kapott = vart or (vart like 'varakozas%' and kapott like 'varakozas 23%')) order by n) as eredmeny,
       count(*) filter (where not (kapott = vart or (vart like 'varakozas%' and kapott like 'varakozas 23%'))) as hibas
from e;

rollback;
