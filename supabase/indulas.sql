-- =====================================================================
-- Indulas (2026. nov. 28.): a valodi partner ajanlatok es a ket udvozlo
-- ajandek (Baltadobalas 50%, Pixity 40%). Futtasd a Supabase SQL Editorban, egyben, a
-- supabase/bevaltasi_kod.sql es mai_quest.sql UTAN. Tobbszor is
-- lefuttathato.
--
--   A. Uj oszlopok (csak hozzaadas)
--   B. Fuggvenyek: uj segedfuggvenyek, a meglevok kiegeszitese (azonos
--      parameterekkel: az elo oldal hivasai valtozatlanul mukodnek), es egy
--      uj: visszaadas() ("Mégsem kell" a welcome ajandekra es a dropra)
--   C. Adatok: helykitolto welcome ajanlatok es PROBA- kodok torlese, a
--      valodi alap ajanlatok beallitasa, a ket uj welcome ajandek felvitele
-- =====================================================================

-- ---------------------------------------------------------------------
-- A. Uj oszlopok
-- ---------------------------------------------------------------------

-- Kozos online kod: mindenki ugyanazt kapja (pl. SIDEQUEST10), kodbank nelkul.
-- A kinalat() NEM adja ki, csak a beváltás / igenyles utan latszik.
alter table public.offers add column if not exists kozos_kod text
  check (kozos_kod is null or char_length(btrim(kozos_kod)) between 1 and 40);

-- Akcios idoszak (pl. Baltadobalas 25% dec. 6-ig, a het barmelyik napjan).
-- A ket datum egy-egy beallitas, mindketto beleertve; ures kezdet: mar el,
-- ures veg: nincs vege.
alter table public.offers add column if not exists akcio_szoveg text
  check (akcio_szoveg is null or char_length(btrim(akcio_szoveg)) between 1 and 80);
alter table public.offers add column if not exists akcio_jelveny text
  check (akcio_jelveny is null or char_length(akcio_jelveny) between 1 and 8);
alter table public.offers add column if not exists akcio_tol date;
alter table public.offers add column if not exists akcio_ig date;

-- Beváltási ablak az igenyelt kodra (welcome ajandeknal es dropnal): ettol ... eddig. A lejarat az
-- ablak vege; az ablak elott a pultnal meg nem valthato be.
alter table public.offers add column if not exists bevalthato_tol timestamptz;
alter table public.offers add column if not exists bevalthato_ig timestamptz;

-- Feltetel, ami az ajandek / drop kartyajan latszik (pl. "Legfeljebb 6 fő foglalásonként.")
alter table public.offers add column if not exists feltetel text
  check (feltetel is null or char_length(btrim(feltetel)) between 1 and 160);

-- Igenyelheto idoszak (welcome ajandeknal): elotte nem latszik, utana
-- "Lejárt"-kent szurke marad a listaban (nem tunik el).
alter table public.offers add column if not exists igenyelheto_tol timestamptz;
alter table public.offers add column if not exists igenyelheto_ig timestamptz;

-- A keret osszesen ertendo (pl. Pixity 4 db), nem havonta ujrainduló
alter table public.offers add column if not exists keret_osszesen boolean not null default false;

-- Visszaadott drop vagy welcome ajandek: a hely azonnal visszakerul a keretbe, de a user ugyanazt
-- a dropot nem igenyelheti ujra (a sor megmarad, az egyedi index ved)
alter table public.claims add column if not exists visszaadva timestamptz;

-- ---------------------------------------------------------------------
-- B. Fuggvenyek
-- ---------------------------------------------------------------------

-- El-e az akcio egy adott (budapesti) napon. Ures akcio_tol: mar el (nincs
-- kezdo datum, az elesito push a kapu); ures akcio_ig: nincs vege.
create or replace function public.ajanlat_akcio_el(o public.offers, p_nap date)
returns boolean
language sql
immutable
as $$
  select o.akcio_szoveg is not null
     and (o.akcio_tol is null or p_nap >= o.akcio_tol)
     and (o.akcio_ig is null or p_nap <= o.akcio_ig)
$$;

