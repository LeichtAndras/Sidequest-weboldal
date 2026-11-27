-- =====================================================================
-- Tesztelonek: a SAJAT igenylesei es beváltásai torlese (2026-11-27), hogy
-- ujra bevalthasson (a napi limit is nullazodik) es ujra valaszthasson
-- ajandekot. MEG NEM FUTOTT: a user OK-ja utan, elotte rollbackes probaval.
--
-- Csak tesztelo (profiles.tesztelo) hivhatja, es csak a sajat sorait torli.
-- Az eles szabalyokhoz (napi limit, napok, keret) nem nyul. A hozza rendelt
-- kodbank kodok visszakerulnek a kodbankba. A Fiókom oldalon egy gomb hivja,
-- ami csak tesztelonek latszik.
-- =====================================================================
create or replace function public.teszt_bevaltasok_torlese()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_db integer;
begin
  if v_uid is null then
    return json_build_object('statusz', 'nincs_belepve');
  end if;

  if not coalesce((select tesztelo from public.profiles where id = v_uid), false) then
    return json_build_object('statusz', 'nem_tesztelo');
  end if;

  update public.code_pool k set assigned_to = null, assigned_at = null
  from public.claims c
  where c.user_id = v_uid and c.kod = k.code and c.partner_slug = k.partner_slug;

  delete from public.claims where user_id = v_uid;
  get diagnostics v_db = row_count;

  return json_build_object('statusz', 'ok', 'torolve', v_db);
end;
$$;
revoke execute on function public.teszt_bevaltasok_torlese() from public, anon;
grant execute on function public.teszt_bevaltasok_torlese() to authenticated;
