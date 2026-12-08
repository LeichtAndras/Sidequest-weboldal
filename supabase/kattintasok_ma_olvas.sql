-- CSAK OLVAS: a mai (budapesti nap) kattintasnaplo sorai, idorendben.
-- A tabla csak partnert, gombot es idot tarol, ezert a sor nem mondja meg,
-- melyik eszkozrol jott: a helyi teszteles idoablaka alapjan lehet azonositani.
select k.id,
       k.partner_slug,
       k.gomb,
       to_char(k.ido at time zone 'Europe/Budapest', 'HH24:MI:SS') as ido_bp
from public.kattintasok k
where k.ido >= date_trunc('day', now() at time zone 'Europe/Budapest') at time zone 'Europe/Budapest'
order by k.ido;
