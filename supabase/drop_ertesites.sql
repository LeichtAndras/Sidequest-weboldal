-- =====================================================================
-- "Szólj e-mailben, ha új drop indul" (2026-11-28). MEG NEM FUTOTT: a user
-- OK-ja utan, elotte rollbackes probaval. Tobbszor is lefuttathato.
--
--   1. profiles.drop_notify: kert-e e-mailt az uj dropokrol. Ures: meg nem
--      dontott (a kapcsolo az /ajandek/ "Most nem kérek ajándékot" utan
--      alapbol be van kapcsolva, es az ott mentodik).
--   2. drop_ertesites_beallitasa(be): a belepett user a sajat profiljan
--      allitja (az /ajandek/ megerositesen es a Fiókomban).
-- E-mail kuldes meg nincs; a lista lent (3.), csak olvas.
-- =====================================================================

-- 1. Uj oszlop
alter table public.profiles add column if not exists drop_notify boolean;

-- 2. A sajat beallitas mentese
create or replace function public.drop_ertesites_beallitasa(p_be boolean)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return json_build_object('statusz', 'nincs_belepve');
  end if;
  update public.profiles set drop_notify = p_be where id = auth.uid();
  if not found then
    return json_build_object('statusz', 'nincs_profil');
  end if;
  return json_build_object('statusz', 'ok');
end;
$$;
revoke execute on function public.drop_ertesites_beallitasa(boolean) from public, anon;
grant execute on function public.drop_ertesites_beallitasa(boolean) to authenticated;

-- 3. Ellenorzes (csak olvas)
select json_build_object(
  'oszlop', exists (select 1 from information_schema.columns where table_name = 'profiles' and column_name = 'drop_notify'),
  'kerik', (select count(*) from public.profiles where drop_notify)
) as drop_ertesites;

-- ---------------------------------------------------------------------
-- Lista az e-mailhez (csak olvas, kesobb, amikor lesz kuldes):
-- select u.email, p.first_name, p.created_at at time zone 'Europe/Budapest' as regisztralt
-- from auth.users u join public.profiles p on p.id = u.id
-- where p.drop_notify
-- order by p.created_at;
-- ---------------------------------------------------------------------
