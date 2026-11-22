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

## Indulás: 2026. nov. 28. (szombat)

Élesedik: **Pixity, Baltadobálás, Sugár Bowling** (beváltás a weboldalon),
és a két üdvözlő ajándék. A `supabase/indulas.sql` 2026-11-21-én lefutott az
éles adatbázison (előtte rollbackes próba, utána az élő oldal 8 oldala 393 és
1280 px-en bájtra azonos, 0 Supabase-hívás).

Ami már bent van az adatbázisban:

- Üdvözlő ajándék: **Baltadobálás 50%** (összesen 10 db, csak hétfőtől
  csütörtökig váltható be, nov. 30. és dec. 3. között, utána „Lejárt”) és
  **Pixity 40%** (összesen 4 db, közös kód `SIDEQUEST40`, max 6 fő
  foglalásonként, a választástól 14 napig, legkésőbb dec. 20. 23:59).
  **Nincs kezdő dátumuk** (2026-11-22 óta, `igenyelheto_tol = null`): az
  adatbázisban már most választhatók, de a látogatók az élesítő pushig nem
  látják őket (az élő oldalon `ujBevaltas` false, Supabase-hívás sincs).
  **A push az indulás.** A végek maradnak: Baltadobálás dec. 3. 23:59-ig,
  Pixity dec. 20. 23:59-ig.
- Baltadobálás alap: 25% **már most** (nincs kezdő dátum, 2026-11-22 óta
  `akcio_tol = null`) dec. 6-ig, bármelyik nap; dec. 7-től magától 10%.
  A vége: `offers.akcio_ig`. A kártya matricája, a Mai Quest, a partneroldal
  és a Beváltom gomb is az adatbázisból mutatja (25%), nem a
  `partners.json` statikus 10%-át.
- **Szabály: nincs indulási kezdő dátum.** Az élesítő push az egyetlen kapu;
  az adatbázisban minden már most él, hogy előtte tesztelhető legyen. A
  valódi, a partnerrel egyeztetett szabályok maradnak: a Baltadobálás
  ajándék csak hétfőtől csütörtökig, nov. 30. és dec. 3. között váltható be
  (tesztelni szimulált dátummal lehet), a Magic Rooms hétfőtől péntekig.
- Pixity alap: közös kód `SIDEQUEST10` (kódbank nélkül, korlátlan).
- „Mégsem kell” (2026-11-22 óta, a szerveren is): mindkét ajándék
  visszaadható, amíg nincs beváltva. A hely azonnal visszakerül, és a user
  újra választhat, ugyanazt is (pl. elkattintás után). Useronként továbbra
  is legfeljebb egy aktív vagy beváltott ajándék; a pultnál beváltott nem
  adható vissza.
- Pixity: a `SIDEQUEST40` kiadása **nem beváltás** (a `bevaltva` üres marad),
  mert a kódot a Pixity korlátozza 4 felhasználásra. Visszaadható; ha 14
  napig (legkésőbb dec. 20. 23:59) nem adja vissza, lejár, és a hely
  magától visszakerül. A user elfogadta: aki visszaadja, a kódot ettől még
  felhasználhatja. A funnel „első beváltás” lépése a Pixity ajándékot ezért
  nem számolja.
- Törölve: a 40%-os helykitöltő ajándékok (Sugár, TimeHeist, Rage Room) a
  teszt igényléseikkel, és a `PROBA-` kódok.
- Drop az induláskor nincs (a /drop/ oldal: „Most nincs meghirdetett drop”).
- **Alap kedvezmény belépés nélkül** (2026-11-22, `supabase/anonim.sql`,
  lefuttatva, előtte rollbackes próba): az alap kedvezmény mindenkié, a 16
  év alattiaké is. A regisztrációs lapon „Regisztráció nélkül folytatom”;
  ha a látogató ezen a látogatáson már elutasította („Most nem” vagy
  bezárta), a Beváltom rögtön a megerősítésre visz. Helyszínen ugyanaz a
  képernyő („Vendég” a név helyén, alatta egy sor a regisztrációról); a
  Pixity közös kódja (`SIDEQUEST10`) belépés nélkül is jár; kódbankos
  partnernél belépés kell. Az üdvözlő ajándék és a drop csak belépve.
  A szerver `alap_bevaltas_anonim()`: `claims` sor üres `user_id`-val és
  `anonim = true`-val, személyes adat nélkül; Supabase anonim auth nincs.
