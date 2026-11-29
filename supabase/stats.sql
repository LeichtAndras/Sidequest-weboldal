-- =====================================================================
-- SideQuest attekintes egy lekerdezesben. CSAK OLVAS, semmit nem modosit.
-- Supabase -> sidequest projekt -> SQL Editor -> Run. Egy sor, egy JSON.
--
-- Budapesti ido szerint: "ma" = a mai budapesti nap, "7 nap" = ma es az
-- elotte levo 6 nap. A tesztelo fiokok (profiles.tesztelo) es a PROBA-
-- ajanlatok kimaradnak; a tesztelok szama kulon latszik.
-- A funnel (popup, elkezdte) nev nelkuli esemeny; lasd lent a 'funnel' reszt.
--
-- Ami NINCS benne, mert nem a Supabase-ben van: a fooldal "Ne maradj le az
-- új helyekről" feliratkozasa (Tally urlap, b5Px4o), azt a Tally feluleten
-- latod.
-- =====================================================================
with
ma as (select (now() at time zone 'Europe/Budapest')::date as nap),
tesztelo as (select id from public.profiles where tesztelo),
c as (
  -- Igenylesek: tesztelo fiokok es PROBA ajanlatok nelkul. Az anonim
  -- (belepes nelkuli) beváltásoknak nincs user_id-juk, ezek benne maradnak.
  select c.*, (c.igenyelve at time zone 'Europe/Budapest')::date as ig_nap,
         (c.bevaltva at time zone 'Europe/Budapest')::date as bev_nap,
         coalesce(o.mod, p.mode) as mod
  from public.claims c
  left join public.offers o on o.id = c.offer_id
  left join public.partners p on p.slug = c.partner_slug
  where (c.user_id is null or c.user_id not in (select id from tesztelo))
    and coalesce(o.nev, '') not ilike 'PROBA%'
),
ajanlat as (
  select o.*, public.ajanlat_szabad(o.id) as szabad
  from public.offers o
  where o.aktiv and o.nev not ilike 'PROBA%'
),
online_partner as (
  select distinct partner_slug from public.offers
  where mod = 'online_kod' and aktiv and partner_slug not ilike 'proba%'
)
select json_build_object(
  'mikor', to_char(now() at time zone 'Europe/Budapest', 'YYYY-MM-DD HH24:MI') || ' (Budapest)',

  -- Regisztralt: kitoltotte a profilt (nev, 16 ev, adatkezeles)
  'regisztraltak', (
    select json_build_object(
      'osszesen', count(*) filter (where not p.tesztelo),
      'ma', count(*) filter (where not p.tesztelo and (p.created_at at time zone 'Europe/Budapest')::date = ma.nap),
      'utolso_7_nap', count(*) filter (where not p.tesztelo and (p.created_at at time zone 'Europe/Budapest')::date > ma.nap - 7),
      'tesztelok_kulon', count(*) filter (where p.tesztelo),
      'belepett_de_profil_nelkul', (select count(*) from auth.users u
                                     where not coalesce(u.is_anonymous, false)
                                       and not exists (select 1 from public.profiles x where x.id = u.id))
    )
    from public.profiles p, ma
  ),

  'drop_ertesites_kerik', (select count(*) from public.profiles where drop_notify and not tesztelo),
  'heti_tippek_feliratkozok', (select count(*) from public.profiles where marketing_opt_in and not tesztelo),

  -- Udvozlo ajandek partnerenkent
  'udvozlo_ajandekok', (
    select coalesce(json_agg(sor order by sor->>'partner'), '[]'::json) from (
      select json_build_object(
        'partner', pr.slug,
        'valasztott', (select count(*) from c where c.tipus = 'welcome' and c.partner_slug = pr.slug),
        'bevaltott', (select count(*) from c where c.tipus = 'welcome' and c.partner_slug = pr.slug
                        and c.bevaltva is not null and c.visszaadva is null),
        'visszaadott', (select count(*) from c where c.tipus = 'welcome' and c.partner_slug = pr.slug
                          and c.visszaadva is not null),
        'lejart', (select count(*) from c where c.tipus = 'welcome' and c.partner_slug = pr.slug
                     and c.bevaltva is null and c.visszaadva is null and c.lejarat < now()),
        'keszlet_maradt', (select sum(a.szabad) from ajanlat a where a.tipus = 'welcome' and a.partner_slug = pr.slug)
      ) as sor
      from public.partners pr
      where pr.slug not ilike 'proba%' and (exists (select 1 from ajanlat a where a.tipus = 'welcome' and a.partner_slug = pr.slug)
         or exists (select 1 from c where c.tipus = 'welcome' and c.partner_slug = pr.slug))
    ) x
  ),

  -- Dropok partnerenkent
  'dropok', (
    select coalesce(json_agg(sor order by sor->>'partner'), '[]'::json) from (
      select json_build_object(
        'partner', pr.slug,
        'igenyelt_kod', (select count(*) from c where c.tipus = 'drop' and c.partner_slug = pr.slug),
        'bevaltott', (select count(*) from c where c.tipus = 'drop' and c.partner_slug = pr.slug
                        and c.bevaltva is not null and c.visszaadva is null),
        'keszlet_maradt', (select sum(a.szabad) from ajanlat a where a.tipus = 'drop' and a.partner_slug = pr.slug)
      ) as sor
      from public.partners pr
      where pr.slug not ilike 'proba%' and (exists (select 1 from ajanlat a where a.tipus = 'drop' and a.partner_slug = pr.slug)
         or exists (select 1 from c where c.tipus = 'drop' and c.partner_slug = pr.slug))
    ) x
  ),

  -- BEVÁLTOM a pultnal (helyszini partnerek): alap, ajandek es drop egyutt
  'helyszini_bevaltasok', (
    select coalesce(json_agg(json_build_object(
             'partner', partner_slug, 'osszesen', osszesen, 'utolso_7_nap', het,
             'ebbol_alap', alap, 'ebbol_ajandek', ajandek, 'ebbol_drop', dropp, 'ebbol_belepes_nelkul', anonim)
           order by osszesen desc, partner_slug), '[]'::json)
    from (
      select c.partner_slug,
             count(*) as osszesen,
             count(*) filter (where c.bev_nap > ma.nap - 7) as het,
             count(*) filter (where c.tipus = 'alap') as alap,
             count(*) filter (where c.tipus = 'welcome') as ajandek,
             count(*) filter (where c.tipus = 'drop') as dropp,
             count(*) filter (where c.user_id is null) as anonim
      from c, ma
      where c.bevaltva is not null and c.visszaadva is null and c.mod = 'helyszini'
        and c.partner_slug not ilike 'proba%'
      group by c.partner_slug
    ) x
  ),

  -- Online kodos partnerek (Pixity, Rage Room): kiadott kod es kattintasok.
  -- A sima kedvezmenyuk kozos kod (SIDEQUEST10), annak nincs keszlete.
  'online_kodos', (
    select coalesce(json_agg(json_build_object(
             'partner', op.partner_slug,
             'kiadott_kod', (select count(*) from c where c.partner_slug = op.partner_slug
                               and c.kod is not null and c.visszaadva is null),
             'kiadott_kod_7_nap', (select count(*) from c, ma where c.partner_slug = op.partner_slug
                                     and c.kod is not null and c.visszaadva is null and c.ig_nap > ma.nap - 7),
             'kod_masolas_katt', (select count(*) from public.kattintasok k where k.partner_slug = op.partner_slug and k.gomb = 'masolas'),
             'foglalas_link_katt', (select count(*) from public.kattintasok k where k.partner_slug = op.partner_slug and k.gomb = 'foglalas')
           ) order by op.partner_slug), '[]'::json)
    from online_partner op
  ),

  -- Funnel: popup -> regisztracio elkezdve -> regisztracio kesz.
  -- A popup es az elkezdes a funnel_esemenyek tablabol jon (nev es user
  -- nelkul, ezert soronkent nem szurheto); a tesztelo eszkozok 2026-11-28
  -- ota nem kuldik (src/fiok/funnel.ts). A "kesz" a profilokbol jon,
  -- tesztelok nelkul (pontos). Konverzio: az elozo lepes szazalekaban.
  'funnel', (
    select json_object_agg(idoszak, json_build_object(
             'popup', popup, 'elkezdte', elkezdte, 'befejezte', befejezte,
             'elkezdte_a_popupbol_pct', round(100.0 * elkezdte / nullif(popup, 0), 1),
             'befejezte_az_elkezdokbol_pct', round(100.0 * befejezte / nullif(elkezdte, 0), 1),
             'befejezte_a_popupbol_pct', round(100.0 * befejezte / nullif(popup, 0), 1))
           order by sorrend)
    from (
      select i.idoszak, i.sorrend,
             (select count(*) from public.funnel_esemenyek f
               where f.esemeny = 'popup_shown' and (f.ido at time zone 'Europe/Budapest')::date >= i.tol) as popup,
             (select count(*) from public.funnel_esemenyek f
               where f.esemeny = 'registration_started' and (f.ido at time zone 'Europe/Budapest')::date >= i.tol) as elkezdte,
             (select count(*) from public.profiles p
               where not p.tesztelo and (p.created_at at time zone 'Europe/Budapest')::date >= i.tol
                 -- csak a funnel meres indulasa (elso esemeny) utan, kulonben >100%
                 and p.created_at >= (select min(ido) from public.funnel_esemenyek)) as befejezte
      from ma, lateral (values
        ('ma', 1, ma.nap),
        ('utolso_7_nap', 2, ma.nap - 6),
        ('osszesen', 3, date '2000-01-01')
      ) as i (idoszak, sorrend, tol)
    ) x
  ),

  -- A tobbi partner foglalasi link kattintasai (pl. Baltadobálás, Magic Rooms)
  'foglalas_link_katt_tobbi', (
    select coalesce(json_object_agg(partner_slug, db), '{}'::json) from (
      select k.partner_slug, count(*) as db from public.kattintasok k
      where k.gomb = 'foglalas' and k.partner_slug not in (select partner_slug from online_partner)
        and k.partner_slug not ilike 'proba%'
      group by k.partner_slug
    ) x
  )
) as attekintes;
