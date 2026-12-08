# Élesítés előtti ellenőrzőlista

Az új kedvezményrendszer (alap / welcome / drop) élesítése előtt ezeket kell
kitakarítani vagy átállítani. Ha teszteléshez új adat kerül az adatbázisba,
ide is fel kell írni.

Az élő oldal (sidequestbp.hu) ugyanazt a Supabase projektet használja
(`sidequest`, `qkmzf…`), mint a fejlesztés. Ami itt van, az éles adatbázis.

## 0. Szabályok, amíg nincs élesítés

- **Push csak a user kifejezett engedélyével.** A push azonnal élesít
  (GitHub Pages deploy).
- **Az élő oldalon semmi új nem látszhat**, amíg a user nem mondja.
- **`?uj=1` az élő oldalon csak belépett tesztelőnek működik**
  (`profiles.tesztelo = true`). Fejlesztői szerveren (`npm run dev`,
  localhost) mindenkinek. Mindenki más az élő oldalon `?uj=1`-gyel is a
  régi oldalt kapja. (Lásd `src/fiok/kapcsolo.ts`.) A tesztelő a
  `/fiokom/` oldalon lép be.
- **Kikapcsolt `ujBevaltas` mellett az élő oldalon:** nincs regisztrációs
  popup, nincs drop-kártya, nincs „Drop” pirula, nincs új jelvény vagy
  gomb, és a sima látogató böngészője nem hívja a Supabase-t.

### Minden push előtt: bizonyíték a usernek

A push előtt meg kell mutatni:

- [ ] `npm run build` kimenete, hiba nélkül.
- [ ] Az előrenderelt HTML-ben (`dist/index.html`, egy partneroldal) nincs
      új elem: `grep -c "fiok-pirula\|bev-blokk\|fiok-retes\|drop-" dist/index.html` → 0.
- [ ] Az éles buildet nem-localhost címen kiszolgálva (pl. a gép LAN címén,
      `vite preview --host`), kijelentkezett látogatóként:
      - `?uj=1` nélkül: régi oldal, nincs Supabase-kérés.
      - `?uj=1`-gyel: ugyanúgy régi oldal, nincs Supabase-kérés.
      - Képernyőkép mindkettőről.
- [ ] Belépett tesztelőként `?uj=1`-gyel az új rendszer látszik.

## Automatikus éjféli élesítés (2026-11-28 00:00, Budapest)

**Hogyan működik:** a push után a `main`-en két verzió van egy buildben
(`scripts/ket-verzio.mjs`, a GitHub Actions a régi oldalt, `ce6fe4a`, is
megépíti). Minden HTML oldal fejében egy kis szkript az első rajzolás előtt
dönt: `src/data/eles.json` `elesTol` (2026-11-27T23:00:00Z = 00:00 Budapest)
előtt a régi oldal, bájtra ugyanaz, mint eddig, 0 Supabase-hívással; utána az
új. `?uj=1` (tesztelő) már előtte az újat mutatja. Ami éjfél előtt nyílt meg,
a következő betöltéskor vált.

- **Kapcsolók** (mind az `elesTol`-hoz kötve): az oldal verziója
  (UJ_DESIGN_ELES, a HTML fejben), `FOMO_ELES` (`src/fiok/fomo.ts`), a
  partnerek `ujBevaltas` kapcsolói (`src/fiok/kapcsolo.ts`). A szerver
  ugyanekkor nyit: `public.eles_van()` (`supabase/indulas_ejfel.sql`), nem
  cron.
- **Vész-kapcsoló:** `src/data/eles.json` `elesTol` távoli dátumra (pl.
  `2099-01-01T00:00:00Z`), commit, push: mindenki a régi oldalt kapja. A
  szerveren ugyanígy a `public.eles_van()` dátuma (SQL, OK után).
