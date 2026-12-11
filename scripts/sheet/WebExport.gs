/**
 * SideQuest web -> Google Sheets export ("SideQuest bevaltasok" Sheet).
 *
 * Orankent lekeri a Supabase-bol a public.sheet_export(p_token) fuggveny
 * eredmenyet (supabase/sheet_export.sql), es a "Web – " kezdetu fuleket
 * teljesen ujrairja. Mas fulhoz (a regi QR rendszer archivumahoz) nem nyul.
 *
 * Beallitas (egyszer): Projekt beallitasai -> Szkripttulajdonsagok:
 *   SUPABASE_ANON_KEY  az oldal nyilvanos anon kulcsa
 *   EXPORT_TOKEN       a select public.export_token_uj('sheet') eredmenye
 * Utana a telepites() fuggveny egyszeri futtatasa: beallitja az oranketi
 * frissitest, es azonnal frissit is.
 *
 * 2026-12-11: a Beváltások vegen uj oszlop (2. emlékeztető kiküldve, Magic Rooms
 * 1 napos emlekezteto).
 * 2026-12-10: uj ful (Web – Esemény jelentkezők): esemeny elojelentkezesek, nev
 * es e-mail nelkul (supabase/esemenyek.sql).
 * 2026-11-29: uj ful (Web – Emlékeztetők), a Beváltások vegen ket uj oszlop
 * (Felfedve, Emlékeztető kiküldve), a fejlecek nem vagodnak le.
 *
 * Service key itt nincs es nem is kell: a token csak erre az egy, csak
 * olvaso exportra jo, a Supabase-ben barmikor visszavonhato.
 */

const SUPABASE_URL = 'https://qkmzfccvpgymejgmvlin.supabase.co'

const WEB_FULEK = [
  {
    kulcs: 'osszesito',
    nev: 'Web – Összesítő',
    fejlec: ['Mutató', 'Ma', 'Utolsó 7 nap', 'Ez a hónap', 'Összesen'],
  },
  {
    kulcs: 'regisztraciok',
    nev: 'Web – Regisztrációk',
    fejlec: ['Azonosító', 'Regisztráció ideje', 'Heti tippek', 'Drop értesítő', 'Választott ajándék (partner)', 'Ajándék állapota', 'Beváltások száma'],
  },
  {
    kulcs: 'bevaltasok',
    nev: 'Web – Beváltások',
    fejlec: ['Igénylés ideje', 'Beváltás ideje', 'Partner', 'Típus', 'Mód', 'Rövid kód', 'Állapot', 'Lejárat', 'Létszám', 'Végösszeg (Ft)', 'Belépve', 'Felfedve', 'Emlékeztető kiküldve', '2. emlékeztető kiküldve'],
  },
  {
    kulcs: 'ajanlatok',
    nev: 'Web – Ajándékok és dropok',
    fejlec: ['Ajánlat', 'Partner', 'Típus', 'Aktív', 'Igényelhető ettől', 'Igényelhető eddig', 'Keret', 'Igényelve', 'Beváltva', 'Lejárt', 'Visszaadva', 'Készlet maradt'],
  },
  {
    kulcs: 'kattintasok',
    nev: 'Web – Kattintások',
    fejlec: ['Nap', 'Partner', 'Foglalás link', 'Kódmásolás', 'Összesen'],
  },
  {
    kulcs: 'havonta',
    nev: 'Web – Partnerek havonta',
    fejlec: ['Hónap', 'Partner', 'Alap beváltás (pult)', 'Online kód kiadva', 'Üdvözlő választva', 'Üdvözlő beváltva', 'Drop igényelve', 'Drop beváltva', 'Összes beváltás', 'Létszám összesen', 'Végösszeg összesen (Ft)', 'Foglalás kattintás', 'Kódmásolás kattintás'],
  },
  {
    kulcs: 'emlekeztetok',
    nev: 'Web – Emlékeztetők',
    fejlec: ['Nap', 'Kiküldve', 'Utána beváltva vagy felfedve', 'Arány %'],
  },
  {
    kulcs: 'esemeny_jelentkezok',
    nev: 'Web – Esemény jelentkezők',
    fejlec: ['Esemény', 'Azonosító', 'Jelentkezés ideje', 'Állapot', 'Lemondva', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'Honnan jött (hivatkozó)'],
  },
  {
    kulcs: 'osztalykeresek',
    nev: 'Osztálykérések',
    fejlec: ['Beérkezett', 'Iskola és osztály', 'Tanár neve', 'Email', 'Telefon', 'Hova', 'Hány fő', 'Lehetséges időpontok', 'Megjegyzés', 'Suli', 'Visszaigazolás kiment'],
  },
]

