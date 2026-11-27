-- =====================================================================
-- Padel King Savoya: uj partner es egy ismetelheto drop (2026-11-27).
-- MEG NEM FUTOTT: a user OK-ja utan, elotte rollbackes probaval.
-- Tobbszor is lefuttathato. A Baltadobálás ajanlataihoz nem nyul.
--
-- Az elo oldalon (main) nincs hatasa: az nem hiv Supabase-t. Az uj
-- rendszerben a partner a partners.json "rejtett" kapcsoloja miatt csak
-- elonezetben (?uj=1 / tesztelo) latszik, a szerveren pedig a
-- partners.uj_bevaltas = false miatt csak tesztelo igenyelhet es valthat be
-- (uj_jogosult). Elesites: partners.json rejtett ki + ujBevaltas be, es
-- update public.partners set uj_bevaltas = true where slug = 'padel-king-savoya';
--
--   1. Uj oszlopok: offers.varakozas_ora (ismetelheto drop: ennyi ora
--      varakozas a hasznalat / lejarat / visszaadas utan; ures: a regi,
--      fiokonkent egyszeri drop), claims.ismetelheto.
--   2. A "fiokonkent egy drop" egyedi index az ismetelheto dropra nem
--      vonatkozik (ott: egyszerre egy aktiv kod, az ajanlat sorat zarolva).
--   3. ajanlat_felhasznalt(): ismetelheto dropnal a lejart, be nem valtott
--      kod visszakerul a keretbe. A tobbi tipus valtozatlan.
--   4. drop_igenyles(): ismetelheto dropnal egyszerre egy aktiv kod
--      (van_aktiv), utana varakozas (varakozas, 'ujra' idoponttal); a kod
--      lejarata az igenylestol 7 nap, de legkesobb a beváltási ablak vege.
--      A regi drop viselkedese valtozatlan.
--   5. kinalat(): +varakozas_ora mezo. Mas nem valtozik.
--   6. Adatok: a partner (PK elotag, uj_bevaltas = false) es a drop
--      (25%, 20 db, szombat-vasarnap, 7 nap, legkesobb jan. 15.).
--
-- A fuggvenyek az elo valtozatbol indulnak (supabase/indulas.sql; a
-- 2026-11-27-i md5 ellenorzes szerint az adatbazisban pontosan az fut).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Uj oszlopok
-- ---------------------------------------------------------------------
alter table public.offers add column if not exists varakozas_ora integer;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'offers_varakozas_ora') then
    alter table public.offers add constraint offers_varakozas_ora
      check (varakozas_ora is null or (tipus = 'drop' and varakozas_ora between 1 and 720));
  end if;
end $$;

alter table public.claims add column if not exists ismetelheto boolean not null default false;

-- ---------------------------------------------------------------------
-- 2. Egyedi index: fiokonkent egy drop, kiveve az ismetelhetot
-- ---------------------------------------------------------------------
create unique index if not exists claims_egy_drop_v2
  on public.claims (user_id, offer_id)
  where tipus = 'drop' and not ismetelheto;
drop index if exists public.claims_egy_drop;

-- ---------------------------------------------------------------------
-- 3. Felhasznalt darab
-- ---------------------------------------------------------------------
create or replace function public.ajanlat_felhasznalt(p_ajanlat bigint)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(c.id)::integer
  from public.offers o
  join public.claims c on c.offer_id = o.id
  where o.id = p_ajanlat
    and c.visszaadva is null
    and case o.tipus
      -- Ismetelheto dropnal a lejart, be nem valtott kod visszakerul a keretbe
      when 'drop' then o.varakozas_ora is null or c.bevaltva is not null or c.lejarat > now()
      when 'alap' then c.honap = public.ez_a_honap()
      else (o.keret_osszesen or c.honap = public.ez_a_honap()) and (c.bevaltva is not null or c.lejarat > now())
    end
$$;