- **Takarítás időzítve (pg_cron):** 23:55-kor `sq-takaritas` (a
  `teszt_torles.sql` 1. része: tesztelők, köztük a user Pixity-választása, a
  21 fiók nélküli, az anonim teszt beváltások, sorszámok, kattintások,
  funnel), 23:58-kor `sq-ellenorzes` (ellenőrző sor az `indulas_naplo`
  táblába). Mindkettő egyszer fut, aztán törli a saját ütemezését.
- A Padel King éjféltől él (Mai Drop, /drop/, fejléc gomb, partner oldal,
  sitemap), ideiglenesen telefonos foglalással; a kódra váltás lent.

### Reggeli ellenőrzés (nov. 28.)

1. [ ] Az ellenőrző sor: `select ido, lepes, adat from public.indulas_naplo order by ido;`
   Elvárt: `takaritas` (maradt_igenyles 0), `ellenorzes` rendben = true
   (Pixity 40% 4, Balta 50% 10, Padel 20, igénylések 0, mai számok 0). És:
   `select jobname from cron.job where jobname like 'sq-%';` üres.
2. [ ] Az oldal telefonon az Instagram böngészőjében (linkből): új
   kinézet, Mai Drop a Baltadobálással, a regisztrációs pop-up.
3. [ ] Egy valódi BEVÁLTOM (pl. Baltadobálás belépés nélkül) a pultnál.
4. [ ] Az admin oldalon (`/admin/`, Mérés) megjelenik a beváltás: idő,
   partner, típus, kód (BD-…), létszám.
5. [ ] Újraregisztrálok (a régi fiókom 2026-11-27 este törölve lett), és ha
   kell, tesztelő jelölés: az SQL-t előbb megmutatod, csak az OK-om után fut
   (`update public.profiles set tesztelo = true where id = (select id from auth.users where email = '<az e-mail címem>');`).

### Élesítés után

- [ ] **Google Sheet szinkron** (a mérés most az admin oldal CSV-jében van).
- [ ] **Padel King: telefonos foglalásról kódra (Playtomic)**, ha a partner
  kész. Ez adatváltozás, nem build: az `offers.foglalas` mező (lásd a mintát
  a `supabase/indulas_ejfel.sql`-ben), SQL, OK után. A Padel King éjféltől
  él, ideiglenesen telefonos foglalással (+36 30 012 1489), a Playtomic link
  sehol nincs az oldalon. A `padel_king_teszt.sql` C része ne fusson.
- [ ] **SEO kör** (meta leírások, partner oldalak, sitemap).
- [ ] A két verzió kivezetése (`ket-verzio.mjs` és a régi build a
  workflow-ból), ha már nem kell a vész-kapcsoló.

## Indulás: 2026. nov. 27. (péntek) este, frissítve 2026-11-27

**Élesítés péntek este, csak a user „mehet élesbe” üzenete után.** Addig minden lokálisan, az
`uj-design` ágon. A push azonnal élesít (GitHub Actions → GitHub Pages, kb.
1 perc); preview deploy nincs.

### Mi megy ki

A `main`-re az `uj-design` ág kerül (benne a `kedvezmeny-rendszer` ág is):
a `main` (`ce6fe4a`) feletti összes commit (`git log origin/main..uj-design`, 2026-11-27-én 39), plusz egy merge commit.

- **Új kedvezményrendszer** (fiók, beváltás a weboldalon, üdvözlő ajándék,
  drop, Fiókom, admin lista CSV-vel, kasszai kódképernyő).
- **Új design**: alapból a világos „Égbolt” háttér (`data-bg="feher"
  data-bgv="1"`), új logó, közös márka-háttér az ablakoknál és a dropnál,
  új kódképernyő az oldal kártya-stílusával.
- **Partner oldal** egységes szerkezettel: Mi ez → Kedvezmény (mire,
  meddig, feltétel) → Így működik (számozott lépések, a gomb a lépésben) →
  cím + Útvonal → Megosztás.