/** Egyszer kell futtatni: oranketi frissites beallitasa (duplikalas nelkul) es egy frissites. */
function telepites() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'webFrissites')
    .forEach((t) => ScriptApp.deleteTrigger(t))
  ScriptApp.newTrigger('webFrissites').timeBased().everyHours(1).create()
  webFrissites()
}

/** A "Web – " fulek teljes ujrairasa a Supabase-bol. Az idozito ezt hivja. */
function webFrissites() {
  const zar = LockService.getScriptLock()
  if (!zar.tryLock(30000)) return // eppen fut egy masik frissites
  try {
    const adat = lekeres_()
    const ss = SpreadsheetApp.getActive()
    WEB_FULEK.forEach((ful, i) => {
      // A sor pontosan annyi oszlop, ahany fejlec (ha az export es a szkript
      // verzioja kozott elteres van, kitoltjuk vagy levagjuk, nem all meg)
      const sorok = (adat[ful.kulcs] || []).map((sor) =>
        ful.fejlec.map((_, o) => (sor[o] === null || sor[o] === undefined ? '' : sor[o])),
      )
      const lap = lapElokeszitese_(ss, ful.nev, i)
      if (ful.kulcs === 'osszesito') {
        iras_(lap, 3, ful.fejlec, sorok)
        lap.getRange(1, 1, 1, 2).setValues([['Utolsó frissítés', adat.frissitve + ' (Budapest)']])
        lap.getRange(1, 1, 1, 2).setFontWeight('bold')
        lap.setFrozenRows(3)
      } else {
        iras_(lap, 1, ful.fejlec, sorok)
        lap.setFrozenRows(1)
      }
    })
  } finally {
    zar.releaseLock()
  }
}

/** A Supabase export (anon kulcs + export token a Szkripttulajdonsagokbol). */
function lekeres_() {
  const tul = PropertiesService.getScriptProperties()
  const kulcs = tul.getProperty('SUPABASE_ANON_KEY')
  const token = tul.getProperty('EXPORT_TOKEN')
  if (!kulcs || !token) {
    throw new Error('Hiányzik a SUPABASE_ANON_KEY vagy az EXPORT_TOKEN (Projekt beállításai → Szkripttulajdonságok).')
  }
  const valasz = UrlFetchApp.fetch(`${SUPABASE_URL}/rest/v1/rpc/sheet_export`, {
    method: 'post',
    contentType: 'application/json',
    headers: { apikey: kulcs, Authorization: `Bearer ${kulcs}` },
    payload: JSON.stringify({ p_token: token }),
    muteHttpExceptions: true,
  })
  if (valasz.getResponseCode() !== 200) {
    throw new Error(`Supabase hiba: ${valasz.getResponseCode()} ${valasz.getContentText().slice(0, 300)}`)
  }
  const adat = JSON.parse(valasz.getContentText())
  if (adat.hiba) throw new Error(`Export: ${adat.hiba} (rossz vagy visszavont EXPORT_TOKEN)`)
  return adat
}

/** A ful megkeresese vagy letrehozasa, a helyen (a "Web – " fulek legelol, sorban). */
function lapElokeszitese_(ss, nev, hely) {
  let lap = ss.getSheetByName(nev)
  if (!lap) lap = ss.insertSheet(nev, hely)
  if (lap.getIndex() !== hely + 1) {
    ss.setActiveSheet(lap)
    ss.moveActiveSheet(hely + 1)
  }
  return lap
}

/** Teljes felulirás: tartalom torlese, fejlec es sorok. A szoveges oszlopok szovegkent maradnak. */
function iras_(lap, kezdoSor, fejlec, sorok) {
  lap.clearContents()
  lap.getRange(kezdoSor, 1, 1, fejlec.length).setValues([fejlec]).setFontWeight('bold')
  if (sorok.length > 0) {
    const tartomany = lap.getRange(kezdoSor + 1, 1, sorok.length, fejlec.length)
    // Szoveges oszlop (datum, nev, allapot): szovegformatum, hogy a Sheets ne alakitsa at
    const formatum = fejlec.map((_, o) => (sorok.some((s) => typeof s[o] === 'string' && s[o] !== '') ? '@' : 'General'))
    tartomany.setNumberFormats(sorok.map(() => formatum))
    tartomany.setValues(sorok)
  }
  // A regi, mar nem letezo sorok (ha kevesebb lett) a clearContents miatt uresek
  lap.autoResizeColumns(1, fejlec.length)
  // A fejlec se vagodjon le: legalabb a (felkover) fejlec szelessege
  fejlec.forEach((f, o) => {
    const min = Math.round(String(f).length * 7.5) + 24
    if (lap.getColumnWidth(o + 1) < min) lap.setColumnWidth(o + 1, min)
  })
}
