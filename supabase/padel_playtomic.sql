-- =====================================================================
-- Padel King Savoya: telefonos foglalas -> egyedi Playtomic kodok (2026-11-28).
-- LEFUTOTT 2026-11-28 15:08 (Budapest), a 810d953 deploy utan, elotte
-- rollbackes probaval (supabase/padel_playtomic_proba.sql, 17/17 rendben).
-- Eredmeny: regi drop (id 27) lezarva, 3 igenylese megvan; uj drop id 31,
-- 17 szabad kod.
--
--   1. drop_igenyles: az ismetelheto drop szabalya a partner OSSZES dropjara
--      (a regi telefonos igenyles is "aktiv kod"), es online kodnal a kiadas
--      nem beváltás: a kod a lejaratig aktiv, a 24 ora a lejarattol (vagy a
--      visszaadastol) szamit.
--   2. visszaadas: egyedi (kodbanki) online drop kod nem adhato vissza (mar
--      latta, a Playtomicon felhasznalhatta).
--   3. A regi telefonos drop (padel-king-drop-2026-11) igenylese most lezarul
--      (drop_vege = now()). Az ajanlat aktiv marad: a 3 meglevo igenyles a
--      Fiókomban a sajat szabalyaival (telefon, helyszini fizetes) latszik, es
--      a pultnal beváltható a lejaratig (dec. 5.). A kinalat 7 napig adja ki,
--      a kliens a nyilvanos helyeken elrejti (felvaltott drop, kinalat.ts).
--   4. Az uj drop (padel-king-drop-2026-12-playtomic): online_kod, keszlet a
--      kodbankbol (keret 1000, igy a kodbank a korlat), 7 nap ervenyes,
--      24 ora varakozas, jan. 17. 23:59:59-ig, foglalas: Playtomic.
--   5. A 17 egyedi kod a kodbankba (partner + 'drop').
--   A szoveg rovid (max 80, a szuk helyekre: Mai drop, Fiókom), a kart harom
--   sor szo szerint a feltetelben; ehhez a feltetel korlatja 160 -> 300.
-- Tobbszor is lefuttathato (az uj ajanlat es a kodok on conflict do nothing).
-- =====================================================================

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

-- 5. A 17 egyedi kod
insert into public.code_pool (partner_slug, code, tipus) values
  ('padel-king-savoya', 'SIDEQUEST52AUQC5', 'drop'),
  ('padel-king-savoya', 'SIDEQUEST5XG7FGL', 'drop'),
  ('padel-king-savoya', 'SIDEQUEST8KHTO7P', 'drop'),
  ('padel-king-savoya', 'SIDEQUESTZOSFEOG', 'drop'),
  ('padel-king-savoya', 'SIDEQUEST6KGJQFT', 'drop'),
  ('padel-king-savoya', 'SIDEQUEST6EGXTZP', 'drop'),
  ('padel-king-savoya', 'SIDEQUESTIIR64ZQ', 'drop'),
  ('padel-king-savoya', 'SIDEQUESTB1FS5NB', 'drop'),
  ('padel-king-savoya', 'SIDEQUESTMRO9G6P', 'drop'),
  ('padel-king-savoya', 'SIDEQUESTWS21Z8X', 'drop'),
  ('padel-king-savoya', 'SIDEQUESTU6D5EOJ', 'drop'),
  ('padel-king-savoya', 'SIDEQUESTXQ88WZB', 'drop'),
  ('padel-king-savoya', 'SIDEQUESTANF4DCN', 'drop'),
  ('padel-king-savoya', 'SIDEQUESTO5HKQ0D', 'drop'),
  ('padel-king-savoya', 'SIDEQUESTYZMX8RU', 'drop'),
  ('padel-king-savoya', 'SIDEQUESTCX7OKJF', 'drop'),
  ('padel-king-savoya', 'SIDEQUESTXQBS08G', 'drop')
on conflict (partner_slug, code) do nothing;

-- 6. Ellenorzes (csak olvas)
select json_build_object(
  'regi', (select json_build_object('id', id, 'drop_vege', drop_vege, 'aktiv', aktiv, 'foglalas_mod', foglalas->>'mod',
                                    'igenylesek', (select count(*) from public.claims c where c.offer_id = o.id))
           from public.offers o where nev = 'padel-king-drop-2026-11'),
  'uj', (select json_build_object('id', id, 'mod', mod, 'szabad', public.ajanlat_szabad(id), 'drop_kezdes', drop_kezdes,
                                  'drop_vege', drop_vege at time zone 'Europe/Budapest', 'foglalas', foglalas)
         from public.offers where nev = 'padel-king-drop-2026-12-playtomic'),
  'kodbank_szabad', (select count(*) from public.code_pool where partner_slug = 'padel-king-savoya' and tipus = 'drop' and assigned_at is null)
) as padel_playtomic;