- **Launch partnerlista**:

  | Partner | Típus |
  |---|---|
  | Sugár Bowling | pultnál beváltós (① pályafoglalás ↗ ② BEVÁLTOM) |
  | Baltadobálás | pultnál beváltós, létszámmal (① foglalás ↗ ② BEVÁLTOM) |
  | Leonoria Kvízbox | pultnál beváltós, létszámmal |
  | Yoáron | pultnál beváltós, végösszeggel (Ft) |
  | Pixity | online kód (SIDEQUEST10; aktív ajándéknál SIDEQUEST40 kiemelve) |
  | Rage Room Budapest | online kód (SIDEQUEST10, csomagfeltételekkel) |
  | Magic Rooms | közleményes (1KVD25 az utalás közleményébe) |
  | SugárMozi | pultnál beváltós (① Jegyfoglalás ↗ ② BEVÁLTOM; „Csak a pénztárban vásárolt jegyre…”) |
  | TimeHeist | pultnál beváltós (① időpontfoglalás ↗ ② BEVÁLTOM) |
  | Szelfimúzeum | pultnál beváltós (① Jegyvásárlás ↗ ② BEVÁLTOM; „Csak a pénztárban vásárolt jegyre érvényes.”) |
  | Base Bar | pultnál beváltós (BEVÁLTOM, alatta Asztalfoglalás ↗) |

- **Kattintásnapló**: Pixity, Rage Room, Magic Rooms Másolás / Foglalás
  (csak partner, gomb, idő; személyes adat nincs).

**Az adatbázis már kész, a pushkor nem változik**: `indulas.sql`
(2026-11-21), `anonim.sql` (2026-11-22), `bevaltas_extra.sql` (2026-11-27:
létszám / végösszeg, `bevaltas_adat`, admin lista bővítése, PROBA ajándék ki,
Rage Room közös kód, Leonoria és Yoáron szerver kapcsoló, kattintásnapló).
Mindegyik előtt rollbackes próba; utána az élő oldal bájtra azonos maradt,
0 Supabase-hívással.

Ajándékok és akció (az adatbázisban, már élnek): **Baltadobálás 50%** (10 db,
csak H–Cs, nov. 30. – dec. 3.), **Pixity 40%** (`SIDEQUEST40`, 4 db, 14 nap,
legkésőbb dec. 20.), **Baltadobálás alap 25% dec. 6-ig**, utána 10%. Nincs
kezdő dátum: a push az indulás.

### Sorrend

0. [x] **A négy új pultnál beváltós hely szerver kapcsolója**:
   `supabase/negy_partner.sql` (SugárMozi, TimeHeist, Szelfimúzeum, Base Bar
   `uj_bevaltas = true`). 2026-11-27-én lefutott (a user OK-jával, előtte
   rollbackes próba); utána az élő oldal 22 oldala két szélességben bájtra
   azonos, 0 Supabase-hívás.
1. [ ] **Teszt adatok törlése**: `supabase/teszt_torles.sql` (a user
   2026-11-27-én jóváhagyta; péntek este, **közvetlenül az élesítés előtt**
   fut, korábban nem): előbb a 0. rész (csak olvas), aztán rollbackes
   próba, aztán futtatás. Ellenőrzés a 2. résszel: maradt igénylés 0, Pixity 40% szabad
   = 4, Baltadobálás 50% szabad = 10.
2. [ ] **A `main` behúzása**: `git switch uj-design && git merge origin/main`.
   Ütközés a `src/data/partners.json`-ban (a `ce6fe4a` TimeHeist-leírás):
   a feloldás az `uj-design` változata (a user jóváhagyta), abban már
   ugyanez a leírás van
   (`git checkout --ours src/data/partners.json && git add … && git commit`).
3. [ ] **Build és ellenőrzés** (lásd D): `npm run build`, a helyi build
   `vite preview --host`-tal, képernyőképek 393 és 1280 px-en.
4. [ ] **„Mehet élesbe” a usertől.**
5. [ ] **Push**: `git push origin uj-design:main` (a merge után gyors
   előrelépés). A GitHub Actions „Deploy to GitHub Pages” fut, kb. 1 perc.