revoke execute on function public.ajanlat_felhasznalt(bigint) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Drop igenylese
-- ---------------------------------------------------------------------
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
    -- Ismetelheto drop: egyszerre egy aktiv kod; a hasznalat, a lejarat
    -- vagy a visszaadas utan varakozas (pl. 24 ora). Az ajanlat sora zarolva
    -- van, igy ket egyideju igenyles sem csuszik at.
    select * into v_elozo
    from public.claims
    where user_id = v_uid and offer_id = v_o.id
    order by igenyelve desc
    limit 1;
    if found then
      if v_elozo.visszaadva is null and v_elozo.bevaltva is null and v_elozo.lejarat > now() then
        return json_build_object('statusz', 'van_aktiv', 'lejarat', v_elozo.lejarat);
      end if;
      v_ujra := least(coalesce(v_elozo.bevaltva, v_elozo.visszaadva, v_elozo.lejarat), now())
        + make_interval(hours => v_o.varakozas_ora);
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
        -- beváltási ablak vege (pl. jan. 15. 23:59:59)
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

-- ---------------------------------------------------------------------
-- 5. Kinalat: +varakozas_ora
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- 6. Adatok
-- ---------------------------------------------------------------------

-- A partner: pultnal beváltós, PK elotag (PK-001 ...). uj_bevaltas = false:
-- amig nincs elesitve, csak tesztelo igenyelhet es valthat be.
insert into public.partners (slug, name, mode, allowed_days, uj_bevaltas, code_prefix, active)
values ('padel-king-savoya', 'Padel King Savoya', 'helyszini', null, false, 'PK', true)
on conflict (slug) do update set
  name = excluded.name,
  mode = excluded.mode,
  code_prefix = coalesce(public.partners.code_prefix, excluded.code_prefix),
  active = true,
  updated_at = now();

-- A drop: 25% a palyafoglalasbol, 20 db, csak szombat-vasarnap valthato be.
-- A kod az igenylestol 7 napig ervenyes, de legkesobb jan. 15. 23:59:59.
-- Igenyelni jan. 10-en (vasarnap) ejfelig lehet: az utolso hetvege, utana
-- mar nem lenne olyan nap, amikor a kod beváltható. Egyszerre egy aktiv
-- kod; hasznalat vagy lejarat utan 24 ora varakozas.
insert into public.offers
  (nev, tipus, partner_slug, szoveg, jelveny, mod, keret, ervenyes_nap, napok,
   drop_kezdes, drop_vege, bevalthato_ig, feltetel, varakozas_ora)
values (
  'padel-king-drop-2026-11',
  'drop',
  'padel-king-savoya',
  '25% a pályafoglalásból',
  '25%',
  'helyszini',
  20,
  7,
  array[6, 7],
  '2026-11-27 00:00 Europe/Budapest',
  '2027-01-10 23:59:59 Europe/Budapest',
  '2027-01-15 23:59:59 Europe/Budapest',
  E'Csak hétvégi (szombat, vasárnap) foglalásra, január 15-ig.\nFoglalásonként egy kód használható.\nA kód az igényléstől 7 napig érvényes.',
  24
)
on conflict (nev) do nothing;

-- ---------------------------------------------------------------------
-- 7. Ellenorzes (csak olvas)
-- ---------------------------------------------------------------------
select json_build_object(
  'partner', (select json_build_object('nev', name, 'mod', mode, 'elotag', code_prefix, 'uj_bevaltas', uj_bevaltas, 'aktiv', active)
              from public.partners where slug = 'padel-king-savoya'),
  'drop', (select json_build_object('id', id, 'szoveg', szoveg, 'keret', keret, 'szabad', public.ajanlat_szabad(id),
                                    'napok', napok, 'varakozas_ora', varakozas_ora,
                                    'kezdes', drop_kezdes at time zone 'Europe/Budapest',
                                    'vege', drop_vege at time zone 'Europe/Budapest',
                                    'bevalthato_ig', bevalthato_ig at time zone 'Europe/Budapest')
           from public.offers where nev = 'padel-king-drop-2026-11'),
  'baltadobalas_valtozatlan', (select json_agg(json_build_object('tipus', tipus, 'szoveg', szoveg, 'szabad', public.ajanlat_szabad(id)) order by tipus)
                               from public.offers where partner_slug = 'baltadobalas' and aktiv),
  'regi_index_maradt', exists (select 1 from pg_indexes where indexname = 'claims_egy_drop'),
  'uj_index', exists (select 1 from pg_indexes where indexname = 'claims_egy_drop_v2')
) as padel_king;
