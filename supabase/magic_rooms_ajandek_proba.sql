-- ROLLBACKES PROBA: supabase/magic_rooms_ajandek.sql, PROBA kodokkal (valodi kod nelkul).
-- Ideiglenes proba felhasznalok; a vegen rollback, semmi nem marad.
begin;
-- =====================================================================
-- Magic Rooms: 50% regisztracios (udvozlo) ajandek az egesz csapatnak,
-- 2026-12-11. MEG NEM FUTOTT. Elotte rollbackes proba
-- (supabase/magic_rooms_ajandek_proba.sql, PROBA kodokkal), eles csak utana.
-- Visszaallitas: supabase/magic_rooms_ajandek_visszaallitas.sql.
--
-- A megallapodas (Magic Rooms, e-mailben): 10 hely, 50% az egesz csapatnak,
-- hetfotol pentekig barmelyik idopontra, hetvegen nem; 2026-12-11-tol.
-- Felhasznalonkent egyedi kod (SIDEQUEST50-...), az utalas kozlemenyebe kerul,
-- a recepcion a telefonon az ajandek kepernyot mutatja.
--
--   1. Udvozlo ajandek, egyedi kodbanki koddal, FOGLALAS, AZTAN FELFEDES
--      (ahogy a dropnal, supabase/padel_felfedes.sql): ha az ajanlaton be van
--      allitva a felfedes_nap. A "Megszerzem" lefoglal egy kodot
--      (code_pool.claim_id), a kod az igenylesbe csak a "Kód felfedése"
--      utan kerul. Fel nem fedett hely visszaadhato; lejaratkor (fel nem
--      fedve) a kod magatol visszamegy a bankba (kodbank_felszabaditas).
--   2. A lejarat az igenylestol 14 nap; a felfedes NEM hosszabbit (a dropnal igen).
--   3. Egy fiok egy ajandek (a welcome szabalyai valtozatlanok). A keret
--      osszesen 10 (keret_osszesen), a kinalat csak a szabad darabot mutatja.
--   4. Emlekezteto: 5 nappal es 1 nappal a lejarat elott (offers.emlekezteto_nap
--      es az uj offers.emlekezteto_nap2), a felfedettre is, a visszaadottra es a
--      lejartra nem. Az Apps Script (Emlekezteto.gs) valtozatlan: a level
--      szovege a meglevo mezokbol jon ("Még nem nézted meg a ... kódodat",
--      "Még 5 napig a tiéd", "Holnap lejár", visszaadhato sor).
--   5. A tobbi udvozlo ajandek (Pixity kozos kod, Balta pultos) es a drop nem valtozik.
-- Tobbszor is lefuttathato.
-- =====================================================================

-- 1. Uj beallitas es naplo a masodik emlekeztetonek
alter table public.offers add column if not exists emlekezteto_nap2 integer;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'offers_emlekezteto_nap2_tartomany') then
    alter table public.offers add constraint offers_emlekezteto_nap2_tartomany
      check (emlekezteto_nap2 is null or emlekezteto_nap2 between 1 and 30);
  end if;
end;
$$;

create table if not exists public.emlekeztetok_masodik (
  igenyles_id uuid primary key references public.claims (id) on delete cascade,
  kuldve timestamptz not null default now(),
  teszt boolean not null default false
);
alter table public.emlekeztetok_masodik enable row level security;
revoke all on public.emlekeztetok_masodik from public, anon, authenticated;