6. [ ] **Élesítés utáni ellenőrzés** (lásd E).
7. [x] **Padel King**: éjféltől él, ideiglenesen telefonos foglalással (lásd
   fent, „Automatikus éjféli élesítés”). A kódra váltás az „Élesítés után” listán.

### C) Ami nem élesedik, nyitott pontok

- **Padel King Savoya** (2026-11-27): a partner és a drop az adatbázisban van
  (`supabase/padel_king.sql` lefutott, előtte rollbackes próba; 25%, 20 db,
  péntektől vasárnapig, kód 7 napig, legkésőbb jan. 15., 24 óra várakozás),
  éjféltől él, telefonos foglalással.
- **Drop oldal**: felül a Baltadobálás 25% (a partner saját Beváltom gombja,
  ugyanaz a kódképernyő és naplózás, belépés nélkül is; dec. 7-től magától
  eltűnik), alatta a Padel King (éjféltől mindenkinek).

- **Google Sheet szinkron nincs** (sem a repóban, sem az adatbázisban;
  2026-11-27-én ellenőrizve: csak belső triggerek, nincs pg_net / http /
  pg_cron, nincs webhook). A beváltások az admin oldal havi CSV-jében
  (létszám / végösszeg új oszlop a végén), a kattintások a `kattintasok`
  táblában.
- **Hiányzó partner adatok** (mire, meddig, feltétel, időtartam, létszám,
  ár/fő, nyitvatartás): ahol nincs, nem jelenik meg. A partnerektől bekérendő.
- **Baltadobálás oldalcím**: az új rendszerű partnerek címe és megosztási
  előnézete % nélkül készül, ez rendben van.
- Drop az induláskor nincs („Most nincs meghirdetett drop”).
- Teszt kapcsolók az élő oldalon is működnek, látogatónak nem látszanak:
  `?bg=off` / `?v=2` / `?v=3` (háttér), `?uj=1` (csak tesztelőnek). A
  `?kepernyo=` csak a fejlesztői szerveren.

### D) Utolsó ellenőrzés a push előtt

- [ ] `git status` tiszta; `git log origin/main..uj-design` csak a
      szándékolt commitok.
- [ ] `npm run build` hiba nélkül; `npx tsc --noEmit -p tsconfig.app.json`
      hiba nélkül (a `-p .` üres, semmit nem ellenőriz).
- [ ] Nincs titok és teszt maradvány a diffben és a buildben:
      ```sh
      git diff origin/main..uj-design | grep -nE "console\.log|service_role|sk_live|eyJhbGci"
      grep -rlE "service_role|eyJhbGci" dist/
      ```
- [ ] A helyi build (`vite preview --host`, LAN címen) képernyőképei: főoldal,
      Sugár Bowling, Baltadobálás, Leonoria, Yoáron, Pixity, Rage Room, Magic
      Rooms, SugárMozi, Fiókom, Ajándék, Drop.

### E) Élesítés után ellenőrizni (az élő sidequestbp.hu-n)

- [ ] GitHub Actions: a „Deploy to GitHub Pages” zöld; az oldal frissült
      (új háttér, új logó; mobilon is, kemény frissítéssel).
- [ ] Kijelentkezve: a főoldal, a regisztrációs popup („akár 50%”), a
      partner oldalak a táblázat szerinti lépésekkel; a régi rendszerű
      helyeknél nincs BEVÁLTOM.
- [ ] Baltadobálás: „December 6-ig −25%, utána −10%.”; a megerősítésben a
      létszám léptető. Yoáron: végösszeg mező, a gomb csak kitöltve aktív.
- [ ] Pixity és Rage Room: a SIDEQUEST10 látszik, a Foglalás kimásolja; Magic
      Rooms: 1KVD25 + Másolás. A `kattintasok` táblába sor kerül.