- **Az anonim beváltás nem ellenőrzött:** nincs spamvédelem (nincs mihez
  kötni), napi limit sincs; az admin listán így is jelölve, a száma
  felfelé torzulhat. A funnel „első beváltás” lépése nem számolja.

### A) Az élesítő push ELŐTT

- [ ] **Az összes teszt igénylés törlése.** A teszt igénylések a valódi
      keretből fogynak (a Pixityből csak 4 van!), és a beváltási
      sorszámokat is elhasználják. A push előtt mind mehet, mert élesítés
      előtt minden igénylés teszt:
      ```sql
      update public.code_pool set assigned_to = null, assigned_at = null where assigned_to is not null;
      delete from public.claims;
      truncate public.bevaltas_szamlalo;
      ```
      Ellenőrzés: a `kinalat()`-ban a Pixity 40% `szabad` = 4, a
      Baltadobálás 50% `szabad` = 10. Tesztelés közben a saját ajándék a
      `teszt_ajandek_visszaallitas()` hívással is visszaadható (törli a
      tesztelő welcome igényléseit, a hely visszakerül; 2026-11-22-én
      rollbackes próbával ellenőrizve: Pixity 4 → 3 → 4, Baltadobálás
      10 → 9 → 10).
- [ ] **A PROBA 50%-os teszt ajándék törlése** (különben a látogatók is
      látnák a „PROBA Helyszíni” ajándékot, és a popup „akár 50%”-a erre is
      mutatna). Az 1. pontban lévő PROBA takarítás ezt is viszi; a lényeg:
      ```sql
      delete from public.claims where offer_id in (select id from public.offers where nev like 'PROBA-%');
      delete from public.offers where nev like 'PROBA-%';
      ```
      Ellenőrzés: a `kinalat()`-ban csak a Baltadobálás és a Pixity welcome
      maradhat.
- [ ] A többi teszt adat (1. pont): teszt igénylések, PROBA partnerek,
      anonim userek, funnel események, beváltási számlálók.
- [x] **Foglalási oldalak** (2026-11-22): minden partnernél `booking`
      (`kotelezo` / `ajanlott` / `nincs`) és `bookingUrl` a
      `partners.json`-ban, a hely saját oldaláról (nem viszonteladó), mind
      megnyitva és ellenőrizve. A kártyán „Időpontfoglalás” gomb (új lapon),
      belépve és nélküle is; az új rendszerben a beváltás lépései ebből
      készülnek. **Figyelem:** a push után a régi rendszerű helyeknél is
      megjelenik az „Időpontfoglalás” gomb, ahol van `bookingUrl`
      (TimeHeist, Magic Rooms, Leonoria, Rage Room, Szelfimúzeum, Sugár Mozi,
      Base Bar); a Yoáronnál nincs. A user jóváhagyta (2026-11-22). A gomb
      felirata `bookingLabel`: „Jegyvásárlás” (Szelfimúzeum, Sugár Mozi),
      „Asztalfoglalás” (Base Bar), a többinél „Időpontfoglalás”. A
      Baltadobálás `ajanlott` (az oldaluk szerint foglalás nélkül is lehet
      menni); az ajándék mellett: „Online legalább 24 órával előtte foglalj,
      aznapra telefonon.” (`bookingNote`).
- [x] A három új rendszerű partner oldalcíme és megosztási előnézete %
      nélkül („Baltadobálás kedvezmény”), mert a statikus szám rossz lehet.
- [ ] Az ág rebase-elése a `main`-re (`ce6fe4a`, TimeHeist leírás), hogy a
      push ne írja felül.
