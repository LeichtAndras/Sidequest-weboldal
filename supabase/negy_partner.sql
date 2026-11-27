-- =====================================================================
-- Uj beváltás a SugárMozinál, a TimeHeistnel, a Szelfimúzeumnál es a Base
-- Barnal (2026-11-27). MEG NEM FUTOTT: a user OK-ja utan, elotte rollbackes
-- probaval. Az alap ajanlatuk (10-20%) mar aktiv az adatbazisban, a
-- beváltási elotag is megvan (SM, TH, SZ, BB); csak a szerver kapcsolo kell.
-- Az elo oldalon (main) nincs hatasa: ott ezek a helyek a regi lepeseket
-- mutatjak, es a bongeszo nem hivja a Supabase-t. A partners.json ujBevaltas
-- kapcsolojaval egyutt (push) el.
-- =====================================================================
update public.partners set uj_bevaltas = true
where slug in ('sugarmozi', 'timeheist', 'szelfimuzeum', 'base-bar');

-- Ellenorzes (csak olvas): a bekapcsolt helyek es az alap ajanlatuk
select p.slug, p.uj_bevaltas, o.id as alap_ajanlat, o.szoveg, o.aktiv
from public.partners p
left join public.offers o on o.partner_slug = p.slug and o.tipus = 'alap'
where p.slug in ('sugarmozi', 'timeheist', 'szelfimuzeum', 'base-bar')
order by p.slug;
