-- =====================================================================
-- Emlekezteto e-mail lejarat elott (2026-11-29). LEFUTOTT 2026-11-29,
-- elotte rollbackes proba (supabase/emlekezteto_proba.sql, 13/13 rendben).
--
-- A sidequestbp@gmail.com fiokban futo Apps Script (scripts/emlekezteto/
-- Emlekezteto.gs) orankent meghivja az emlekezteto_kovetkezo() fuggvenyt
-- az anon kulccsal es egy kulon "emlekezteto" tokennel, es a kapott
-- cimekre kuld. A szabalyokat mind itt dontjuk el:
--
--   * 2 nappal a lejarat elott; ha az igenylestol a lejaratig 2 napnal
--     kevesebb volt, 1 nappal elotte; ha 1 napnal is kevesebb, semmi.
--   * Ejjel (22:00-8:00, Budapest) nem: reggel 8-tol megy. Kesoi potlas
--     (pl. a szkript nem futott) csak, ha meg legalabb 12 ora van hatra.
--   * Igenylesenkent egyszer (emlekeztetok tabla). A lista kiadasa egyben
--     jeloles is, igy ket egyideju futas sem kuld ketszer; sikertelen
--     kuldesnel a szkript visszaveszi (emlekezteto_sikertelen).
--   * Csak ajandek / drop, nem visszaadott, nem lejart; pultos kodnal be nem
--     valtott, online kodnal meg nem felfedett ("Mutasd a kódom": a felfedett
--     kod mar a userenel van, es nem is adhato vissza).
--   * Csak fiokkal es e-mail cimmel. Eles modban tesztelok es PROBA ajanlatok
--     nelkul; teszt modban (p_teszt_email) CSAK annak a cimnek az igenylesei.
--
--   1. emlekeztetok: ki kapott (igenyles, ido, teszt). RLS, kivulrol zart.
--   2. emlekezteto_token_ervenyes(token): csak az "emlekezteto" nevu token
--      (a Sheet export tokene itt nem jo, mert ez e-mail cimeket ad ki).
--   3. emlekezteto_kovetkezo(token, teszt_email, max, most): az esedekesek
--      listaja (e-mail, keresztnev, partner, ajanlat, lejarat szovegesen,
--      visszaadhato, link), egyben jelolve.
--   4. emlekezteto_sikertelen(token, igenyles): jeloles visszavetele.
-- Token: select public.export_token_uj('emlekezteto');  (a regit
-- ervenyteleniti). Tobbszor is lefuttathato.
-- =====================================================================

-- 1. Kik kaptak emlekeztetot
create table if not exists public.emlekeztetok (
  igenyles_id uuid primary key references public.claims (id) on delete cascade,
  kuldve timestamptz not null default now(),
  teszt boolean not null default false
);
alter table public.emlekeztetok enable row level security;
revoke all on public.emlekeztetok from public, anon, authenticated;

-- 2. Token (csak az "emlekezteto" nevu)
create or replace function public.emlekezteto_token_ervenyes(p_token text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_token is not null and exists (
    select 1 from public.export_tokenek
    where nev = 'emlekezteto' and token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
  )
$$;
revoke execute on function public.emlekezteto_token_ervenyes(text) from public, anon, authenticated;

-- "december 3., szerda 23:59" (budapesti ido)
create or replace function public.emlekezteto_ido(p timestamptz)
returns text
language sql
immutable
set search_path = public
as $$
  select (array['január','február','március','április','május','június','július',
                'augusztus','szeptember','október','november','december'])[extract(month from p at time zone 'Europe/Budapest')::int]
         || ' ' || extract(day from p at time zone 'Europe/Budapest')::int || '., '
         || (array['hétfő','kedd','szerda','csütörtök','péntek','szombat','vasárnap'])[extract(isodow from p at time zone 'Europe/Budapest')::int]
         || ' ' || to_char(p at time zone 'Europe/Budapest', 'HH24:MI')
$$;

-- 3. Az esedekes emlekeztetok (egyben jelolve)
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
           c.igenyelve,
           case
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
      -- pultnal: meg be nem valtott; online kod: meg nem felfedett
      and ((c.kod is null and c.bevaltva is null) or (c.kod is not null and c.felfedve is null))
      and not exists (select 1 from public.emlekeztetok e where e.igenyles_id = c.id)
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
           'napos', case when k.lejarat - k.igenyelve >= interval '48 hours' then 2 else 1 end,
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

-- 4. Sikertelen kuldes: a jeloles vissza (a kovetkezo futas ujra probalja)
create or replace function public.emlekezteto_sikertelen(p_token text, p_igenyles uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.emlekezteto_token_ervenyes(p_token) then
    return json_build_object('hiba', 'nincs_jogosultsag');
  end if;
  delete from public.emlekeztetok where igenyles_id = p_igenyles;
  return json_build_object('statusz', 'ok');
end;
$$;
revoke execute on function public.emlekezteto_sikertelen(text, uuid) from public;
grant execute on function public.emlekezteto_sikertelen(text, uuid) to anon;

-- 5. Ellenorzes (csak olvas; token nelkul nem ad semmit)
select json_build_object(
  'tabla', to_regclass('public.emlekeztetok') is not null,
  'token_nelkul', public.emlekezteto_kovetkezo('rossz-token'),
  'emlekezteto_token', exists (select 1 from public.export_tokenek where nev = 'emlekezteto'),
  'pelda_ido', public.emlekezteto_ido(timestamptz '2026-12-03 23:59:00 Europe/Budapest')
) as emlekezteto;
