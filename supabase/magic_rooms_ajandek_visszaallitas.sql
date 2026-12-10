-- =====================================================================
-- VISSZAALLITAS: supabase/magic_rooms_ajandek.sql elotti allapot (2026-12-11).
-- Csak ha az eles oldal elromlott. A Magic Rooms ajandek kikapcsol (a meglevo
-- igenylesek es kodok maradnak, nem torol semmit), a harom fuggveny a
-- korabbi valtozat: welcome_valasztas (supabase/indulas.sql), kod_felfedese
-- (supabase/padel_felfedes.sql), emlekezteto_kovetkezo (supabase/
-- pixity_keszlet_emlekezteto.sql + a 2026-12-08-i drop kiegeszites).
-- Az uj oszlop (emlekezteto_nap2) es tabla (emlekeztetok_masodik) marad, nem zavar.
-- =====================================================================
update public.offers set aktiv = false where nev = 'magic-rooms-welcome-2026-12';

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

  with esedekes as (
    select c.id, u.email, p.first_name, pr.name as partner, c.szoveg, c.lejarat, c.tipus, c.kod, c.bevaltva, c.felfedve,
           c.igenyelve, o.emlekezteto_nap,
           case
             -- 2026-12-01: ajanlatonkenti elore jelzes (pl. Pixity: 4 nap), ha az igenyles ennyivel elotte volt
             when o.emlekezteto_nap is not null and c.lejarat - c.igenyelve >= make_interval(days => o.emlekezteto_nap)
               then c.lejarat - make_interval(days => o.emlekezteto_nap)
             when c.lejarat - c.igenyelve >= interval '48 hours' then c.lejarat - interval '48 hours'
             when c.lejarat - c.igenyelve >= interval '24 hours' then c.lejarat - interval '24 hours'
           end as cel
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
      -- 2026-12-08: a foglalasos drop igenylesnek sajat levelei vannak (drop_levelek_kovetkezo)
      and not c.kod_foglalva
      and not exists (select 1 from public.emlekeztetok e where e.igenyles_id = c.id)
      -- 2026-12-01: kezi kampany utan automatikus nem megy
      and not exists (select 1 from public.egyszeri_kuldesek x where x.igenyles_id = c.id)
      and case
            when p_teszt_email is null
              then not p.tesztelo and coalesce(o.nev, '') not ilike 'PROBA%' and c.partner_slug not ilike 'proba%'
            else lower(u.email) = lower(btrim(p_teszt_email))
          end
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
  )
  select coalesce(json_agg(json_build_object(
           'igenyles', k.id,
           'email', k.email,
           'keresztnev', k.first_name,
           'partner', k.partner,
           'ajanlat', k.szoveg,
           'tipus', k.tipus,
           'online', k.kod is not null,
           'lejarat', public.emlekezteto_ido(k.lejarat),
           'lejarat_iso', k.lejarat,
           -- Melyik szabaly szerint megy: 2 (ket nappal elotte) vagy 1 (egy nappal elotte)
           'napos', case
                      when k.emlekezteto_nap is not null and k.lejarat - k.igenyelve >= make_interval(days => k.emlekezteto_nap) then k.emlekezteto_nap
                      when k.lejarat - k.igenyelve >= interval '48 hours' then 2 else 1 end,
           -- Online kod, amit mar megnezett (a level mas: "Ha már foglaltál, ...")
           'felfedett', k.kod is not null and k.felfedve is not null,
           -- Pultos kod be nem valtva, online kod meg nem felfedve: visszaadhato
           'visszaadhato', (k.kod is null and k.bevaltva is null) or (k.kod is not null and k.felfedve is null),
           'link', 'https://sidequestbp.hu/fiokom/#kod-' || k.id
         ) order by k.lejarat), '[]'::json)
  into v_lista
  from kivalasztott k
  join jelolt j on j.igenyles_id = k.id;

  return json_build_object('ejjel', false, 'lista', v_lista);
end;
$$;
revoke execute on function public.emlekezteto_kovetkezo(text, text, integer, timestamptz) from public;
grant execute on function public.emlekezteto_kovetkezo(text, text, integer, timestamptz) to anon;

notify pgrst, 'reload schema';