- [x] A szerver kapcsolója: a `partners.uj_bevaltas` a Pixitynél, a
      Baltadobálásnál és a Sugár Bowlingnál true (2026-11-22, a
      `supabase/anonim.sql`-lel együtt; a belépés nélküli beváltáshoz kell).
      Az élő oldalon ettől nincs változás (ott az új rendszer ki van
      kapcsolva, Supabase-hívás sincs), a push az indulás. Ha később
      `npm run partnerek-sql` / `supabase/partnerek.sql` fut, ugyanezt adja
      (a `partners.json` szerint). Ellenőrzés: a többinél false, a Yoáronnál
      és a Rage Roomnál is.

### B) Az élesítő push (csak a user kifejezett go-live jóváhagyásával)

- [ ] **Csak a user kifejezett jóváhagyása után**, szombaton (nov. 28.).
      Ez az egyetlen kapu: az ajándékok a push pillanatától látszanak és
      választhatók. A kapcsoló külön
      commit: `ELESITO KAPCSOLO: ujBevaltas true ...` (`partners.json`:
      `pixity`, `baltadobalas`, `sugar-bowling`).
- [ ] Figyelem: a push után ennél a három helynél azonnal a weboldalas
      beváltás él (a régi QR és a nyilvános `SIDEQUEST10` doboz helyett az új
      lépések), és rögtön látszik a két ajándék és a popup („akár 50%”).
      A Baltadobálás alap már 25%.

- [ ] **Döntés: a Baltadobálás oldal címe és megosztási előnézete.** A
      `<title>` és az `og:title` / `twitter:title` buildkor készül a
      `partners.json` `discount` mezőjéből: „Baltadobálás: 10% kedvezmény”,
      miközben dec. 6-ig 25% jár. Lehetőségek: dec. 6-ig `"discount": "25%"`
      (dec. 7-én vissza 10%-ra, új push), vagy a cím % nélkül. A kártya
      matricája rendben van: amíg az adat nem jött meg, láthatatlan, utána
      az adatbázis értéke áll benne.

### C) Ami NEM élesedik

- **Yoáron**: marad a régi QR rendszeren (`ujBevaltas: false`, az
  `indulas.sql` nem nyúl hozzá). A kártyáján a régi lépések maradnak.
- **Rage Room**: nincs az új rendszeren (`ujBevaltas: false`). A
  kódbankja 0 (a PROBA kódok törölve), az élő oldalon a régi kártya és a
  `SIDEQUEST10` marad. Ha később bekapcsoljuk, valódi kód kell: közös kód,
  mint a Pixitynél (`offers.kozos_kod`), nem kódbank.
- A többi partner (TimeHeist, Magic Rooms, Sugármozi, Szelfimúzeum,
  Leonoria, Base Bar) a régi rendszeren marad.

### D) Utolsó ellenőrzés a push előtt (a 0. pont bizonyítékain felül)

- [ ] `git status` tiszta, csak a szándékolt commitok mennek ki
      (`git log origin/main..HEAD`).
- [ ] `npm run build` hiba nélkül.
- [ ] Nincs teszt kód, `console.log`, titok a buildben és a diffben:
      ```sh
      git diff origin/main..HEAD | grep -nE "console\.log|PROBA-|service_role|sk_live|eyJhbGci"
      grep -rlE "service_role|PROBA-" dist/
      ```
      (a `supabase/*.sql` takarító utasításaiban a `PROBA-` szöveg rendben van.)
- [ ] Képernyőképek 393 és 1280 px-en: főoldal, Pixity, Baltadobálás, Sugár
      Bowling, Yoáron, Fiókom, Ajándék, Drop. A push előtt a helyi buildről
      (a három partner új, a többi azonos az élővel), a push után az élő
      oldalról.
- [ ] Push után az élő oldalon: a három partner kártyája (gomb, lépések), a
      Yoáron és a Rage Room változatlan, belépés, a Fiókom, és nov. 28-án
      reggel az ajándékok és a popup.

## 1. Tesztadatok törlése (Supabase SQL Editor)

- [ ] Teszt-igénylések. Élesítés előtt minden igénylés teszt, ezért az egész
      tábla üríthető. A kódbankban a hozzájuk rendelt kódokat is vissza kell
      állítani, vagy a PROBA-kódokkal együtt törölni (lásd lent):
      ```sql
      delete from public.claims;
      ```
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