- [ ] Tesztelő fiókkal egy valódi beváltás (pl. Sugár Bowling): kódképernyő,
      élő óra, azonosító; az admin listán megjelenik (Leonoria / Yoáron
      esetén a létszám / végösszeg is). Utána a teszt beváltást töröld
      (`teszt_torles.sql` 1/a rész), hogy ne fogyjon a keret.
- [ ] Regisztráció: a 6 jegyű kód e-mail megérkezik; az ajándék választható
      (Pixity 4, Baltadobálás 10 szabad).
- [ ] A Supabase naplóban nincs tömeges hiba (Logs → API).
- [ ] **Visszaállítás, ha baj van**: a merge commit visszavonása
      (`git revert -m 1 <merge commit>`, aztán push a `main`-re). Az
      adatbázist nem kell visszaállítani: a régi oldal nem használja.

## 1. Tesztadatok törlése (Supabase SQL Editor)

- [ ] Teszt-igénylések, teszt beváltások, teszt kattintások és funnel
      események: `supabase/teszt_torles.sql` (2026-11-27; előnézet, rollbackes
      próba, futtatás). A tesztelő fiókok megmaradnak.
- [ ] PROBA- ajánlatok és a teszt partnerek (`proba-hely`, `proba-online`):
      ```sql
      delete from public.claims where offer_id in (select id from public.offers where nev like 'PROBA-%');
      delete from public.offers where nev like 'PROBA-%';
      delete from public.code_pool where partner_slug like 'proba-%';
      delete from public.partners where slug like 'proba-%';
      ```
- [x] PROBA- kódok a valódi partnereknél (`PROBA-RAGE-1`, `PROBA-RAGE-2`
      a Rage Roomnál): 2026-11-21-én törölve (`supabase/indulas.sql`).
- [x] A párhuzamos teszt dropja (`PROBA-drop-parhuzamos`, 2026-11-09) és az
      igénylései: a teszt után azonnal törölve.
- [ ] Teszt felhasználók. Most egy fiók van: a user saját tesztfiókja
      (tesztelő, megmarad). A 4. fázis párhuzamos tesztje 30 anonim
      felhasználót hozott létre; 2026-11-09-én a teszt után törölve
      (ellenőrizve: 0 maradt). Élesítés előtt újra ellenőrizd:
      ```sql
      delete from auth.users where is_anonymous;
      ```
- [ ] Ellenőrzés: ezeknek 0-t kell adniuk:
      ```sql
      select (select count(*) from public.offers where nev like 'PROBA-%') as proba_ajanlat,
             (select count(*) from public.code_pool where code like 'PROBA-%') as proba_kod,
             (select count(*) from public.partners where slug like 'proba-%') as proba_partner,
             (select count(*) from auth.users where is_anonymous) as anonim_user;
      ```

## 2. Beállítások

- [ ] Anonim belépés KIKAPCSOLVA (Authentication → Sign In / Providers →
      „Allow anonymous sign-ins”). 2026-11-09: a párhuzamos teszthez be-,
      utána ki lett kapcsolva; kívülről ellenőrizve
      (`anonymous_provider_disabled`). Élesítés előtt újra ellenőrizd.
- [ ] A tesztelők listája rendben (`profiles.tesztelo`). 2026-11-13 óta a
      `supabase/teszt.sql` (lefuttatva) a `tesztelo_emailek` listán lévő
      címeket regisztrációkor magától tesztelővé teszi, fióktörlés után is.
      A listán most 1 cím van (a user saját címe, a dashboardon felvéve,
      nem a repóban). Élesítés előtt nézd át, és döntsd el, maradjon-e:
      ```sql
      select * from public.tesztelo_emailek;
      select u.email from public.profiles p join auth.users u on u.id = p.id where p.tesztelo;
      ```
- [ ] `teszt_ajandek_visszaallitas()` (tesztelő törölheti a saját welcome
      ajándékát) élesítés után nem kell; ha nem marad, dobd el:
      ```sql
      drop function if exists public.teszt_ajandek_visszaallitas();
      ```