-- Az ajanlat szovege es jelvenye egy adott (budapesti) napon: az akcios
-- idoszakban az akcio, kulonben a sima. Napra kerdezheto, igy tesztelheto.
create or replace function public.ajanlat_napi_szoveg(o public.offers, p_nap date)
returns text
language sql
immutable
as $$
  select case when public.ajanlat_akcio_el(o, p_nap) then o.akcio_szoveg else o.szoveg end
$$;

create or replace function public.ajanlat_napi_jelveny(o public.offers, p_nap date)
returns text
language sql
immutable
as $$
  select case when public.ajanlat_akcio_el(o, p_nap) then o.akcio_jelveny else o.jelveny end
$$;

-- Miert nem valthato be most egy igenyles a pultnal (null: beváltható).
-- Egy helyen: visszaadva, lejart, az ablak elott van, vagy a het napja nem jo.
-- Idopontra kerdezheto, igy a datumos szabalyok tesztelhetok.
create or replace function public.bevaltas_tilto(o public.offers, c public.claims, p_most timestamptz)
returns text
language sql
immutable
as $$
  select case
    when c.visszaadva is not null then 'visszaadva'
    when c.lejarat <= p_most then 'lejart'
    when o.bevalthato_tol is not null and p_most < o.bevalthato_tol then 'meg_nem_bevalthato'
    when o.napok is not null
         and not (extract(isodow from (p_most at time zone 'Europe/Budapest'))::integer = any (o.napok))
      then 'ma_nem_ervenyes'
    else null
  end
$$;

revoke execute on function public.ajanlat_akcio_el(public.offers, date) from public, anon, authenticated;
revoke execute on function public.ajanlat_napi_szoveg(public.offers, date) from public, anon, authenticated;
revoke execute on function public.ajanlat_napi_jelveny(public.offers, date) from public, anon, authenticated;
revoke execute on function public.bevaltas_tilto(public.offers, public.claims, timestamptz) from public, anon, authenticated;

-- Felhasznalt darab: a visszaadott nem szamit bele; keret_osszesen-nel nem havonta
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
      when 'drop' then true
      when 'alap' then c.honap = public.ez_a_honap()
      else (o.keret_osszesen or c.honap = public.ez_a_honap()) and (c.bevaltva is not null or c.lejarat > now())
    end
$$;

revoke execute on function public.ajanlat_felhasznalt(bigint) from public, anon, authenticated;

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

create or replace function public.alap_bevaltas(p_ajanlat bigint)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_nev text;
  v_o public.offers%rowtype;
  v_partner text;
  v_c public.claims%rowtype;
  v_kod public.code_pool%rowtype;
  v_ma date := (now() at time zone 'Europe/Budapest')::date;
  v_nap integer := extract(isodow from (now() at time zone 'Europe/Budapest'))::integer;
  v_mai integer;
  v_mq json;
  v_mq_szazalek integer;
  v_szoveg text;
  v_jelveny text;
