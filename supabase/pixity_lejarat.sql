-- =====================================================================
-- Pixity: nincs hamis lejarat (Fttv. melleklet 7.), 2026-12-02. MEG NEM FUTOTT:
-- elotte rollbackes proba (supabase/pixity_lejarat_proba.sql), eles csak OK utan.
-- Utana a supabase/sheet_export.sql (Osszesito 20. sor: figyelmeztetes).
--
-- A SIDEQUEST40-et a Pixity dec. 20-ig fogadja el, a felfedett kod nem veheto
-- vissza, ezert a dec. 5-i lejarat nem valos.
--   1. A 4 mostani Pixity 40% igenyles lejarata: az ajanlat bevalthato_ig
--      (2026-12-20 23:59:59). A helyuk tovabbra sem ker vissza a keszletbe
--      (felfedett online kod, supabase/pixity_keszlet_emlekezteto.sql).
--   2. Szabaly a jovore: kozos kodos (offers.kozos_kod) ajandeknal es dropnal
--      a FELFEDETT kodu igenyles lejarata soha nem korabbi, mint a partner
--      valodi hatarideje (offers.bevalthato_ig). Felfedeskor a lejarat erre all
--      (trigger a claims tablan: beszuras, lejarat vagy felfedve modositas).
--      A fel nem fedett igenyles a sajat ablakaval el (pl. 7 nap), es lejarat
--      utan ugyanugy visszaker a keszletbe. Igy az emlekezteto is csak valos
--      hataridot irhat.
--   3. Figyelmeztetes: kozos_kod_hibak_szama() (Sheet Osszesito 20. sor) es
--      kozos_kod_hibak() (lista): kozos kodos ajandek / drop partnerhatarido
--      nelkul, vagy olyan igenyles, ami a partner hatarideje elott jarna le.
--   4. egyszeri_kuldes_lista: uj, nem kotelezo p_felfedett_is (a pentek
--      Pixity levelhez: a felfedett kodra is); a lista lejaratot es linket is ad.
-- Tobbszor is lefuttathato.
-- =====================================================================

-- 1. A 4 Pixity igenyles: a partner valodi hatarideje
update public.claims c
set lejarat = o.bevalthato_ig
from public.offers o
where o.id = c.offer_id
  and o.nev = 'pixity-welcome-2026-11'
  and o.bevalthato_ig is not null
  and c.visszaadva is null
  and c.felfedve is not null
  and c.lejarat < o.bevalthato_ig;

-- 2. Szabaly: kozos kodos ajandek / drop lejarata >= a partner hatarideje
create or replace function public.claims_kozos_kod_lejarat()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_o public.offers%rowtype;
begin
  select * into v_o from public.offers where id = new.offer_id;
  -- Csak a felfedett kodnal: felfedeskor (vagy kesobb) a lejarat a partner hatarideje
  if found and v_o.kozos_kod is not null and v_o.tipus in ('welcome', 'drop')
     and v_o.bevalthato_ig is not null and new.felfedve is not null
     and new.lejarat < v_o.bevalthato_ig then
    new.lejarat := v_o.bevalthato_ig;
  end if;
  return new;
end;
$$;
drop trigger if exists claims_kozos_kod_lejarat on public.claims;
create trigger claims_kozos_kod_lejarat
  before insert or update of lejarat, felfedve on public.claims
  for each row execute function public.claims_kozos_kod_lejarat();

-- 3. Figyelmeztetes (csak olvas)
create or replace function public.kozos_kod_hibak()
returns table (ajanlat bigint, nev text, hiba text, db bigint)
language sql
stable
security definer
set search_path = public
as $$
  select o.id, o.nev, 'nincs partnerhatarido (bevalthato_ig)', 1::bigint
  from public.offers o
  where o.kozos_kod is not null and o.tipus in ('welcome', 'drop') and o.aktiv and o.bevalthato_ig is null
  union all
  select o.id, o.nev, 'felfedett kod a partner hatarideje elott jar le', count(*)
  from public.offers o join public.claims c on c.offer_id = o.id
  where o.kozos_kod is not null and o.tipus in ('welcome', 'drop') and o.bevalthato_ig is not null
    and c.visszaadva is null and c.felfedve is not null and c.lejarat > now() and c.lejarat < o.bevalthato_ig
  group by o.id, o.nev
$$;
revoke execute on function public.kozos_kod_hibak() from public, anon, authenticated;

create or replace function public.kozos_kod_hibak_szama()
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(db), 0)::bigint from public.kozos_kod_hibak()
$$;
revoke execute on function public.kozos_kod_hibak_szama() from public, anon, authenticated;

-- 4. Kezi kampany: a felfedett online kodra is (nem kotelezo parameter)
drop function if exists public.egyszeri_kuldes_lista(text, text, text, text[]);
create or replace function public.egyszeri_kuldes_lista(
  p_token text,
  p_kampany text,
  p_partner text,
  p_kodok text[],
  p_felfedett_is boolean default false
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lista json;
begin
  if not public.emlekezteto_token_ervenyes(p_token) then
    return json_build_object('hiba', 'nincs_jogosultsag');
  end if;
  if p_kampany !~ '^[a-z0-9-]{1,40}$' or coalesce(cardinality(p_kodok), 0) not between 1 and 100 then
    return json_build_object('hiba', 'hibas_adat');
  end if;

  with ervenyes as (
    select c.id, u.email, p.first_name, c.lejarat
    from public.claims c
    join public.profiles p on p.id = c.user_id
    join auth.users u on u.id = c.user_id
    where c.partner_slug = p_partner
      and c.tipus in ('welcome', 'drop')
      and upper(c.rovid_kod) = any (select upper(btrim(k)) from unnest(p_kodok) k)
      and c.visszaadva is null
      and c.bevaltva is null
      -- online kod: alapbol csak a meg fel nem fedett; p_felfedett_is: a felfedett is (pl. Pixity kozos kod)
      and (c.kod is null or c.felfedve is null or p_felfedett_is)
      and c.lejarat > now()
      and u.email is not null
      and not p.tesztelo
  ),
  naplozott as (
    insert into public.egyszeri_kuldesek (igenyles_id, kampany)
    select id, p_kampany from ervenyes
    on conflict (igenyles_id, kampany) do nothing
    returning igenyles_id
  )
  select coalesce(json_agg(json_build_object('igenyles', e.id, 'email', e.email, 'keresztnev', e.first_name,
           'lejarat_iso', e.lejarat, 'link', 'https://sidequestbp.hu/fiokom/#kod-' || e.id)), '[]'::json)
  into v_lista
  from ervenyes e join naplozott n on n.igenyles_id = e.id;

  return json_build_object('lista', v_lista);
end;
$$;
revoke execute on function public.egyszeri_kuldes_lista(text, text, text, text[], boolean) from public;
grant execute on function public.egyszeri_kuldes_lista(text, text, text, text[], boolean) to anon;

-- 5. Ellenorzes (csak olvas)
select json_build_object(
  'pixity_lejaratok', (select json_agg(to_char(c.lejarat at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI') order by c.igenyelve)
                       from public.claims c join public.offers o on o.id = c.offer_id where o.nev = 'pixity-welcome-2026-11'),
  'pixity_szabad', (select public.ajanlat_szabad(id) from public.offers where nev = 'pixity-welcome-2026-11'),
  'figyelmeztetes', public.kozos_kod_hibak_szama(),
  'token_nelkul', public.egyszeri_kuldes_lista('rossz-token', 'x', 'pixity', array['X'])
) as pixity_lejarat;