- [ ] Funnel (`supabase/funnel.sql`): élesítés előtt a teszt események
      törlése, hogy a számok tiszták legyenek:
      ```sql
      truncate public.funnel_esemenyek;
      ```
- [ ] Adminok listája (`public.adminok`, a dashboardon felvéve, nem a
      repóban): nézd át, ki van rajta.
- [ ] Heti tippek: ha elindul a küldés, az e-mail küldő (pl. Resend)
      adatfeldolgozóként kerüljön az adatkezelési tájékoztatóba, és minden
      levél alján legyen leiratkozó link.

- [ ] Beváltási kódok (`supabase/bevaltasi_kod.sql`): a teszt beváltások
      elhasználják a sorszámokat. Élesítéskor, a teszt igénylések törlése
      után a számlálók nullázhatók, hogy minden hely 001-ről induljon:
      ```sql
      truncate public.bevaltas_szamlalo;
      ```
      2026-11-15: egy valódi teszt beváltás a PROBA Helyszínin (PH-001, a
      user fiókjával, ideiglenes 60%-os Mai Quest extrával; az extra utána
      levéve). A claims ürítésével együtt törlődik.

## 3. Valódi ajánlatok és kódok

- [x] Az alap ajánlatok: korlátlanok (`supabase/funnel-keret.sql`); a
      Pixity, a Baltadobálás és a Sugár Bowling szövege 10% (2026-11-21).
- [x] A helykitöltő welcome ajánlatok (Sugár Bowling, TimeHeist, Rage Room,
      40%) törölve; helyettük a Baltadobálás 50% és a Pixity 40%
      (2026-11-21, lásd fent).
- [x] Pixity: közös kód (`SIDEQUEST10` alap, `SIDEQUEST40` ajándék), kódbank
      nélkül. A `SIDEQUEST40`-et a Pixity korlátozza 4 felhasználásra (a
      user megerősítette); nálunk is 4 a keret.
- [x] A Pixity foglalási linkje: https://www.pixity.hu/hu/booking (2026-11-22).
- [ ] Az első valódi dropok felvitele (az induláskor nincs drop).

## 4. Régi rendszer maradványai

- [ ] A régi ajándékrendszer táblái és függvényei törölve (a 3. fázis,
      2026-11-09, `supabase/welcome.sql` eldobta, ellenőrizve): `welcome_offers`, `welcome_claims`, `ajandek_lista`, `ajandekom`,
      `ajandek_valasztasa`. Ellenőrzés:
      ```sql
      select to_regclass('public.welcome_offers'), to_regclass('public.welcome_claims'),
             to_regprocedure('public.ajandek_lista()'), to_regprocedure('public.ajandekom()'),
             to_regprocedure('public.ajandek_valasztasa(bigint)');
      ```
- [x] A `supabase/ajandek.sql` és a régi `src/fiok/ajanlatok.ts` törölve a
      repóból (3. fázis).
- [x] Régi QR-lépések és a nyilvános `SIDEQUEST10` doboz: az új rendszerben
      (bekapcsolt partnernél) az új lépések állnak, a doboz rejtve
      (`src/components/ThumbDetails.tsx`). A régi rendszeren maradó helyeknél
      (pl. Yoáron, Rage Room) változatlan.

## 5. Szövegek

- [ ] Adatkezelési tájékoztató: a 2.2-es táblázatba az üdvözlő ajándék sora
      (melyik hely, mennyi, a választás, a határidő és a beváltás ideje;
      „hogy csak egyszer lehessen felhasználni, és a darabszám pontos
      legyen”). 2026-11-09-én a push előtt kivettük, mert az élő oldalon
      még semmi új nem látszhat; élesítéskor kell visszatenni.
- [ ] Adatkezelési tájékoztató: fióktörléskor az igénylések név nélkül
      megmaradnak (a keret miatt), nem törlődnek. A 2.2 és a 4. pontot ehhez
      kell igazítani. A drop és a „Kódjaim” adatai is kerüljenek bele.
