-- =====================================================================
-- Beváltás plusz adata, Rage Room kozos kod, teszt es nem partner elrejtes
-- (2026-11-26). MEG NEM FUTOTT: csak a user OK-ja utan, elotte rollbackes
-- probaval (az egesz egy tranzakcio). Tobbszor is lefuttathato.
--
--   1. claims.letszam, claims.vegosszeg: a "pultnál vagyok" megerositesben
--      megadott letszam (Baltadobálás, Leonoria Kvízbox) vagy a kasszanal
--      kapott vegosszeg kedvezmeny elott, Ft (Yoáron). A havi elszamolashoz.
--      partners.extra_mezo: melyik helyen melyik mezo jar (a partners.json
--      extraField-je), hogy a szerver ellenorizze.
--   2. bevaltas_adat(): a beváltás utan a kliens ezzel menti a plusz adatot.
--      Csak a sajat (belepve) vagy anonim (belepes nelkul) friss, 10 percen
--      beluli beváltásra, egyszer, ervenyes tartomanyban, a hely mezojevel.
--      A meglevo beváltó fuggvenyekhez NEM nyul (azonos szignatura marad).
--   3. admin_bevaltasok(): +letszam, +vegosszeg (a supabase/anonim.sql
--      valtozata, csak a ket mezovel bovul).
--   4. A "PROBA Helyszíni" teszt ajandek ki (aktiv = false, nem torles).
--   5. Indoor Budapest, Top Padel: ha a partnerek kozott vannak, active =
--      false (nem torles). A 2026-11-26-i kinalatban egyik sem szerepelt.
--   6. Rage Room: kozos kod SIDEQUEST10 (mint a Pixity), korlat nelkul, es
--      a szerver kapcsolo be. Az elo oldalon nincs hatasa, amig a
--      partners.json ujBevaltas kapcsoloja nincs elesitve (push).
--   7. Leonoria Kvízbox es Yoáron: a szerver kapcsolo be (launch lista).
--   8. Kattintasnaplo (kattintasok tabla, kattintas_naplo RPC): Pixity,
--      Rage Room, Magic Rooms Masolas / Foglalás gombja.
-- =====================================================================

-- 1. Uj mezok
alter table public.claims add column if not exists letszam smallint;
alter table public.claims add column if not exists vegosszeg integer;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'claims_letszam_tartomany') then
    alter table public.claims add constraint claims_letszam_tartomany check (letszam is null or letszam between 1 and 30);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'claims_vegosszeg_tartomany') then
    alter table public.claims add constraint claims_vegosszeg_tartomany check (vegosszeg is null or vegosszeg between 1 and 9999999);
  end if;
end $$;

alter table public.partners add column if not exists extra_mezo text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'partners_extra_mezo') then
    alter table public.partners add constraint partners_extra_mezo check (extra_mezo is null or extra_mezo in ('letszam', 'ar'));
  end if;
end $$;

update public.partners set extra_mezo = 'letszam' where slug in ('baltadobalas', 'leonoria-kvizbox');
update public.partners set extra_mezo = 'ar' where slug = 'yoaron';