-- 2. Udvozlo ajandek valasztasa: + foglalas, aztan felfedes (ha az ajanlaton
--    van felfedes_nap). A tobbi ag szo szerint a supabase/indulas.sql valtozata.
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
  v_foglalas boolean;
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

  -- 2026-12-11: egyedi kodbanki kod foglalassal (Magic Rooms)
  v_foglalas := v_o.mod = 'online_kod' and v_o.kozos_kod is null and v_o.felfedes_nap is not null;

  -- A lejart / visszaadott, fel nem fedett foglalasok kodja vissza a bankba
  if v_foglalas then
    perform public.kodbank_felszabaditas(v_o.partner_slug);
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

    if not v_foglalas then
      update public.code_pool set assigned_to = v_uid, assigned_at = now() where id = v_kod.id;
    end if;
  end if;

  v_lejarat := least(
    case when v_o.mod = 'online_kod' and v_kod.valid_until is not null
      then (v_kod.valid_until + 1)::timestamp at time zone 'Europe/Budapest'
      else now() + make_interval(days => v_o.ervenyes_nap) end,
    coalesce(v_o.bevalthato_ig, 'infinity'::timestamptz)
  );
  if v_foglalas then
    -- Foglalas: az igenylestol ervenyes_nap (a felfedes nem hosszabbit)
    v_lejarat := least(now() + make_interval(days => v_o.ervenyes_nap), v_lejarat);
  end if;

  insert into public.claims (user_id, offer_id, partner_slug, tipus, szoveg, bevaltva, lejarat, kod, kod_foglalva)
  values (
    v_uid, v_o.id, v_o.partner_slug, 'welcome', v_o.szoveg,
    -- Kodbanki online kod: a kiadas a beváltás. Kozos kod (Pixity) es foglalas (Magic Rooms): nem.
    case when v_o.mod = 'online_kod' and v_o.kozos_kod is null and not v_foglalas then now() end,
    v_lejarat,
    -- Foglalasnal a kod felfedesig nincs az igenylesben
    case when v_foglalas then null else v_kod.code end,
    v_foglalas
  )
  returning * into v_c;

  if v_foglalas then
    update public.code_pool set assigned_to = v_uid, assigned_at = now(), claim_id = v_c.id where id = v_kod.id;
  end if;

  return json_build_object(
    'statusz', 'ok',
    'id', v_c.id,
    'partner_slug', v_c.partner_slug,
    'partner', v_partner,
    'szoveg', v_c.szoveg,
    'mod', v_o.mod,
    'kod', v_c.kod,
    'kod_foglalva', v_c.kod_foglalva,
    'lejarat', v_c.lejarat
  );
end;
$$;
revoke execute on function public.welcome_valasztas(bigint) from public, anon;
grant execute on function public.welcome_valasztas(bigint) to authenticated;

-- 3. Felfedes: a supabase/padel_felfedes.sql valtozata; udvozlo ajandeknal a
--    lejarat marad (az igenylestol 14 nap), es a drop tolcserbe nem kerul.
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
    -- Foglalas: csak a lejarat elott; a kod ekkor kerul az igenylesbe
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
        lejarat = case
          -- 2026-12-11: udvozlo ajandek: a lejarat marad (legfeljebb a kod lejarata)
          when v_c.tipus = 'welcome' then least(
            v_c.lejarat,
            coalesce((v_kod.valid_until + 1)::timestamp at time zone 'Europe/Budapest', 'infinity'::timestamptz)
          )
          -- Drop: felfedes + felfedes_nap, legkesobb a beváltási ablak es a kod vege
          else least(
            now() + make_interval(days => coalesce(v_o.felfedes_nap, v_o.ervenyes_nap)),
            coalesce(v_o.bevalthato_ig, 'infinity'::timestamptz),
            coalesce((v_kod.valid_until + 1)::timestamp at time zone 'Europe/Budapest', 'infinity'::timestamptz)
          )
        end
    where id = v_c.id
    returning * into v_c;
    if v_c.tipus = 'drop' then
      perform public.drop_lepes_szerver('felfedve', v_c.offer_id, v_uid);
    end if;
  elsif v_c.felfedve is null then
    update public.claims set felfedve = now() where id = v_c.id returning * into v_c;
  end if;
  return json_build_object('statusz', 'ok', 'kod', v_c.kod, 'felfedve', v_c.felfedve, 'lejarat', v_c.lejarat);
end;
$$;
revoke execute on function public.kod_felfedese(uuid) from public, anon;
grant execute on function public.kod_felfedese(uuid) to authenticated;