- [ ] A hatálybalépés dátuma (`HATALYOS` a `src/Adatkezeles.tsx`-ben) az
      élesítés napja legyen.

## 5b. E-mailek

- [ ] Az új belépő e-mail sablonok beillesztése a Supabase-be
      (Authentication → Emails → Templates): „Confirm signup” ←
      `supabase/email/regisztracio.html`, tárgy `{{ .Token }} a kódod 🔑`;
      „Magic Link” ← `supabase/email/belepes.html`, tárgy
      `{{ .Token }} a belépőkódod`. Leírás: `supabase/EMAIL-BEALLITAS.md`.
      Addig a régi sablonok mennek, mert ezek már ajándékról és dropról
      beszélnek, amit a látogató még nem lát.
- [ ] Az „akár 40%” a regisztrációs levélben (előnézet és szöveg) egyezzen
      a valódi welcome ajánlatok legnagyobb százalékával: induláskor 50%
      (dec. 3. után 40%).

## 6. Bekapcsolás

- [x] A `partners.json`-ban az élesítendő partnereknél `"ujBevaltas": true`
      (Pixity, Baltadobálás, Sugár Bowling; külön commit, lásd B pont).
- [ ] `npm run partnerek-sql`, majd a `supabase/partnerek.sql` futtatása:
      a szerver is ezt a kapcsolót ellenőrzi.
- [ ] Commit, push, deploy. Az élő oldalon a jelenlegi (2026-11-03-i) build
      `?uj=1`-gyel már törölt függvényeket hív; a push ezt is rendbe teszi.
- [ ] Az élő oldalon kijelentkezve és belépve is végignézni: kártyák,
      popup, beváltás, drop, Kódjaim.

## Marketing e-mailek (heti tippek, drop értesítő): szabály a küldés indításakor

2026-12-02-én nincs olyan kód, ami heti tippet vagy drop értesítőt küldene.
Ha a küldés elindul (Grt. 6. §, Ektv. 14/A. §):

- Csak annak, akinél `profiles.marketing_opt_in = true` (heti tippek), illetve
  `profiles.drop_notify = true` (drop értesítő). Tesztelőnek csak teszt módban.
- Minden levélben egy kattintásos leiratkozó link (belépés nélkül működjön),
  ami a megfelelő kapcsolót `false`-ra állítja.
- Feladóként a SideQuest látszik (név: SideQuest, cím: sidequestbp@gmail.com
  vagy a saját domain).
- Osztályprogram: csak annak a tanárnak írunk, aki maga küldte be a kérést
  (`osztalykeresek.email`). Más tanári címre az oldal nem küld.

## Fizetett partnerség jelölés (Fttv. melléklet 11.)

- `partners.json` `fizetoPartner: true`: a kártyán és a partner oldalon
  „Fizetett partnerség” jelölés. Most: Padel King Savoya, Pixity,
  Baltadobálás, Yoaron, Leonoria Kvízbox, Rage Room.
- **Januárban:** Sugár Bowling `fizetoPartner: true` (januártól fizet).
- `fizetettKampany: true`: a jelölés a drop oldalon és a Mai Quest helyen is.
  Most: Padel King Savoya.


## Magic Rooms: az ajánlat szünetel (2026-12-08)

Az ajánlat (−25%, hétköznap, kód az utalás közleményébe) le van véve; a partner
oldala (/magic-rooms/) marad, "Új ajánlat hamarosan." felirattal, a foglalási
linkkel. Adatbázis: `supabase/magic_rooms_szunet.sql` (offers 2 aktiv = false;
vissza: aktiv = true). A partners.json régi mezői (discount, kozlemenyKod,
redeem, kedvezmenyMikor, openDays, steps, bevaltasLepes) a `fc34f83` commitban
vannak: `git show fc34f83:src/data/partners.json`. Visszahozáshoz ezek vissza,
az `ajanlatSzunetel` és a `dailyPick: false` ki.
