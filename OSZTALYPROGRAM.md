# Osztályprogram (/osztalyprogram/)

A helyek a `src/data/osztalyprogram.json` fájlban vannak, egy objektum egy hely, a fájlbeli sorrendben jelennek meg.
**Új hely:** másolj le egy meglévő objektumot, írd át (`id` egyedi, kisbetűs; `group`: `"egesz"` vagy `"fel"`; `partnerId` a partners.json `slug`-ja, ha van fotója; ha nem partner, `kep`: a fotó fájlneve a `public/venues/`-ből (pl. `"pannon-paintball.webp"`; új fotót a `scripts/helyszinek.mjs` készít, a forrás a `kepek-eredeti/`-be kerül); `capacity` csak ha van létszámkorlát), és tedd a helyére a listában.
**Módosítás:** írd át a mezőt; **törlés:** töröld az objektumot. A főoldalon ezek sehol nem jelennek meg.
A kérések a Supabase `osztalykeresek` táblájába kerülnek, az e-maileket a sidequestbp@gmail.com Apps Scriptje küldi, a Sheetben az „Osztálykérések” fülön látszanak.