begin
  if v_uid is null then
    return json_build_object('statusz', 'nincs_belepve');
  end if;

  select first_name into v_nev from public.profiles where id = v_uid;
  if v_nev is null then
    return json_build_object('statusz', 'nincs_profil');
  end if;

  -- Az ajanlat sora zarolva: erre az ajanlatra egyszerre egy igenyles fut
  select * into v_o from public.offers where id = p_ajanlat and tipus = 'alap' for update;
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

  -- Mai Quest extra: ha ez a hely a mai (budapesti nap) Mai Quest, a mai
  -- kedvezmeny jar, es ez kerul az igenylesbe is. A szerver ideje szamit,
  -- nem a kartyae: ha kozben ejfel lett, mar a holnapi szabaly el.
  -- A mai kedvezmeny: az akcios idoszakban (pl. 25%) az akcio, kulonben a sima
  v_szoveg := public.ajanlat_napi_szoveg(v_o, v_ma);
  v_jelveny := public.ajanlat_napi_jelveny(v_o, v_ma);
  v_mq := public.mai_quest(v_ma);
  if v_o.mod = 'helyszini' and v_mq is not null and v_mq->>'slug' = v_o.partner_slug then
    v_mq_szazalek := (v_mq->>'szazalek')::integer;
    v_szoveg := coalesce(v_mq_szazalek || '% kedvezmény', v_szoveg) || ' · Mai Quest'
      || coalesce(' · ' || (v_mq->>'szoveg'), '');
    if v_mq_szazalek is not null then
      v_jelveny := v_mq_szazalek || '%';
    end if;
  end if;

  -- Ujranyitas: a helyszini kepernyo 5 percig el, addig ugyanazt adjuk vissza
  if v_o.mod = 'helyszini' then
    select * into v_c
    from public.claims
    where user_id = v_uid and offer_id = v_o.id and lejarat > now()
    order by igenyelve desc
    limit 1;
  end if;

  if v_c.id is null then
    if v_o.napok is not null and not (v_nap = any (v_o.napok)) then
      return json_build_object('statusz', 'ma_nem_ervenyes');
    end if;

    if v_o.napi_limit is not null then
      select count(*) into v_mai
      from public.claims
      where user_id = v_uid and partner_slug = v_o.partner_slug and tipus = 'alap'
        and (igenyelve at time zone 'Europe/Budapest')::date = v_ma;
      if v_mai >= v_o.napi_limit then
        return json_build_object('statusz', 'napi_limit');
      end if;
    end if;

    if public.ajanlat_szabad(v_o.id) < 1 then
      return json_build_object('statusz', 'elfogyott');
    end if;

    if v_o.mod = 'online_kod' and v_o.kozos_kod is not null then
      -- Kozos kod (pl. SIDEQUEST10): mindenki ugyanazt kapja, kodbank nelkul
      v_kod.code := v_o.kozos_kod;
    elsif v_o.mod = 'online_kod' then
      select * into v_kod
      from public.code_pool
      where partner_slug = v_o.partner_slug and tipus = 'normal' and assigned_at is null
        and (valid_until is null or valid_until >= v_ma)
      order by valid_until nulls last, id
      limit 1
      for update skip locked;

      if not found then
        return json_build_object('statusz', 'elfogyott');
      end if;

      update public.code_pool set assigned_to = v_uid, assigned_at = now() where id = v_kod.id;
    end if;

    insert into public.claims (user_id, offer_id, partner_slug, tipus, szoveg, bevaltva, lejarat, kod)
    values (
      v_uid, v_o.id, v_o.partner_slug, 'alap', v_szoveg, now(),
      case when v_o.mod = 'helyszini' then now() + interval '5 minutes'
           else coalesce((v_kod.valid_until + 1)::timestamp at time zone 'Europe/Budapest',
                         now() + make_interval(days => v_o.ervenyes_nap)) end,
      v_kod.code
    )
    returning * into v_c;
  end if;

  -- A kepernyo jelvenye a rogzitett szovegbol (ujranyitasnal is ugyanaz)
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
    'keresztnev', v_nev,
    'rovid_kod', v_c.rovid_kod,
    'kod', v_c.kod,
    'bevaltva', v_c.bevaltva,
    'lejarat', v_c.lejarat,
    'most', now()
  );
end;
$$;