-- 4. Emlekezteto: az elo valtozat (supabase/pixity_keszlet_emlekezteto.sql +
--    a 2026-12-08-i drop kiegeszites), es 2026-12-11:
--    * a foglalasos UDVOZLO ajandekra is megy (a foglalasos dropnak sajat levelei vannak)
--    * foglalasnal is "online" (a level: "Még nem nézted meg a ... kódodat")
--    * masodik emlekezteto az ajanlat emlekezteto_nap2 beallitasa szerint
--      (Magic Rooms: 1 nappal elotte), ha az elso a masodik ideje elott ment ki
create or replace function public.emlekezteto_kovetkezo(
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
  v_lista json;
begin
  if not public.emlekezteto_token_ervenyes(p_token) then
    return json_build_object('hiba', 'nincs_jogosultsag');
  end if;
  -- Ejjel (22:00-8:00) nem megy semmi; reggel 8-kor a kozben esedekesse valtak is
  if v_ora < 8 or v_ora >= 22 then
    return json_build_object('ejjel', true, 'lista', '[]'::json);
  end if;

  with alap as (
    select c.id, u.email, p.first_name, pr.name as partner, c.szoveg, c.lejarat, c.tipus, c.kod, c.bevaltva, c.felfedve,
           c.igenyelve, c.kod_foglalva, o.emlekezteto_nap, o.emlekezteto_nap2
    from public.claims c
    join public.profiles p on p.id = c.user_id
    join auth.users u on u.id = c.user_id
    join public.partners pr on pr.slug = c.partner_slug
    left join public.offers o on o.id = c.offer_id
    where c.tipus in ('welcome', 'drop')
      and c.visszaadva is null
      and c.lejarat > v_most
      and u.email is not null
      -- pultnal: meg be nem valtott; online kod: meg nem felfedett, vagy az ajanlatnal
      -- a felfedettre is kerunk emlekeztetot (2026-12-01: Pixity kozos kod)
      and ((c.kod is null and c.bevaltva is null)
           or (c.kod is not null and (c.felfedve is null or coalesce(o.emlekezteto_felfedett_is, false))))
      -- 2026-12-08: a foglalasos drop igenylesnek sajat levelei vannak (drop_levelek_kovetkezo);
      -- 2026-12-11: a foglalasos udvozlo ajandek (Magic Rooms) itt kapja
      and not (c.kod_foglalva and c.tipus = 'drop')
      -- 2026-12-01: kezi kampany utan automatikus nem megy
      and not exists (select 1 from public.egyszeri_kuldesek x where x.igenyles_id = c.id)
      and case
            when p_teszt_email is null
              then not p.tesztelo and coalesce(o.nev, '') not ilike 'PROBA%' and c.partner_slug not ilike 'proba%'
            else lower(u.email) = lower(btrim(p_teszt_email))
          end
  ),
  esedekes as (
    select a.*,
           case
             -- 2026-12-01: ajanlatonkenti elore jelzes (pl. Pixity: 4 nap), ha az igenyles ennyivel elotte volt
             when a.emlekezteto_nap is not null and a.lejarat - a.igenyelve >= make_interval(days => a.emlekezteto_nap)
               then a.lejarat - make_interval(days => a.emlekezteto_nap)
             when a.lejarat - a.igenyelve >= interval '48 hours' then a.lejarat - interval '48 hours'
             when a.lejarat - a.igenyelve >= interval '24 hours' then a.lejarat - interval '24 hours'
           end as cel
    from alap a
    where not exists (select 1 from public.emlekeztetok e where e.igenyles_id = a.id)
  ),
  kivalasztott as (
    select * from esedekes
    where cel is not null and v_most >= cel
      -- Kesoi potlas (pl. a szkript nem futott) csak, ha meg legalabb 12 ora van hatra
      and lejarat - v_most >= interval '12 hours'
    order by lejarat
    limit greatest(0, least(coalesce(p_max, 50), 90))
  ),
  jelolt as (
    insert into public.emlekeztetok (igenyles_id, kuldve, teszt)
    select id, v_most, p_teszt_email is not null from kivalasztott
    on conflict (igenyles_id) do nothing
    returning igenyles_id
  ),
  -- 2026-12-11: masodik emlekezteto (Magic Rooms: 1 nappal elotte). Csak ha
  -- az elso a masodik ideje elott kiment (kesoi elso utan nincs ket level).
  esedekes2 as (
    select a.*, a.lejarat - make_interval(days => a.emlekezteto_nap2) as cel
    from alap a
    join public.emlekeztetok e on e.igenyles_id = a.id
    where a.emlekezteto_nap2 is not null
      and a.lejarat - a.igenyelve >= make_interval(days => a.emlekezteto_nap2)
      and e.kuldve < a.lejarat - make_interval(days => a.emlekezteto_nap2)
      and not exists (select 1 from public.emlekeztetok_masodik m where m.igenyles_id = a.id)
  ),
  kivalasztott2 as (
    select * from esedekes2
    where v_most >= cel
      and lejarat - v_most >= interval '12 hours'
      and id not in (select id from kivalasztott)
    order by lejarat
    limit greatest(0, least(coalesce(p_max, 50), 90))
  ),
  jelolt2 as (
    insert into public.emlekeztetok_masodik (igenyles_id, kuldve, teszt)
    select id, v_most, p_teszt_email is not null from kivalasztott2
    on conflict (igenyles_id) do nothing
    returning igenyles_id
  ),
  mind as (
    select k.*, (case
                   when k.emlekezteto_nap is not null and k.lejarat - k.igenyelve >= make_interval(days => k.emlekezteto_nap) then k.emlekezteto_nap
                   when k.lejarat - k.igenyelve >= interval '48 hours' then 2 else 1 end) as napos
    from kivalasztott k join jelolt j on j.igenyles_id = k.id
    union all
    select k.id, k.email, k.first_name, k.partner, k.szoveg, k.lejarat, k.tipus, k.kod, k.bevaltva, k.felfedve,
           k.igenyelve, k.kod_foglalva, k.emlekezteto_nap, k.emlekezteto_nap2, k.cel, k.emlekezteto_nap2 as napos
    from kivalasztott2 k join jelolt2 j on j.igenyles_id = k.id
  )
  select coalesce(json_agg(json_build_object(
           'igenyles', k.id,
           'email', k.email,
           'keresztnev', k.first_name,
           'partner', k.partner,
           'ajanlat', k.szoveg,
           'tipus', k.tipus,
           -- 2026-12-11: a lefoglalt (meg fel nem fedett) kod is online kod
           'online', k.kod is not null or k.kod_foglalva,
           'lejarat', public.emlekezteto_ido(k.lejarat),
           'lejarat_iso', k.lejarat,
           -- Hany nappal elotte (a level targya: "Még N napig", "Még 2 napig", "Holnap lejár")
           'napos', k.napos,
           -- Online kod, amit mar megnezett (a level mas: "Ha már foglaltál, ...")
           'felfedett', k.kod is not null and k.felfedve is not null,
           -- Pultos kod be nem valtva, online kod meg nem felfedve: visszaadhato
           'visszaadhato', (k.kod is null and k.bevaltva is null) or (k.kod is not null and k.felfedve is null),
           'link', 'https://sidequestbp.hu/fiokom/#kod-' || k.id
         ) order by k.lejarat), '[]'::json)
  into v_lista
  from mind k;

  return json_build_object('ejjel', false, 'lista', v_lista);
end;
$$;
revoke execute on function public.emlekezteto_kovetkezo(text, text, integer, timestamptz) from public;
grant execute on function public.emlekezteto_kovetkezo(text, text, integer, timestamptz) to anon;

-- 5. Az ajanlat: Magic Rooms, 50% az egesz csapatnak, 10 hely, 14 nap,
--    hetfotol pentekig, dec. 11-tol. A regi 25%-os alap ajanlat (2) kikapcsolva marad.
insert into public.offers (nev, tipus, partner_slug, szoveg, jelveny, mod, keret, keret_osszesen,
                           ervenyes_nap, felfedes_nap, napok, aktiv, bevalthato_tol,
                           emlekezteto_nap, emlekezteto_nap2, emlekezteto_felfedett_is)
select 'magic-rooms-welcome-2026-12', 'welcome', 'magic-rooms', '50% az egész csapatnak', '50%', 'online_kod', 10, true,
       14, 14, array[1, 2, 3, 4, 5], true, timestamptz '2026-12-11 00:00:00 Europe/Budapest',
       5, 1, true
where not exists (select 1 from public.offers where nev = 'magic-rooms-welcome-2026-12');

-- 6. A 10 kod (felhasznalonkent egy, soha nem ismetlodik). Magic Rooms teszt kod
--    2026-12-11-en nem volt a kodbankban (ellenorizve), igy nincs mit torolni.
insert into public.code_pool (partner_slug, code, tipus)
select 'magic-rooms', k, 'welcome'
from unnest(array[
  'PROBA-MR-1', 'PROBA-MR-2', 'PROBA-MR-3'
]) as k
on conflict (partner_slug, code) do nothing;

notify pgrst, 'reload schema';

-- Ellenorzes (csak olvas; a kodokat nem irja ki)
select json_build_object(
  'ajanlat', (select json_build_object('id', id, 'szoveg', szoveg, 'keret', keret, 'nap', ervenyes_nap, 'felfedes_nap', felfedes_nap,
                'napok', napok, 'aktiv', aktiv, 'emlekezteto', json_build_array(emlekezteto_nap, emlekezteto_nap2), 'szabad', public.ajanlat_szabad(id))
              from public.offers where nev = 'magic-rooms-welcome-2026-12'),
  'kodok', (select json_build_object('db', count(*), 'szabad', count(*) filter (where assigned_at is null))
            from public.code_pool where partner_slug = 'magic-rooms' and tipus = 'welcome'),
  'kinalatban', (select json_agg(json_build_object('tipus', a->>'tipus', 'szabad', a->'szabad'))
                 from json_array_elements(public.kinalat()->'ajanlatok') a where a->>'partner_slug' = 'magic-rooms'),
  'regi_alap_aktiv', (select aktiv from public.offers where id = 2)
) as magic_rooms_ajandek;

-- ===================== PROBA =====================
-- Ot ideiglenes felhasznalo (A-E), PROBA kodok (3 db). Valodi kodhoz,
-- valodi felhasznalohoz nem nyul; a vegen rollback.
create temp table t on commit drop as
  select gen_random_uuid() a, gen_random_uuid() b, gen_random_uuid() c, gen_random_uuid() d, gen_random_uuid() e;
create temp table r (n text primary key, v json) on commit drop;
grant select on t to authenticated;
grant insert, select on r to authenticated;
insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
select x, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'proba-mr-' || left(x::text, 8) || '@example.com', now(), now()
from t, unnest(array[t.a, t.b, t.c, t.d, t.e]) as x;
insert into public.profiles (id, first_name, age_16_confirmed_at, privacy_accepted_at)
select x, 'Próba', now(), now() from t, unnest(array[t.a, t.b, t.c, t.d, t.e]) as x
on conflict (id) do update set first_name = excluded.first_name;
create temp table mr on commit drop as select id from public.offers where nev = 'magic-rooms-welcome-2026-12';
grant select on mr to authenticated;

-- Nappali ido (8-22) a megadott idopontbol vagy utana
create function pg_temp.nappal(p timestamptz) returns timestamptz language sql as $f$
  select case
    when extract(hour from p at time zone 'Europe/Budapest') between 8 and 21 then p
    when extract(hour from p at time zone 'Europe/Budapest') >= 22
      then (date_trunc('day', p at time zone 'Europe/Budapest') + interval '1 day 9 hours') at time zone 'Europe/Budapest'
    else (date_trunc('day', p at time zone 'Europe/Budapest') + interval '9 hours') at time zone 'Europe/Budapest'
  end
$f$;

insert into r select '0_kinalat', (select json_build_object('szabad', a->'szabad', 'felfedes_nap', a->'felfedes_nap', 'napok', a->'napok',
    'keret_osszesen', a->'keret_osszesen', 'jelveny', a->'jelveny', 'szoveg', a->'szoveg')
  from json_array_elements(public.kinalat()->'ajanlatok') a where a->>'partner_slug' = 'magic-rooms');

-- A: megszerzi (foglalas), visszaadja, ujra megszerzi, felfedi
select set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into r select '1_a_megszerzi', public.welcome_valasztas((select id from mr));
reset role;
insert into r select '1_a_sor', (select json_build_object('kod_null', kod is null, 'foglalva', kod_foglalva, 'bevaltva_null', bevaltva is null,
    'nap', round(extract(epoch from lejarat - igenyelve) / 86400, 2), 'kodbank', (select count(*) from public.code_pool k where k.claim_id = c.id))
  from public.claims c where user_id = (select a from t) and visszaadva is null);
insert into r select '1_szabad_utana', to_json(public.ajanlat_szabad((select id from mr)));
create temp table a_elso on commit drop as select id from public.claims where user_id = (select a from t) and visszaadva is null;
grant select on a_elso to authenticated;
select set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into r select '2_a_visszaadja', public.visszaadas((select id from a_elso));
reset role;
insert into r select '2_szabad_visszaadas_utan', json_build_object('szabad', public.ajanlat_szabad((select id from mr)),
    'kod_vissza', (select count(*) from public.code_pool where partner_slug = 'magic-rooms' and code like 'PROBA-MR-%' and assigned_at is null and claim_id is null));
select set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into r select '3_a_ujra', public.welcome_valasztas((select id from mr));
reset role;
create temp table a_elotte on commit drop as
  select id, lejarat from public.claims where user_id = (select a from t) and visszaadva is null;
grant select on a_elotte to authenticated;
select set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into r select '4_a_felfedi', (select json_build_object('statusz', v->>'statusz', 'proba_kod', v->>'kod' like 'PROBA-MR-%')
  from (select public.kod_felfedese((select id from a_elotte)) as v) x);
insert into r select '4_a_visszaadna_felfedve', public.visszaadas((select id from a_elotte));
insert into r select '4_a_masikat_valasztana', public.welcome_valasztas((select id from mr));
reset role;
insert into r select '4_a_lejarat_marad', to_json((select c.lejarat = a.lejarat from public.claims c join a_elotte a on a.id = c.id));
insert into r select '4_a_bevaltva_null', to_json((select bevaltva is null and felfedve is not null from public.claims where id = (select id from a_elotte)));

-- Emlekezteto (A, teszt cimre szukitve): 5 nappal elotte, aztan 1 nappal elotte, mindketto egyszer
create temp table tok on commit drop as select public.export_token_uj('emlekezteto') as tk;
create temp table ido on commit drop as
  select pg_temp.nappal(lejarat - interval '5 days' + interval '1 hour') as elso,
         pg_temp.nappal(lejarat - interval '1 day' + interval '1 hour') as masodik,
         pg_temp.nappal(lejarat - interval '6 days') as korai
  from a_elotte;
create temp table em on commit drop as
  select 'korai' as n, public.emlekezteto_kovetkezo((select tk from tok), (select email from auth.users where id = (select a from t)), 50, (select korai from ido)) as v
  union all select 'elso', null union all select 'elso_ujra', null union all select 'masodik', null union all select 'masodik_ujra', null;
update em set v = public.emlekezteto_kovetkezo((select tk from tok), (select email from auth.users where id = (select a from t)), 50, (select elso from ido)) where n = 'elso';
update em set v = public.emlekezteto_kovetkezo((select tk from tok), (select email from auth.users where id = (select a from t)), 50, (select elso from ido)) where n = 'elso_ujra';
update em set v = public.emlekezteto_kovetkezo((select tk from tok), (select email from auth.users where id = (select a from t)), 50, (select masodik from ido)) where n = 'masodik';
update em set v = public.emlekezteto_kovetkezo((select tk from tok), (select email from auth.users where id = (select a from t)), 50, (select masodik from ido)) where n = 'masodik_ujra';
insert into r select '5_emlekezteto', (select json_object_agg(n, (select json_agg(json_build_object('napos', x->'napos', 'online', x->'online',
    'felfedett', x->'felfedett', 'visszaadhato', x->'visszaadhato', 'partner', x->'partner', 'ajanlat', x->'ajanlat'))
    from json_array_elements(v->'lista') x)) from em);

-- B: megszerzi, nem fedi fel, lejar: a kod visszamegy (C megkapja)
select set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into r select '6_b_megszerzi', (select json_build_object('statusz', v->>'statusz', 'foglalva', v->'kod_foglalva') from (select public.welcome_valasztas((select id from mr)) v) x);
reset role;
insert into r select '6_szabad_b_utan', to_json(public.ajanlat_szabad((select id from mr)));
update public.claims set igenyelve = now() - interval '15 days', lejarat = now() - interval '1 minute'
where user_id = (select b from t) and visszaadva is null;
insert into r select '6_szabad_b_lejart', to_json(public.ajanlat_szabad((select id from mr)));
select set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into r select '7_c_megszerzi', (select json_build_object('statusz', v->>'statusz') from (select public.welcome_valasztas((select id from mr)) v) x);
reset role;
select set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into r select '7_d_megszerzi', (select json_build_object('statusz', v->>'statusz') from (select public.welcome_valasztas((select id from mr)) v) x);
reset role;
-- C (fel nem fedett) emlekeztetoje: online, visszaadhato
create temp table em_c on commit drop as
  select public.emlekezteto_kovetkezo((select tk from tok), (select email from auth.users where id = (select c from t)), 50,
    pg_temp.nappal((select lejarat from public.claims where user_id = (select c from t) and visszaadva is null) - interval '5 days' + interval '1 hour')) as v;
insert into r select '7_c_emlekezteto', (select json_agg(json_build_object('napos', x->'napos', 'online', x->'online',
    'felfedett', x->'felfedett', 'visszaadhato', x->'visszaadhato')) from em_c, json_array_elements(v->'lista') x);
insert into r select '7_kodbank', json_build_object(
  'b_kodja_vissza', (select count(*) from public.code_pool k join public.claims c on c.id = k.claim_id where c.user_id = (select b from t)),
  'foglalt', (select count(*) from public.code_pool where partner_slug = 'magic-rooms' and code like 'PROBA-MR-%' and assigned_at is not null),
  'szabad', public.ajanlat_szabad((select id from mr)));
-- E: elfogyott; B ujra: elfogyott (a lejart helye mar Ce)
select set_config('request.jwt.claims', json_build_object('sub', e, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into r select '8_e_elfogyott', public.welcome_valasztas((select id from mr));
reset role;
select set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into r select '8_b_ujra', public.welcome_valasztas((select id from mr));
reset role;
insert into r select '8_kinalat_elfogyott', (select a->'szabad' from json_array_elements(public.kinalat()->'ajanlatok') a where a->>'partner_slug' = 'magic-rooms');

-- Tobbi: a Pixity ajandek valtozatlanul elfogyott
create temp table px on commit drop as select id from public.offers where nev = 'pixity-welcome-2026-11';
grant select on px to authenticated;
select set_config('request.jwt.claims', json_build_object('sub', e, 'role', 'authenticated')::text, true) from t;
set local role authenticated;
insert into r select '9_e_pixity', public.welcome_valasztas((select id from px));
reset role;
insert into r select '9_valodi_kodok', json_build_object('db', (select count(*) from public.code_pool where code like 'SIDEQUEST50-%'));

select json_object_agg(n, v order by n) as proba from r;
rollback;
