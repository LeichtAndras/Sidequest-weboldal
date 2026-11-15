-- =====================================================================
-- Mai Quest extra a szerveren. Futtasd a supabase/kiemeles.sql UTAN.
-- Tobbszor is lefuttathato.
--
--   1. mai_quest(nap): az adott budapesti nap Mai Questje az extrasok
--      kozul (partners.mai_quest_extra_percent / _text), vagy null, ha
--      senkinel nincs extra. Csak helyszini partner lehet: online kodnal a
--      kod kedvezmenye a partner rendszereben fix, azt nem lehet atirni.
--      Forgatas: az aznap nyitva levo (allowed_days) extrasok slug szerint
--      sorban, a nap sorszama szerint korbe; igy ket egymas utani napon
--      csak akkor lehet ugyanaz, ha egyetlen jelolt van.
--   2. kiemeles(): uj 'mai_quest' mezo (a mai), ezt mutatja a kartya.
--   3. alap_bevaltas(): MEGLEVO fuggveny felulirasa. Ha a hely a mai Mai
--      Quest, a mai kedvezmeny kerul az igenylesbe (pl. "15% kedvezmény ·
--      Mai Quest · +1 ingyen ital"), es ezt adja vissza a kepernyonek
--      (szoveg, jelveny). Minden mas szabaly valtozatlan.
-- =====================================================================

create or replace function public.mai_quest(p_nap date)
returns json
language sql
stable
security definer
set search_path = public
as $$
  with jeloltek as (
    select p.slug, p.mai_quest_extra_percent as szazalek, nullif(btrim(p.mai_quest_extra_text), '') as szoveg,
           row_number() over (order by p.slug) - 1 as sor,
           count(*) over () as db
    from public.partners p
    where p.active and p.mode = 'helyszini'
      and (p.mai_quest_extra_percent is not null or nullif(btrim(p.mai_quest_extra_text), '') is not null)
      and (p.allowed_days is null or cardinality(p.allowed_days) = 0
           or extract(isodow from p_nap)::integer = any (p.allowed_days))
  )
  select json_build_object('slug', slug, 'szazalek', szazalek, 'szoveg', szoveg)
  from jeloltek
  where sor = mod((p_nap - date '2026-10-01'), db)
$$;

revoke execute on function public.mai_quest(date) from public;
grant execute on function public.mai_quest(date) to anon, authenticated;

create or replace function public.kiemeles()
returns json
language sql
stable
security definer
set search_path = public
as $$
  select json_build_object(
    'most', now(),
    'dropok', coalesce((
      select json_agg(
        json_build_object('id', o.id, 'featured_from', o.featured_from, 'featured_until', o.featured_until)
        order by o.featured_from
      )
      from public.offers o
      join public.partners p on p.slug = o.partner_slug
      where o.tipus = 'drop' and o.aktiv and p.active
        and o.featured_from is not null and o.featured_until is not null
        and o.featured_from <= now() and o.featured_until > now()
    ), '[]'::json),
    'extrak', coalesce((
      select json_agg(
        json_build_object('slug', p.slug, 'szazalek', p.mai_quest_extra_percent, 'szoveg', btrim(p.mai_quest_extra_text))
        order by p.slug
      )
      from public.partners p
      where p.active and (p.mai_quest_extra_percent is not null or p.mai_quest_extra_text is not null)
    ), '[]'::json),
    'mai_quest', public.mai_quest((now() at time zone 'Europe/Budapest')::date)
  )
$$;

revoke execute on function public.kiemeles() from public;
grant execute on function public.kiemeles() to anon, authenticated;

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
  v_szoveg := v_o.szoveg;
  v_jelveny := v_o.jelveny;
  v_mq := public.mai_quest(v_ma);
  if v_o.mod = 'helyszini' and v_mq is not null and v_mq->>'slug' = v_o.partner_slug then
    v_mq_szazalek := (v_mq->>'szazalek')::integer;
    v_szoveg := coalesce(v_mq_szazalek || '% kedvezmény', v_o.szoveg) || ' · Mai Quest'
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

    if v_o.mod = 'online_kod' then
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

  -- Ujranyitasnal (5 percen belul) a mar rogzitett igenyles szamit
  if v_c.szoveg like '% · Mai Quest%' then
    v_jelveny := coalesce(substring(v_c.szoveg from '^(\d+%)'), v_o.jelveny);
  else
    v_jelveny := v_o.jelveny;
  end if;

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

notify pgrst, 'reload schema';