-- 2. A plusz adat mentese a beváltás utan
create or replace function public.bevaltas_adat(p_igenyles uuid, p_letszam integer default null, p_vegosszeg integer default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_c public.claims%rowtype;
  v_mezo text;
begin
  select * into v_c from public.claims where id = p_igenyles;
  if not found then
    return json_build_object('statusz', 'nincs_igenyles');
  end if;

  -- Belepve csak a sajat, belepes nelkul csak az anonim beváltás
  if auth.uid() is not null then
    if v_c.user_id is distinct from auth.uid() then
      return json_build_object('statusz', 'nincs_igenyles');
    end if;
  elsif not (v_c.anonim and v_c.user_id is null) then
    return json_build_object('statusz', 'nincs_igenyles');
  end if;

  -- Csak friss (10 percen beluli) beváltás, es csak egyszer
  if v_c.bevaltva is null or v_c.bevaltva < now() - interval '10 minutes' then
    return json_build_object('statusz', 'lejart');
  end if;
  if v_c.letszam is not null or v_c.vegosszeg is not null then
    return json_build_object('statusz', 'mar_megadva');
  end if;

  select extra_mezo into v_mezo from public.partners where slug = v_c.partner_slug;
  if v_mezo = 'letszam' and p_letszam between 1 and 30 and p_vegosszeg is null then
    update public.claims set letszam = p_letszam where id = v_c.id;
  elsif v_mezo = 'ar' and p_vegosszeg between 1 and 9999999 and p_letszam is null then
    update public.claims set vegosszeg = p_vegosszeg where id = v_c.id;
  else
    return json_build_object('statusz', 'ervenytelen');
  end if;

  return json_build_object('statusz', 'ok');
end;
$$;
revoke execute on function public.bevaltas_adat(uuid, integer, integer) from public;
grant execute on function public.bevaltas_adat(uuid, integer, integer) to anon, authenticated;

-- 3. Admin lista: +letszam, +vegosszeg
create or replace function public.admin_bevaltasok(p_partner text, p_honap date)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.admin_e() then
    return json_build_object('statusz', 'nem_admin');
  end if;

  return json_build_object(
    'statusz', 'ok',
    'sorok', coalesce((
      select json_agg(
        json_build_object(
          'kod', coalesce(c.kod, c.rovid_kod),
          'datum', to_char(c.bevaltva at time zone 'Europe/Budapest', 'YYYY-MM-DD'),
          'ido', to_char(c.bevaltva at time zone 'Europe/Budapest', 'HH24:MI'),
          'szoveg', c.szoveg,
          'tipus', c.tipus,
          'keresztnev', p.first_name,
          'anonim', c.anonim,
          'letszam', c.letszam,
          'vegosszeg', c.vegosszeg
        )
        order by c.bevaltva
      )
      from public.claims c
      left join public.profiles p on p.id = c.user_id
      where c.partner_slug = p_partner
        and c.bevaltva is not null
        and date_trunc('month', c.bevaltva at time zone 'Europe/Budapest')::date = date_trunc('month', p_honap)::date
    ), '[]'::json)
  );
end;
$$;
revoke execute on function public.admin_bevaltasok(text, date) from public, anon;
grant execute on function public.admin_bevaltasok(text, date) to authenticated;

-- 4. A teszt ajandek ki a listabol (nem torles)
update public.offers set aktiv = false where tipus = 'welcome' and partner_slug = 'proba-hely';

-- 5. Nem partnerek elrejtese, ha szerepelnek (nem torles)
update public.partners set active = false
where slug ilike '%indoor%' or slug ilike '%padel%' or name ilike '%indoor budapest%' or name ilike '%top padel%';

-- 6. Rage Room: kozos kod, korlat nelkul (az ajanlat_szabad kozos kodnal 1000000-et ad)
update public.offers set kozos_kod = 'SIDEQUEST10' where partner_slug = 'rage-room-budapest' and tipus = 'alap';
update public.partners set uj_bevaltas = true where slug = 'rage-room-budapest';

-- 7. Launch partnerlista: az uj beváltás a Leonoria Kvízboxnal (letszam) es a
--    Yoáronnal (vegosszeg) is. Az elo oldalon a partners.json ujBevaltas
--    kapcsoloja (push) kapcsolja be a gombot; a szerver eddig is csak ezt nezi.
update public.partners set uj_bevaltas = true where slug in ('leonoria-kvizbox', 'yoaron');

-- 8. Kattintasnaplo: online kodos es kozlemenyes helyeknel (Pixity, Rage Room,
--    Magic Rooms) a Masolas es a Foglalás gomb. Csak partner, gomb, ido:
--    szemelyes adat (user ID, IP) nincs. A user semmit nem lat belole;
--    olvasni csak a Supabase feluleten (vagy service role-lal) lehet.
create table if not exists public.kattintasok (
  id bigint generated always as identity primary key,
  partner_slug text not null references public.partners (slug),
  gomb text not null check (gomb in ('masolas', 'foglalas')),
  ido timestamptz not null default now()
);
create index if not exists kattintasok_partner_ido on public.kattintasok (partner_slug, ido);

alter table public.kattintasok enable row level security;
revoke all on public.kattintasok from anon, authenticated;

create or replace function public.kattintas_naplo(p_partner text, p_gomb text)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_gomb not in ('masolas', 'foglalas') then
    return json_build_object('statusz', 'ervenytelen');
  end if;
  if not exists (select 1 from public.partners where slug = p_partner and active) then
    return json_build_object('statusz', 'ervenytelen');
  end if;
  insert into public.kattintasok (partner_slug, gomb) values (p_partner, p_gomb);
  return json_build_object('statusz', 'ok');
end;
$$;
revoke execute on function public.kattintas_naplo(text, text) from public;
grant execute on function public.kattintas_naplo(text, text) to anon, authenticated;