revoke execute on function public.alap_bevaltas(bigint) from public, anon;
grant execute on function public.alap_bevaltas(bigint) to authenticated;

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

  if exists (select 1 from public.claims where user_id = v_uid and offer_id = v_o.id) then
    return json_build_object('statusz', 'mar_igenyelted');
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

  begin
    insert into public.claims (user_id, offer_id, partner_slug, tipus, szoveg, bevaltva, lejarat, kod)
    values (
      v_uid, v_o.id, v_o.partner_slug, 'drop', v_o.szoveg,
      case when v_o.mod = 'online_kod' then now() end,
      -- Ha a dropnak fix beváltási vege van (pl. dec. 20. 23:59), az a lejarat
      coalesce(
        v_o.bevalthato_ig,
        case when v_o.mod = 'online_kod'
          then coalesce((v_kod.valid_until + 1)::timestamp at time zone 'Europe/Budapest',
                        now() + make_interval(days => v_o.ervenyes_nap))
          else now() + make_interval(days => v_o.ervenyes_nap) end
      ),
      v_kod.code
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

create or replace function public.igenyles_bevaltas(p_igenyles uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_nev text;
  v_c public.claims%rowtype;
  v_o public.offers%rowtype;
  v_partner text;
  v_tilto text;
begin
  if v_uid is null then
    return json_build_object('statusz', 'nincs_belepve');
  end if;

  select first_name into v_nev from public.profiles where id = v_uid;
  if v_nev is null then
    return json_build_object('statusz', 'nincs_profil');
  end if;

  select * into v_c
  from public.claims
  where id = p_igenyles and user_id = v_uid and tipus in ('welcome', 'drop')
  for update;
  if not found then
    return json_build_object('statusz', 'nincs_igenyles');
  end if;

  if v_c.visszaadva is not null then
    return json_build_object('statusz', 'visszaadva');
  end if;

  select * into v_o from public.offers where id = v_c.offer_id;
  select name into v_partner from public.partners where slug = v_c.partner_slug;

  if v_o.mod <> 'helyszini' then
    return json_build_object('statusz', 'online_partner');
  end if;

  if not public.uj_jogosult(v_uid, v_c.partner_slug) then
    return json_build_object('statusz', 'nem_elerheto');
  end if;

  if v_c.bevaltva is not null then
    -- Ujranyitas: a kepernyo 5 percig el
    if v_c.bevaltva <= now() - interval '5 minutes' then
      return json_build_object('statusz', 'mar_felhasznalt');
    end if;
  else
    -- Lejarat, beváltási ablak (pl. csak nov. 30. es dec. 3. kozott) es a
    -- het napjai: egy helyen, a bevaltas_tilto() fuggvenyben
    v_tilto := public.bevaltas_tilto(v_o, v_c, now());
    if v_tilto is not null then
      return json_build_object('statusz', v_tilto);
    end if;

    begin
      update public.claims set bevaltva = now() where id = v_c.id returning * into v_c;
    exception when unique_violation then
      -- Welcome: mar van bevaltott welcome ajandeka
      return json_build_object('statusz', 'mar_felhasznalt');
    end;
  end if;

  return json_build_object(
    'statusz', 'ok',
    'id', v_c.id,
    'tipus', v_c.tipus,
    'mod', v_o.mod,
    'partner', v_partner,
    'szoveg', v_c.szoveg,
    'jelveny', v_o.jelveny,
    'keresztnev', v_nev,
    'rovid_kod', v_c.rovid_kod,
    'kod', v_c.kod,
    'bevaltva', v_c.bevaltva,
    -- A kepernyo lejarata, nem a kode
    'lejarat', v_c.bevaltva + interval '5 minutes',
    'most', now()
  );
end;
$$;

revoke execute on function public.igenyles_bevaltas(uuid) from public, anon;
grant execute on function public.igenyles_bevaltas(uuid) to authenticated;

-- Drop visszaadasa ("Mégsem kell"): a hely azonnal visszakerul a keretbe.
-- Ugyanugy az ajanlat sorat zarolva fut, mint az igenyles, igy egyideju
-- igenylessel sem csuszik el a darabszam. Helyszini dropnal beváltás utan
-- nem lehet; online kodnal (ott a kod kiadasa a beváltás, nem tudjuk, hogy
-- felhasznalta-e) a lejaratig visszaadhato. Lejarat utan soha.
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
  -- visszaadhato. Dropnal az online kod visszaadhato.
  if v_c.bevaltva is not null and (v_c.tipus = 'welcome' or v_c.kod is null) then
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

-- Welcome ajandek valasztasa. A regi valtozathoz kepest:
--   * az igenyelheto idoszakon kivul nem valaszthato (meg_nem_indult, lejart)
--   * a visszaadott ajandek nem szamit: ujra valaszthat, ugyanazt is
--     (pl. elkattintas utan)
--   * kozos online kod (pl. SIDEQUEST40), kodbank nelkul. Ez NEM beváltás
--     (bevaltva ures): a kodot a partner korlatozza, a hely visszaadhato, es
--     lejaratkor (14 nap, legkesobb dec. 20.) magatol visszakerul a keretbe
--   * a lejarat legfeljebb a beváltási ablak vege (pl. dec. 3., dec. 20.)
create or replace function public.welcome_valasztas(p_ajanlat bigint)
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
  v_ma date := (now() at time zone 'Europe/Budapest')::date;
  v_lejarat timestamptz;
begin
  if v_uid is null then
    return json_build_object('statusz', 'nincs_belepve');
  end if;

  if not exists (select 1 from public.profiles where id = v_uid) then
    return json_build_object('statusz', 'nincs_profil');
  end if;

  -- Egy user egyszerre csak egy valasztast (vagy visszaadast) futtathat
  perform pg_advisory_xact_lock(hashtext('welcome|' || v_uid::text));

  if exists (select 1 from public.claims
             where user_id = v_uid and tipus = 'welcome' and bevaltva is not null and visszaadva is null) then
    return json_build_object('statusz', 'mar_bevaltotta');
  end if;

  if exists (
    select 1 from public.claims
    where user_id = v_uid and tipus = 'welcome' and bevaltva is null and visszaadva is null and lejarat > now()
  ) then
    return json_build_object('statusz', 'mar_valasztott');
  end if;

  -- Az ajanlat sora zarolva: az utolso darabot csak egy user kapja meg
  select * into v_o from public.offers where id = p_ajanlat and tipus = 'welcome' for update;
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

  if v_o.igenyelheto_tol is not null and now() < v_o.igenyelheto_tol then
    return json_build_object('statusz', 'meg_nem_indult');
  end if;
  if v_o.igenyelheto_ig is not null and now() > v_o.igenyelheto_ig then
    return json_build_object('statusz', 'lejart');
  end if;

  if public.ajanlat_szabad(v_o.id) < 1 then
    return json_build_object('statusz', 'elfogyott');
  end if;

  if v_o.mod = 'online_kod' and v_o.kozos_kod is not null then
    v_kod.code := v_o.kozos_kod;
  elsif v_o.mod = 'online_kod' then
    select * into v_kod
    from public.code_pool
    where partner_slug = v_o.partner_slug and tipus = 'welcome' and assigned_at is null
      and (valid_until is null or valid_until >= v_ma)
    order by valid_until nulls last, id
    limit 1
    for update skip locked;

    if not found then
      return json_build_object('statusz', 'elfogyott');
    end if;

    update public.code_pool set assigned_to = v_uid, assigned_at = now() where id = v_kod.id;
  end if;

  v_lejarat := least(
    case when v_o.mod = 'online_kod' and v_kod.valid_until is not null
      then (v_kod.valid_until + 1)::timestamp at time zone 'Europe/Budapest'
      else now() + make_interval(days => v_o.ervenyes_nap) end,
    coalesce(v_o.bevalthato_ig, 'infinity'::timestamptz)
  );

  insert into public.claims (user_id, offer_id, partner_slug, tipus, szoveg, bevaltva, lejarat, kod)
  values (
    v_uid, v_o.id, v_o.partner_slug, 'welcome', v_o.szoveg,
    -- Kodbanki online kod: a kiadas a beváltás. Kozos kod (Pixity): nem.
    case when v_o.mod = 'online_kod' and v_o.kozos_kod is null then now() end,
    v_lejarat,
    v_kod.code
  )
  returning * into v_c;

  return json_build_object(
    'statusz', 'ok',
    'id', v_c.id,
    'partner_slug', v_c.partner_slug,
    'partner', v_partner,
    'szoveg', v_c.szoveg,
    'mod', v_o.mod,
    'kod', v_c.kod,
    'lejarat', v_c.lejarat
  );
end;
$$;
revoke execute on function public.welcome_valasztas(bigint) from public, anon;
grant execute on function public.welcome_valasztas(bigint) to authenticated;

-- ---------------------------------------------------------------------
-- C. Adatok
-- ---------------------------------------------------------------------

-- 1. Takaritas: a helykitolto welcome ajanlatok (Sugar Bowling, TimeHeist,
--    Rage Room, 40%) a teszt igenyleseikkel, es a PROBA- kodok
delete from public.claims
where offer_id in (select id from public.offers
                   where tipus = 'welcome' and partner_slug in ('sugar-bowling', 'timeheist', 'rage-room-budapest'));
delete from public.offers
where tipus = 'welcome' and partner_slug in ('sugar-bowling', 'timeheist', 'rage-room-budapest');
delete from public.code_pool where code like 'PROBA-%';

-- 2. Alap ajanlatok (korlatlan; beváltás a weboldalon)
update public.offers set szoveg = '10% kedvezmény', jelveny = '10%'
where tipus = 'alap' and aktiv and partner_slug in ('pixity', 'baltadobalas', 'sugar-bowling');

-- Pixity: online, kozos kod
update public.offers set kozos_kod = 'SIDEQUEST10'
where tipus = 'alap' and aktiv and partner_slug = 'pixity';

-- Baltadobalas: 25% mar most (nincs kezdo datum, 2026-11-22 ota; az elesito
-- push a kapu) dec. 6-ig (beleertve, a het barmelyik napjan), dec. 7-tol
-- magatol ujra 10%. A vege itt allithato.
update public.offers
set akcio_szoveg = '25% kedvezmény', akcio_jelveny = '25%',
    akcio_tol = null, akcio_ig = date '2026-12-06'
where tipus = 'alap' and aktiv and partner_slug = 'baltadobalas';

-- Az udvozlo ajandekoknak nincs kezdo datuma (2026-11-22 ota): az adatbazisban
-- mar most valaszthatok, a latogatok az elesito pushig (szombat, nov. 28.)
-- nem latjak oket. A push az indulas.

-- 3. Udvozlo ajandek: Pixity 40%. Dec. 20. 23:59-ig
--    valaszthato, osszesen 4 db. A kod (SIDEQUEST40) a valasztas utan
--    latszik, 14 napig ervenyes, de legkesobb dec. 20. 23:59-ig.
insert into public.offers (nev, tipus, partner_slug, szoveg, jelveny, mod, keret, keret_osszesen, ervenyes_nap,
                           igenyelheto_ig, bevalthato_ig, kozos_kod, feltetel)
values ('pixity-welcome-2026-11', 'welcome', 'pixity', '40% a foglalás teljes árából', '40%', 'online_kod', 4, true, 14,
        '2026-12-20 23:59:59 Europe/Budapest',
        '2026-12-20 23:59:59 Europe/Budapest', 'SIDEQUEST40', 'Legfeljebb 6 fő foglalásonként.')
on conflict (nev) do nothing;

-- 4. Udvozlo ajandek: Baltadobalas 50%. Dec. 3. vegeig valaszthato, osszesen
--    10 db, de CSAK hetfotol csutortokig valthato be, nov. 30. es dec. 3.
--    kozott (pentek, szombat, vasarnap nem). Dec. 3. utan lejar, a listaban
--    "Lejárt"-kent marad.
insert into public.offers (nev, tipus, partner_slug, szoveg, jelveny, mod, keret, keret_osszesen, ervenyes_nap,
                           igenyelheto_ig, bevalthato_tol, bevalthato_ig, napok)
values ('baltadobalas-welcome-2026-11', 'welcome', 'baltadobalas', '50% kedvezmény', '50%', 'helyszini', 10, true, 30,
        '2026-12-03 23:59:59 Europe/Budapest',
        '2026-11-30 00:00:00 Europe/Budapest', '2026-12-03 23:59:59 Europe/Budapest', '{1,2,3,4}')
on conflict (nev) do nothing;

-- A kozos online kodos welcome igenyles (Pixity) nem beváltás: a korabban
-- beváltottnak jelolt, meg el nem visszaadott sorok visszaadhatok legyenek
-- (2026-11-22, a szabaly valtozasakor)
update public.claims c set bevaltva = null
from public.offers o
where c.offer_id = o.id and c.tipus = 'welcome' and o.kozos_kod is not null
  and c.kod = o.kozos_kod and c.bevaltva is not null and c.visszaadva is null;

-- Ujrafuttataskor a mar meglevo sorokon is: nincs kezdo datum
-- (2026-11-22-en az eles adatbazison kulon lefuttatva)
update public.offers set igenyelheto_tol = null
where nev in ('pixity-welcome-2026-11', 'baltadobalas-welcome-2026-11');

notify pgrst, 'reload schema';
