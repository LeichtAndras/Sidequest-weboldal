/**
 * SideQuest emlekezteto e-mail a kod lejarata elott.
 *
 * A sidequestbp@gmail.com Google-fiokban fut (onnan megy a level "SideQuest"
 * neven, a valasz is oda jon). Orankent megkerdezi a Supabase-tol, kinek
 * esedekes emlekezteto (public.emlekezteto_kovetkezo, supabase/emlekezteto.sql),
 * es elkuldi. Minden szabalyt (mikor, kinek, egyszer, ejjel nem) a Supabase
 * dont el; a lista kiadasa egyben jeloles is, igy ketszer nem megy ki.
 *
 * Beallitas (Projekt beallitasai -> Szkripttulajdonsagok):
 *   SUPABASE_ANON_KEY   az oldal nyilvanos anon kulcsa
 *   EMLEKEZTETO_TOKEN   a select public.export_token_uj('emlekezteto') eredmenye
 *   MOD                 "teszt" (alap) vagy "eles"
 *   TESZT_EMAIL         teszt modban CSAK erre a cimre megy (es csak az o igenylesei)
 * Utana a telepites() egyszeri futtatasa: orankenti futas + egy azonnali.
 *
 * Gmail korlat: naponta kb. 100 level; a szkript a maradek kerettel szamol.
 */

const SUPABASE_URL = 'https://qkmzfccvpgymejgmvlin.supabase.co'
const VALASZ_CIM = 'sidequestbp@gmail.com'
// Az oldal sajat logoja (a fejlec logojabol, sajat sotetkek alappal: vilagos es
// sotet modban is latszik), az elo oldalrol toltodik be
const LOGO_URL = 'https://sidequestbp.hu/email/sidequest-logo.png'
const INSTAGRAM_URL = 'https://www.instagram.com/side_quest.bp/'
// Az oldal fo markaszine (--color-accent) es a gombfelirat sotetkekje (--sotetkek)
const MARKA_KEK = '#29BCFD'
const SOTETKEK = '#0B1B3A'

/** Egyszer kell futtatni: orankenti frissites (duplikalas nelkul) es egy futas. */
function telepites() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'emlekeztetoFutas')
    .forEach((t) => ScriptApp.deleteTrigger(t))
  ScriptApp.newTrigger('emlekeztetoFutas').timeBased().everyHours(1).create()
  emlekeztetoFutas()
}

/** Az idozito ezt hivja orankent. */
function emlekeztetoFutas() {
  const zar = LockService.getScriptLock()
  if (!zar.tryLock(30000)) return
  try {
    const tul = PropertiesService.getScriptProperties()
    const mod = (tul.getProperty('MOD') || 'teszt').trim()
    const tesztEmail = (tul.getProperty('TESZT_EMAIL') || '').trim().toLowerCase()
    if (mod !== 'eles' && !tesztEmail) throw new Error('Teszt módban kell a TESZT_EMAIL.')

    const keret = MailApp.getRemainingDailyQuota()
    if (keret < 1) {
      console.log('Ma már elfogyott a Gmail küldési keret.')
      return
    }

    const valasz = rpc_('emlekezteto_kovetkezo', {
      p_token: token_(),
      p_teszt_email: mod === 'eles' ? null : tesztEmail,
      p_max: Math.min(keret, 50),
    })
    if (valasz.hiba) throw new Error(`Supabase: ${valasz.hiba} (rossz vagy visszavont EMLEKEZTETO_TOKEN)`)
    if (valasz.ejjel) {
      console.log('Éjjel nem küldünk (22:00-8:00).')
      return
    }

    let kuldve = 0
    for (const e of valasz.lista || []) {
      // Kettos biztositek: teszt modban mas cimre semmi
      if (mod !== 'eles' && String(e.email).toLowerCase() !== tesztEmail) {
        rpc_('emlekezteto_sikertelen', { p_token: token_(), p_igenyles: e.igenyles })
        continue
      }
      try {
        const level = level_(e)
        MailApp.sendEmail({
          to: e.email,
          subject: level.targy,
          body: level.szoveg,
          htmlBody: level.html,
          name: 'SideQuest',
          replyTo: VALASZ_CIM,
        })
        kuldve++
      } catch (hiba) {
        // A jeloles vissza: a kovetkezo orankenti futas ujra probalja
        console.error(`Nem sikerült elküldeni (${e.igenyles}): ${hiba}`)
        rpc_('emlekezteto_sikertelen', { p_token: token_(), p_igenyles: e.igenyles })
      }
    }
    console.log(`Mód: ${mod}. Elküldve: ${kuldve} / ${(valasz.lista || []).length}.`)
  } finally {
    zar.releaseLock()
  }
}

function token_() {
  const t = PropertiesService.getScriptProperties().getProperty('EMLEKEZTETO_TOKEN')
  if (!t) throw new Error('Hiányzik az EMLEKEZTETO_TOKEN (Projekt beállításai → Szkripttulajdonságok).')
  return t
}

function rpc_(nev, test) {
  const kulcs = PropertiesService.getScriptProperties().getProperty('SUPABASE_ANON_KEY')
  if (!kulcs) throw new Error('Hiányzik a SUPABASE_ANON_KEY (Projekt beállításai → Szkripttulajdonságok).')
  const valasz = UrlFetchApp.fetch(`${SUPABASE_URL}/rest/v1/rpc/${nev}`, {
    method: 'post',
    contentType: 'application/json',
    headers: { apikey: kulcs, Authorization: `Bearer ${kulcs}` },
    payload: JSON.stringify(test),
    muteHttpExceptions: true,
  })
  if (valasz.getResponseCode() !== 200) {
    throw new Error(`Supabase hiba (${nev}): ${valasz.getResponseCode()} ${valasz.getContentText().slice(0, 300)}`)
  }
  return JSON.parse(valasz.getContentText())
}

/** HTML-be irhato szoveg. */
function esc_(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

const HONAPOK_ = ['január', 'február', 'március', 'április', 'május', 'június', 'július', 'augusztus', 'szeptember', 'október', 'november', 'december']
const NAPRAG_ = { Mon: 'hétfőn', Tue: 'kedden', Wed: 'szerdán', Thu: 'csütörtökön', Fri: 'pénteken', Sat: 'szombaton', Sun: 'vasárnap' }

/** A nap ragja: 1-jén, 2-án, 3-án, 4-én, 5-én, 6-án, 7-én, 8-án, 9-én, 10-én, 20-án, 30-án ... */
function napRag_(n) {
  const egyes = n % 10
  if (n === 1 || (n > 10 && egyes === 1)) return n === 1 ? '1-jén' : `${n}-én`
  if (n % 10 === 0) return n === 10 ? '10-én' : `${n}-án`
  // 2-án (masodikan), de 12-én, 22-én (kettedikén); 3, 6, 8: -án
  return `${n}-${n === 2 || [3, 6, 8].includes(egyes) ? 'án' : 'én'}`
}

/** "2026-12-03" (budapesti nap) */
function budapestiNap_(d) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Budapest', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

/** "december 3-án, csütörtökön 23:59-kor" (budapesti ido) */
function datumMondat_(iso) {
  const d = new Date(iso)
  const reszek = {}
  new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Budapest', month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(d).forEach((r) => { reszek[r.type] = r.value })
  const honap = HONAPOK_[Number(reszek.month) - 1]
  return `${honap} ${napRag_(Number(reszek.day))}, ${NAPRAG_[reszek.weekday]} ${Number(reszek.hour)}:${reszek.minute}-kor`
}

/**
 * A level: ugy nez ki, mintha Gmailbol irtak volna. Feher alap, fekete
 * szoveg, balra igazitva, doboz es szines hatter nelkul. Felul kicsiben az
 * oldal logoja, a gomb szogletes, az oldal markaszinevel (sotetkek kerettel,
 * igy sotet modban is latszik), az alairas alatt az Instagram.
 */
function level_(e, most) {
  const nev = e.keresztnev ? `Szia ${e.keresztnev}!` : 'Szia!'
  // Ha az ejszakai szunet miatt a level mar a lejarat napjan megy ki (pl. 23:59-es
  // lejaratnal reggel 8-kor), a "Holnap lejár" nem lenne igaz: "Ma lejár"
  const maLejar = budapestiNap_(new Date(e.lejarat_iso)) === budapestiNap_(most || new Date())
  // Ajanlatonkenti hosszabb elore jelzes (pl. Pixity: 4 nap): a hatralevo napok szama (2026-12-01)
  const hatraNap = Math.max(1, Math.round((new Date(e.lejarat_iso).getTime() - (most || new Date()).getTime()) / 86400000))
  const targy = maLejar
    ? `Ma lejár: ${e.ajanlat} – ${e.partner}`
    : e.napos > 2
      ? `Még ${hatraNap} napig a tiéd: ${e.ajanlat} – ${e.partner}`
      : e.napos === 2
        ? `Még 2 napig a tiéd: ${e.ajanlat} – ${e.partner}`
        : `Holnap lejár: ${e.ajanlat} – ${e.partner}`
  const mikor = datumMondat_(e.lejarat_iso)
  const fo = e.online && e.felfedett
    // Mar megnezett online kod (pl. Pixity kozos kod): lehet, hogy mar foglalt
    ? `A ${e.partner} kódod (${e.ajanlat}) ${mikor} lejár.`
    : e.online
      ? `Még nem nézted meg a ${e.partner} kódodat (${e.ajanlat}), és ${mikor} lejár.`
      : `Még nem váltottad be a ${e.partner} kódodat (${e.ajanlat}), és ${mikor} lejár.`
  const marFoglalt = e.online && e.felfedett ? 'Ha már foglaltál, ezt nyugodtan hagyd figyelmen kívül.' : ''
  // Helyszini (pultos) ajandek / drop: a Beváltom gomb felhasznalja a kodot (2026-12-01)
  const helyszin = e.online ? '' : 'Fontos: a beváltás gombjait csak a helyszínen nyomd meg, közvetlenül fizetés előtt, ne korábban.'
  const visszaadas = e.visszaadhato ? 'Ha mégsem mész, a Fiókodban visszaadhatod, így más kaphatja meg.' : ''
  const story = 'Ha voltál, jelölj meg minket a storydban (@side_quest.bp), és írd oda, hogy SideQuesttel mentél. Köszi szépen! 🙏'
  const lablec = 'Ezt azért kapod, mert igényeltél egy kódot a sidequestbp.hu-n.'

  const szoveg = [
    nev, '', fo, '',
    ...(marFoglalt ? [marFoglalt, ''] : []),
    `Megnézem a kódom: ${e.link}`, '',
    ...(helyszin ? [helyszin, ''] : []),
    ...(visszaadas ? [visszaadas, ''] : []),
    story, '', 'Andris', 'SideQuest', `Instagram: @side_quest.bp (${INSTAGRAM_URL})`, '', '--', lablec,
  ].join('\n')

  const p = 'margin:0 0 16px 0;'
  // A datumban nem toro kotojel, hogy a "23:59-kor" ne torjon ket sorba
  const foHtml = esc_(fo).replace(esc_(mikor), esc_(mikor).replace(/-/g, '\u2011'))
  const html = `<!doctype html>
<html lang="hu">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc_(targy)}</title>

</head>
<body style="margin:0;padding:16px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:22px;text-align:left;">
<div style="max-width:560px;">
<p style="margin:0 0 20px 0;"><img src="${LOGO_URL}" width="120" height="118" alt="SideQuest" style="display:block;width:120px;height:auto;border:0;"></p>
<p style="${p}">${esc_(nev)}</p>
<p style="${p}">${foHtml}</p>
${marFoglalt ? `<p style="${p}">${esc_(marFoglalt)}</p>\n` : ''}<p style="${p}"><a href="${esc_(e.link)}" style="display:inline-block;padding:10px 18px;background-color:${MARKA_KEK};color:${SOTETKEK};border:2px solid ${SOTETKEK};border-radius:3px;font-size:14px;font-weight:bold;text-decoration:none;">Megnézem a kódom</a></p>
${helyszin ? `<p style="${p}">${esc_(helyszin)}</p>\n` : ''}${visszaadas ? `<p style="${p}">${esc_(visszaadas)}</p>\n` : ''}<p style="${p}">${esc_(story)}</p>
<p style="margin:0 0 6px 0;">Andris<br>SideQuest</p>
<p style="margin:0 0 28px 0;font-size:13px;"><a href="${INSTAGRAM_URL}" style="color:inherit;">@side_quest.bp</a></p>
<p style="margin:0;font-size:12px;line-height:18px;color:#888888;">${esc_(lablec)}</p>
</div>
</body>
</html>`
  return { targy, szoveg, html }
}

/* =====================================================================
 * Osztalyprogram-keresek (/osztalyprogram/): percenkent megnezi az uj
 * kereseket (public.osztalykeres_kovetkezo, supabase/osztalyprogram.sql),
 * es ket levelet kuld: Andrisnak (valasz a tanarnak megy) es a tanarnak
 * (visszaigazolas, valasz Andrisnak). Egyszer kell: osztalykeresTelepites().
 * ===================================================================== */

const SZERVEZO_EMAIL = 'leicht.andras@gmail.com'
const SZERVEZO_TEL = '+36 20 333 5751'

/** Egyszer kell futtatni: percenkenti ellenorzes (duplikalas nelkul) es egy futas. */
function osztalykeresTelepites() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'osztalykeresFutas')
    .forEach((t) => ScriptApp.deleteTrigger(t))
  ScriptApp.newTrigger('osztalykeresFutas').timeBased().everyMinutes(1).create()
  osztalykeresFutas()
}

function osztalykeresFutas() {
  const zar = LockService.getScriptLock()
  if (!zar.tryLock(20000)) return
  try {
    const valasz = rpc_('osztalykeres_kovetkezo', { p_token: token_() })
    if (valasz.hiba) throw new Error(`Supabase: ${valasz.hiba} (rossz vagy visszavont EMLEKEZTETO_TOKEN)`)
    for (const k of valasz.lista || []) {
      try {
        const sz = osztalyLevelek_(k)
        MailApp.sendEmail({ to: SZERVEZO_EMAIL, subject: sz.andrisTargy, body: sz.andrisSzoveg, name: 'SideQuest', replyTo: k.email })
        MailApp.sendEmail({ to: k.email, subject: sz.tanarTargy, body: sz.tanarSzoveg, htmlBody: sz.tanarHtml, name: 'SideQuest', replyTo: SZERVEZO_EMAIL })
        console.log(`Osztálykérés elküldve: ${k.iskola_osztaly}`)
      } catch (hiba) {
        console.error(`Osztálykérés levele nem ment ki (${k.id}): ${hiba}`)
        rpc_('osztalykeres_sikertelen', { p_token: token_(), p_id: k.id })
      }
    }
  } finally {
    zar.releaseLock()
  }
}

function osztalyLevelek_(k) {
  const helyek = (k.helyek || []).join(', ')
  const sorok = [
    `Iskola és osztály: ${k.iskola_osztaly}`,
    `Tanár neve: ${k.tanar_nev}`,
    `Email: ${k.email}`,
    `Telefon: ${k.telefon}`,
    `Hova: ${helyek}`,
    `Hány fő: ${k.letszam == null ? '' : k.letszam}`,
    `Lehetséges időpontok: ${k.idopontok}`,
    `Megjegyzés: ${k.megjegyzes || ''}`,
    `Suli: ${k.suli || ''}`,
    `Beérkezett: ${k.beerkezett}`,
  ]
  const andrisTargy = `Új osztálykérés – ${k.iskola_osztaly}`
  const andrisSzoveg = `${sorok.join('\n')}\n\nVálaszolj erre a levélre: a tanárhoz megy (${k.email}).`

  const tanarTargy = 'Megkaptuk az osztályprogram-kérést – SideQuest'
  const fo = 'Megkaptuk, 48 órán belül visszaírunk a pontos időponttal és az árral.'
  const osszegzes = [
    ['Iskola és osztály', k.iskola_osztaly],
    ['Hova', helyek],
    ['Hány fő', k.letszam == null ? '' : String(k.letszam)],
    ['Lehetséges időpontok', k.idopontok],
    ['Megjegyzés', k.megjegyzes || ''],
  ].filter(([, v]) => v)
  const tanarSzoveg = [
    `Kedves ${k.tanar_nev}!`, '', fo, '', 'A kérésed:',
    ...osszegzes.map(([c, v]) => `${c}: ${v}`), '',
    `Kérdés esetén: ${SZERVEZO_EMAIL}, ${SZERVEZO_TEL}`, '', 'Andris', 'SideQuest',
  ].join('\n')
  const p = 'margin:0 0 16px 0;'
  const tanarHtml = `<!doctype html>
<html lang="hu">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc_(tanarTargy)}</title>
</head>
<body style="margin:0;padding:16px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:22px;text-align:left;">
<div style="max-width:560px;">
<p style="margin:0 0 20px 0;"><img src="${LOGO_URL}" width="120" height="118" alt="SideQuest" style="display:block;width:120px;height:auto;border:0;"></p>
<p style="${p}">Kedves ${esc_(k.tanar_nev)}!</p>
<p style="${p}">${esc_(fo)}</p>
<p style="margin:0 0 6px 0;font-weight:bold;">A kérésed:</p>
<p style="${p}">${osszegzes.map(([c, v]) => `${esc_(c)}: ${esc_(v)}`).join('<br>')}</p>
<p style="${p}">Kérdés esetén: <a href="mailto:${SZERVEZO_EMAIL}" style="color:inherit;">${SZERVEZO_EMAIL}</a>, <a href="tel:+36203335751" style="color:inherit;">${SZERVEZO_TEL}</a></p>
<p style="margin:0 0 6px 0;">Andris<br>SideQuest</p>
<p style="margin:0;font-size:13px;"><a href="${INSTAGRAM_URL}" style="color:inherit;">@side_quest.bp</a></p>
</div>
</body>
</html>`
  return { andrisTargy, andrisSzoveg, tanarTargy, tanarSzoveg, tanarHtml }
}

/* =====================================================================
 * EGYSZERI KAMPANY (2026-12-01): Baltadobálás 50% ajandek, csütörtökig.
 * Egyszer kell futtatni: baltaCsutortokigKuldes(). A cimzetteket a Supabase
 * adja (egyszeri_kuldes_lista): a megadott kodokbol csak a meg ervenyesek
 * (nem beváltott, nem visszaadott, nem lejart), egyben naplozva, igy egy
 * ujrafuttatas senkinek nem kuld ketszer. A kampany utan torolheto.
 * ===================================================================== */

const BALTA_KAMPANY = 'balta-1201'
const BALTA_KODOK = ['DY5M', 'EQDV', 'N9F8', 'K43J', 'ECKR', 'K4KN', 'XG78', 'R7GQ', 'UMEX', 'RTVZ']
// A partneradatbol (src/data/partners.json, baltadobalas.bookingUrl)
const BALTA_FOGLALAS = 'https://baltadobalas.hu/idopontfoglalas.php'

function baltaCsutortokigLevel_() {
  const targy = 'Csütörtökig váltható be az 50%-os Baltadobálás ajándékod'
  const lepesek = [
    `Foglalj időpontot a Baltadobálás oldalán: ${BALTA_FOGLALAS}`,
    'A helyszínen, fizetés előtt nyisd meg a sidequestbp.hu-n a Fiókom oldalt, nyomd meg a Beváltom a pultnál gombot, majd A pultnál vagyok, mutasd gombot.',
    'Mutasd meg a felugró képernyőt a pénztárnál.',
  ]
  const fo = 'Az 50%-os Baltadobálás ajándékod csütörtökig (dec. 3.) váltható be.'
  const fontos = 'Fontos: ezeket a gombokat csak a helyszínen nyomd meg, közvetlenül fizetés előtt. A megerősítéssel az ajándék felhasználódik, és a képernyő 5 percig érvényes.'
  const vissza = 'Ha mégsem jutsz el, add vissza az ajándékot a Fiókom oldalon, hogy más is használhassa.'

  const szoveg = [
    'Szia!', '', fo, '', 'Így működik:',
    ...lepesek.map((l, i) => `${i + 1}. ${l}`), '',
    fontos, '', vissza, '', 'SideQuest',
  ].join('\n')

  const p = 'margin:0 0 16px 0;'
  const lepesHtml = [
    `Foglalj időpontot a Baltadobálás oldalán: <a href="${BALTA_FOGLALAS}" style="color:inherit;">${esc_(BALTA_FOGLALAS)}</a>`,
    esc_(lepesek[1]),
    esc_(lepesek[2]),
  ]
  const html = `<!doctype html>
<html lang="hu">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc_(targy)}</title>
</head>
<body style="margin:0;padding:16px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:22px;text-align:left;">
<div style="max-width:560px;">
<p style="margin:0 0 20px 0;"><img src="${LOGO_URL}" width="120" height="118" alt="SideQuest" style="display:block;width:120px;height:auto;border:0;"></p>
<p style="${p}">Szia!</p>
<p style="${p}">${esc_(fo)}</p>
<p style="margin:0 0 6px 0;">Így működik:</p>
<ol style="margin:0 0 16px 0;padding-left:22px;">
${lepesHtml.map((l) => `<li style="margin:0 0 6px 0;">${l}</li>`).join('\n')}
</ol>
<p style="${p}">${esc_(fontos)}</p>
<p style="${p}">${esc_(vissza)}</p>
<p style="margin:0;">SideQuest</p>
</div>
</body>
</html>`
  return { targy, szoveg, html }
}

function baltaCsutortokigKuldes() {
  const ora = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Budapest', hour: '2-digit', hourCycle: 'h23' }).format(new Date()))
  if (ora < 8 || ora >= 22) throw new Error('Éjjel (22:00-8:00) nem küldünk.')
  const zar = LockService.getScriptLock()
  if (!zar.tryLock(30000)) throw new Error('Most fut egy másik küldés, próbáld újra egy perc múlva.')
  try {
    const valasz = rpc_('egyszeri_kuldes_lista', {
      p_token: token_(), p_kampany: BALTA_KAMPANY, p_partner: 'baltadobalas', p_kodok: BALTA_KODOK,
    })
    if (valasz.hiba) throw new Error(`Supabase: ${valasz.hiba}`)
    const lista = valasz.lista || []
    const level = baltaCsutortokigLevel_()
    let kuldve = 0
    for (const e of lista) {
      try {
        MailApp.sendEmail({ to: e.email, subject: level.targy, body: level.szoveg, htmlBody: level.html, name: 'SideQuest', replyTo: VALASZ_CIM })
        kuldve++
      } catch (hiba) {
        console.error(`Nem sikerült elküldeni (${e.igenyles}): ${hiba}`)
        rpc_('egyszeri_kuldes_sikertelen', { p_token: token_(), p_kampany: BALTA_KAMPANY, p_igenyles: e.igenyles })
      }
    }
    console.log(`Kampány: ${BALTA_KAMPANY}. Elküldve: ${kuldve} / ${lista.length}. Napi keretből maradt: ${MailApp.getRemainingDailyQuota()}`)
  } finally {
    zar.releaseLock()
  }
}

/* =====================================================================
 * EGYSZERI KAMPANY (2026-12-04 16:00): Pixity 40%, valos hatarido (dec. 20.).
 * Egyszer kell futtatni: pixityPentekTelepites() -> egy idozito pentek
 * 16:00-ra (Budapest), ami a pixityPentekKuldes()-t hivja, utana torli magat.
 * A cimzetteket a Supabase adja (egyszeri_kuldes_lista, felfedett kodra is),
 * egyben naplozva: egy ujrafuttatas senkinek nem kuld ketszer.
 * ===================================================================== */

const PIXITY_KAMPANY = 'pixity-1204'
const PIXITY_KODOK = ['JZ74', '8PP4', '52YE', '8BGV']
const PIXITY_IDOPONT = '2026-12-04T16:00:00+01:00'

function pixityPentekTelepites() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'pixityPentekKuldes')
    .forEach((t) => ScriptApp.deleteTrigger(t))
  ScriptApp.newTrigger('pixityPentekKuldes').timeBased().at(new Date(PIXITY_IDOPONT)).create()
  console.log(`Időzítve: ${PIXITY_IDOPONT}`)
}

function pixityPentekLevel_(e) {
  const nev = e.keresztnev ? `Szia ${e.keresztnev}!` : 'Szia!'
  const targy = 'Ne felejtsd el: 40% a Pixitynél december 20-ig'
  const fo = 'A 40%-os Pixity kódodat december 20-ig használhatod foglaláskor. Ha már foglaltál, ezt nyugodtan hagyd figyelmen kívül.'
  const story = 'Ha voltál, jelölj meg minket a storydban (@side_quest.bp), és írd oda, hogy SideQuesttel mentél. Köszi szépen! 🙏'
  const lablec = 'Ezt azért kapod, mert igényeltél egy kódot a sidequestbp.hu-n.'
  const szoveg = [
    nev, '', fo, '', `Megnézem a kódom: ${e.link}`, '',
    story, '', 'Andris', 'SideQuest', `Instagram: @side_quest.bp (${INSTAGRAM_URL})`, '', '--', lablec,
  ].join('\n')
  const p = 'margin:0 0 16px 0;'
  const html = `<!doctype html>
<html lang="hu">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc_(targy)}</title>
</head>
<body style="margin:0;padding:16px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:22px;text-align:left;">
<div style="max-width:560px;">
<p style="margin:0 0 20px 0;"><img src="${LOGO_URL}" width="120" height="118" alt="SideQuest" style="display:block;width:120px;height:auto;border:0;"></p>
<p style="${p}">${esc_(nev)}</p>
<p style="${p}">${esc_(fo)}</p>
<p style="${p}"><a href="${esc_(e.link)}" style="display:inline-block;padding:10px 18px;background-color:${MARKA_KEK};color:${SOTETKEK};border:2px solid ${SOTETKEK};border-radius:3px;font-size:14px;font-weight:bold;text-decoration:none;">Megnézem a kódom</a></p>
<p style="${p}">${esc_(story)}</p>
<p style="margin:0 0 6px 0;">Andris<br>SideQuest</p>
<p style="margin:0 0 28px 0;font-size:13px;"><a href="${INSTAGRAM_URL}" style="color:inherit;">@side_quest.bp</a></p>
<p style="margin:0;font-size:12px;line-height:18px;color:#888888;">${esc_(lablec)}</p>
</div>
</body>
</html>`
  return { targy, szoveg, html }
}

function pixityPentekKuldes() {
  // Az idozito egyszeri: futas utan torli magat
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'pixityPentekKuldes')
    .forEach((t) => ScriptApp.deleteTrigger(t))
  const zar = LockService.getScriptLock()
  if (!zar.tryLock(30000)) throw new Error('Most fut egy másik küldés.')
  try {
    const valasz = rpc_('egyszeri_kuldes_lista', {
      p_token: token_(), p_kampany: PIXITY_KAMPANY, p_partner: 'pixity', p_kodok: PIXITY_KODOK, p_felfedett_is: true,
    })
    if (valasz.hiba) throw new Error(`Supabase: ${valasz.hiba}`)
    const lista = valasz.lista || []
    let kuldve = 0
    for (const e of lista) {
      try {
        const level = pixityPentekLevel_(e)
        MailApp.sendEmail({ to: e.email, subject: level.targy, body: level.szoveg, htmlBody: level.html, name: 'SideQuest', replyTo: VALASZ_CIM })
        kuldve++
      } catch (hiba) {
        console.error(`Nem sikerült elküldeni (${e.igenyles}): ${hiba}`)
        rpc_('egyszeri_kuldes_sikertelen', { p_token: token_(), p_kampany: PIXITY_KAMPANY, p_igenyles: e.igenyles })
      }
    }
    console.log(`Kampány: ${PIXITY_KAMPANY}. Elküldve: ${kuldve} / ${lista.length}.`)
  } finally {
    zar.releaseLock()
  }
}

/* =====================================================================
 * EGYSZERI KAMPANY (2026-12-03): Baltadobálás 50% meghosszabbitva
 * (dec. 7-10. is, hetfotol csutortokig). Egyszer kell futtatni, MA, a
 * supabase/balta_hosszabbitas.sql UTAN: baltaHosszabbitasKuldes(). A
 * cimzetteket a Supabase adja (egyszeri_kuldes_lista): csak a meg ervenyes,
 * be nem valtott, vissza nem adott igenylesek, egyben naplozva, igy egy
 * ujrafuttatas senkinek nem kuld ketszer, es automatikus emlekezteto sem megy.
 * ===================================================================== */

const BALTA2_KAMPANY = 'balta-1203'
const BALTA2_KODOK = ['RTVZ', 'UMEX', 'XG78', 'K4KN', 'ECKR', 'K43J', 'N9F8', 'EQDV']

function baltaHosszabbitasLevel_(e) {
  const nev = e.keresztnev ? `Szia ${e.keresztnev}!` : 'Szia!'
  const targy = 'Jövő héten is beválthatod az 50%-os Baltadobálás ajándékod'
  const fo = 'Jó hír: az 50%-os Baltadobálás ajándékodat jövő héten, december 7. és 10. között (hétfőtől csütörtökig) is beválthatod.'
  const lepesek = [
    `Foglalj időpontot a Baltadobálás oldalán: ${BALTA_FOGLALAS}`,
    'A helyszínen, fizetés előtt nyisd meg a sidequestbp.hu-n a Fiókom oldalt, nyomd meg a Beváltom a pultnál gombot, majd A pultnál vagyok, mutasd gombot.',
    'Mutasd meg a felugró képernyőt a pénztárnál.',
  ]
  const foglalas = 'Online legalább 24 órával előtte foglalj, aznapra telefonon.'
  const fontos = 'Fontos: ezeket a gombokat csak a helyszínen nyomd meg, közvetlenül fizetés előtt. A megerősítéssel az ajándék felhasználódik, és a képernyő 5 percig érvényes.'
  const vissza = 'Ha mégsem jutsz el, add vissza az ajándékot a Fiókom oldalon, hogy más is használhassa.'
  const lablec = 'Ezt azért kapod, mert igényeltél egy kódot a sidequestbp.hu-n.'

  const szoveg = [
    nev, '', fo, '', 'Így működik:',
    ...lepesek.map((l, i) => `${i + 1}. ${l}`), '',
    foglalas, '', fontos, '', vissza, '',
    'Andris', 'SideQuest', `Instagram: @side_quest.bp (${INSTAGRAM_URL})`, '', '--', lablec,
  ].join('\n')

  const p = 'margin:0 0 16px 0;'
  const lepesHtml = [
    `Foglalj időpontot a Baltadobálás oldalán: <a href="${BALTA_FOGLALAS}" style="color:inherit;">${esc_(BALTA_FOGLALAS)}</a>`,
    esc_(lepesek[1]),
    esc_(lepesek[2]),
  ]
  const html = `<!doctype html>
<html lang="hu">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc_(targy)}</title>
</head>
<body style="margin:0;padding:16px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:22px;text-align:left;">
<div style="max-width:560px;">
<p style="margin:0 0 20px 0;"><img src="${LOGO_URL}" width="120" height="118" alt="SideQuest" style="display:block;width:120px;height:auto;border:0;"></p>
<p style="${p}">${esc_(nev)}</p>
<p style="${p}">${esc_(fo)}</p>
<p style="margin:0 0 6px 0;">Így működik:</p>
<ol style="margin:0 0 16px 0;padding-left:22px;">
${lepesHtml.map((l) => `<li style="margin:0 0 6px 0;">${l}</li>`).join('\n')}
</ol>
<p style="${p}">${esc_(foglalas)}</p>
<p style="${p}">${esc_(fontos)}</p>
<p style="${p}">${esc_(vissza)}</p>
<p style="margin:0 0 6px 0;">Andris<br>SideQuest</p>
<p style="margin:0 0 28px 0;font-size:13px;"><a href="${INSTAGRAM_URL}" style="color:inherit;">@side_quest.bp</a></p>
<p style="margin:0;font-size:12px;line-height:18px;color:#888888;">${esc_(lablec)}</p>
</div>
</body>
</html>`
  return { targy, szoveg, html }
}

function baltaHosszabbitasKuldes() {
  const ora = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Budapest', hour: '2-digit', hourCycle: 'h23' }).format(new Date()))
  if (ora < 8 || ora >= 22) throw new Error('Éjjel (22:00-8:00) nem küldünk.')
  const zar = LockService.getScriptLock()
  if (!zar.tryLock(30000)) throw new Error('Most fut egy másik küldés, próbáld újra egy perc múlva.')
  try {
    const valasz = rpc_('egyszeri_kuldes_lista', {
      p_token: token_(), p_kampany: BALTA2_KAMPANY, p_partner: 'baltadobalas', p_kodok: BALTA2_KODOK,
    })
    if (valasz.hiba) throw new Error(`Supabase: ${valasz.hiba}`)
    const lista = valasz.lista || []
    let kuldve = 0
    for (const e of lista) {
      try {
        const level = baltaHosszabbitasLevel_(e)
        MailApp.sendEmail({ to: e.email, subject: level.targy, body: level.szoveg, htmlBody: level.html, name: 'SideQuest', replyTo: VALASZ_CIM })
        kuldve++
      } catch (hiba) {
        console.error(`Nem sikerült elküldeni (${e.igenyles}): ${hiba}`)
        rpc_('egyszeri_kuldes_sikertelen', { p_token: token_(), p_kampany: BALTA2_KAMPANY, p_igenyles: e.igenyles })
      }
    }
    console.log(`Kampány: ${BALTA2_KAMPANY}. Elküldve: ${kuldve} / ${lista.length}. Napi keretből maradt: ${MailApp.getRemainingDailyQuota()}`)
  } finally {
    zar.releaseLock()
  }
}

/* =====================================================================
 * EGYSZERI KAMPANY (2026-12-06/07): Baltadobálás 50%, csak csütörtökig +
 * kerdes (miert nem mennek). Kampany: balta-1206 (naplozva: egyszer megy,
 * automatikus emlekezteto nem megy ra). Ket mod:
 *   - baltaVasarnapKuldes(): vasarnap 22:00 elott, "Holnaptól csütörtökig".
 *   - baltaHetfoTelepites(): idozito hetfo (dec. 7.) 07:30-ra, a
 *     baltaHetfoKuldes() "Mától csütörtökig" szoveggel, utana torli magat.
 * ===================================================================== */

const BALTA3_KAMPANY = 'balta-1206'
const BALTA3_KODOK = ['RTVZ', 'UMEX', 'XG78', 'K4KN', 'ECKR', 'K43J', 'N9F8', 'EQDV', 'YUNE']
const BALTA3_HETFO = '2026-12-07T07:30:00+01:00'

function balta3Level_(e, mar) {
  const nev = e.keresztnev ? `Szia ${e.keresztnev}!` : 'Szia!'
  const targy = 'Csak csütörtökig: tiéd az 50%-os Balta'
  const fo = `${mar ? 'Mától' : 'Holnaptól'} csütörtökig, 4 napig még beválthatod az 50%-os Baltadobálás ajándékodat. Utána lejár. Szedd össze a haverokat, és foglalj időpontot!`
  const kerdes = 'Egy kérdés: tervezed, hogy elmész? Ha nem, mi tart vissza: nincs kivel, nincs időd, vagy valami más? Írj vissza egy szót, sokat segít.'
  const lepesek = [
    `Foglalj időpontot a Baltadobálás oldalán: ${BALTA_FOGLALAS}`,
    'A helyszínen, fizetés előtt nyisd meg a sidequestbp.hu-n a Fiókom oldalt, nyomd meg a Beváltom a pultnál gombot, majd A pultnál vagyok, mutasd gombot.',
    'Mutasd meg a felugró képernyőt a pénztárnál.',
  ]
  const fontos = 'Fontos: ezeket a gombokat csak a helyszínen nyomd meg, közvetlenül fizetés előtt. A megerősítéssel az ajándék felhasználódik, és a képernyő 5 percig érvényes.'
  const vissza = 'Ha mégsem jutsz el, add vissza az ajándékot a Fiókom oldalon, hogy más is használhassa.'
  const lablec = 'Ezt azért kapod, mert igényeltél egy kódot a sidequestbp.hu-n.'

  const szoveg = [
    nev, '', fo, '', kerdes, '', 'Így működik:',
    ...lepesek.map((l, i) => `${i + 1}. ${l}`), '',
    fontos, '', vissza, '', 'A SideQuest csapat', '', '--', lablec,
  ].join('\n')

  const p = 'margin:0 0 16px 0;'
  const lepesHtml = [
    `Foglalj időpontot a Baltadobálás oldalán: <a href="${BALTA_FOGLALAS}" style="color:inherit;">${esc_(BALTA_FOGLALAS)}</a>`,
    esc_(lepesek[1]),
    esc_(lepesek[2]),
  ]
  const html = `<!doctype html>
<html lang="hu">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc_(targy)}</title>
</head>
<body style="margin:0;padding:16px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:22px;text-align:left;">
<div style="max-width:560px;">
<p style="margin:0 0 20px 0;"><img src="${LOGO_URL}" width="120" height="118" alt="SideQuest" style="display:block;width:120px;height:auto;border:0;"></p>
<p style="${p}">${esc_(nev)}</p>
<p style="${p}">${esc_(fo)}</p>
<p style="${p}">${esc_(kerdes)}</p>
<p style="margin:0 0 6px 0;">Így működik:</p>
<ol style="margin:0 0 16px 0;padding-left:22px;">
${lepesHtml.map((l) => `<li style="margin:0 0 6px 0;">${l}</li>`).join('\n')}
</ol>
<p style="${p}">${esc_(fontos)}</p>
<p style="${p}">${esc_(vissza)}</p>
<p style="margin:0 0 28px 0;">A SideQuest csapat</p>
<p style="margin:0;font-size:12px;line-height:18px;color:#888888;">${esc_(lablec)}</p>
</div>
</body>
</html>`
  return { targy, szoveg, html }
}

function balta3Kuldes_(mar) {
  const ora = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Budapest', hour: '2-digit', hourCycle: 'h23' }).format(new Date()))
  if (ora < 7 || ora >= 22) throw new Error('Éjjel (22:00-7:00) nem küldünk.')
  const zar = LockService.getScriptLock()
  if (!zar.tryLock(30000)) throw new Error('Most fut egy másik küldés, próbáld újra egy perc múlva.')
  try {
    const valasz = rpc_('egyszeri_kuldes_lista', {
      p_token: token_(), p_kampany: BALTA3_KAMPANY, p_partner: 'baltadobalas', p_kodok: BALTA3_KODOK,
    })
    if (valasz.hiba) throw new Error(`Supabase: ${valasz.hiba}`)
    const lista = valasz.lista || []
    let kuldve = 0
    for (const e of lista) {
      try {
        const level = balta3Level_(e, mar)
        // Valaszcim: sidequestbp@gmail.com (VALASZ_CIM), a valaszokat ott latod
        MailApp.sendEmail({ to: e.email, subject: level.targy, body: level.szoveg, htmlBody: level.html, name: 'SideQuest', replyTo: VALASZ_CIM })
        kuldve++
      } catch (hiba) {
        console.error(`Nem sikerült elküldeni (${e.igenyles}): ${hiba}`)
        rpc_('egyszeri_kuldes_sikertelen', { p_token: token_(), p_kampany: BALTA3_KAMPANY, p_igenyles: e.igenyles })
      }
    }
    console.log(`Kampány: ${BALTA3_KAMPANY}. Elküldve: ${kuldve} / ${lista.length}. Napi keretből maradt: ${MailApp.getRemainingDailyQuota()}`)
  } finally {
    zar.releaseLock()
  }
}

/** Vasarnap este, 22:00 elott: "Holnaptól csütörtökig". */
function baltaVasarnapKuldes() {
  balta3Kuldes_(false)
}

/** Egyszer futtatni: idozito hetfo 07:30-ra ("Mától csütörtökig"). */
function baltaHetfoTelepites() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'baltaHetfoKuldes')
    .forEach((t) => ScriptApp.deleteTrigger(t))
  ScriptApp.newTrigger('baltaHetfoKuldes').timeBased().at(new Date(BALTA3_HETFO)).create()
  console.log(`Időzítve: ${BALTA3_HETFO}`)
}

function baltaHetfoKuldes() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'baltaHetfoKuldes')
    .forEach((t) => ScriptApp.deleteTrigger(t))
  balta3Kuldes_(true)
}

/* =====================================================================
 * Drop kodok levelei (2026-12-08, supabase/padel_felfedes.sql): foglalas,
 * aztan felfedes. 5 percenkent megnezi, mi esedekes
 * (public.drop_levelek_kovetkezo), es elkuldi:
 *   igenyles:       igenyles utan azonnal (kod nelkul)
 *   nap2:           fel nem fedett, 2 nappal az igenyles utan
 *   foglalas_lejar: fel nem fedett, 2 nappal a foglalas lejarta elott
 *   felfedes:       felfedeskor, a koddal es a lejarattal
 *   kod_lejar:      felfedett, 2 nappal a kod lejarta elott
 * Mikor, kinek es egyszer: a Supabase donti el (emlekeztetok 8-22 kozott). A
 * MOD / TESZT_EMAIL ugyanaz, mint az emlekeztetonel. Egyszer kell:
 * dropLevelekTelepites().
 * ===================================================================== */

/**
 * Egyszer kell futtatni: 5 percenkenti ellenorzes (duplikalas nelkul) es egy
 * futas. 2026-12-08: 1 perc helyett 5 perc, a napi trigger-futasido korlat
 * miatt (ingyenes fiok); az igenyles es a felfedes levele igy legfeljebb kb.
 * 5 perc mulva megy.
 */
function dropLevelekTelepites() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'dropLevelekFutas')
    .forEach((t) => ScriptApp.deleteTrigger(t))
  ScriptApp.newTrigger('dropLevelekFutas').timeBased().everyMinutes(5).create()
  dropLevelekFutas()
}

function dropLevelekFutas() {
  const zar = LockService.getScriptLock()
  if (!zar.tryLock(20000)) return
  try {
    const tul = PropertiesService.getScriptProperties()
    const mod = (tul.getProperty('MOD') || 'teszt').trim()
    const tesztEmail = (tul.getProperty('TESZT_EMAIL') || '').trim().toLowerCase()
    if (mod !== 'eles' && !tesztEmail) throw new Error('Teszt módban kell a TESZT_EMAIL.')
    const keret = MailApp.getRemainingDailyQuota()
    if (keret < 1) {
      console.log('Ma már elfogyott a Gmail küldési keret.')
      return
    }
    const valasz = rpc_('drop_levelek_kovetkezo', {
      p_token: token_(),
      p_teszt_email: mod === 'eles' ? null : tesztEmail,
      p_max: Math.min(keret, 20),
    })
    if (valasz.hiba) throw new Error(`Supabase: ${valasz.hiba} (rossz vagy visszavont EMLEKEZTETO_TOKEN)`)
    let kuldve = 0
    for (const e of valasz.lista || []) {
      if (mod !== 'eles' && String(e.email).toLowerCase() !== tesztEmail) {
        rpc_('drop_level_sikertelen', { p_token: token_(), p_igenyles: e.igenyles, p_fajta: e.fajta })
        continue
      }
      try {
        const level = dropLevel_(e)
        MailApp.sendEmail({ to: e.email, subject: level.targy, body: level.szoveg, htmlBody: level.html, name: 'SideQuest', replyTo: VALASZ_CIM })
        kuldve++
      } catch (hiba) {
        console.error(`Nem sikerült elküldeni (${e.igenyles}, ${e.fajta}): ${hiba}`)
        rpc_('drop_level_sikertelen', { p_token: token_(), p_igenyles: e.igenyles, p_fajta: e.fajta })
      }
    }
    if ((valasz.lista || []).length > 0) console.log(`Drop levelek. Mód: ${mod}. Elküldve: ${kuldve} / ${valasz.lista.length}.`)
  } finally {
    zar.releaseLock()
  }
}

/** Egy drop level (targy, sima szoveg, HTML), a fajta szerint. Gondolatjel nelkul. */
function dropLevel_(e) {
  const nev = e.keresztnev ? `Szia ${e.keresztnev}!` : 'Szia!'
  const mikor = datumMondat_(e.lejarat_iso)
  const felfedesNap = e.felfedes_nap || 8
  let targy
  let bekezdesek
  if (e.fajta === 'igenyles') {
    targy = `Megvan a helyed: ${e.partner}`
    bekezdesek = [
      `Lefoglaltuk neked: ${e.partner}, ${e.ajanlat}.`,
      `Így működik: foglalj időpontot a partnernél, és ha megvan, a Fiókodban fedd fel a kódot, majd foglaláskor írd be. Felfedés után ${felfedesNap} napod van felhasználni.`,
      `Ha addig nem fedted fel a kódot, a helyed ${mikor} felszabadul.`,
    ]
  } else if (e.fajta === 'nap2') {
    targy = `Megvan már az időpont? ${e.partner}`
    bekezdesek = [
      `Két napja lefoglaltad a helyed: ${e.partner}, ${e.ajanlat}.`,
      'Ha megvan az időpont, a Fiókodban fedd fel a kódot, és foglaláskor írd be.',
      `Ha addig nem fedted fel a kódot, a helyed ${mikor} felszabadul.`,
    ]
  } else if (e.fajta === 'foglalas_lejar') {
    targy = `Még 2 napig a tiéd a hely: ${e.partner}`
    bekezdesek = [
      `A helyed (${e.partner}, ${e.ajanlat}) ${mikor} felszabadul, ha addig nem fedted fel a kódot.`,
      'Ha mégsem mész, a Fiókodban visszaadhatod, így más kaphatja meg.',
    ]
  } else if (e.fajta === 'felfedes') {
    targy = `Itt a kódod: ${e.partner}`
    bekezdesek = [
      `A kódod: ${e.kod}`,
      `Foglaláskor írd be. Foglalásonként egy kód, és ${mikor} lejár.`,
      `Ajánlat: ${e.partner}, ${e.ajanlat}.`,
    ]
  } else {
    targy = `Még 2 napod van felhasználni: ${e.partner}`
    bekezdesek = [
      `A kódod (${e.kod}) ${mikor} lejár.`,
      'Ha már foglaltál vele, ezt nyugodtan hagyd figyelmen kívül.',
    ]
  }
  const story = 'Ha voltál, jelölj meg minket a storydban (@side_quest.bp), és írd oda, hogy SideQuesttel mentél. Köszi szépen! 🙏'
  const lablec = 'Ezt azért kapod, mert igényeltél egy kódot a sidequestbp.hu-n.'
  const gombok = [
    ...(e.foglalas_url ? [{ szoveg: 'Foglalj most', url: e.foglalas_url }] : []),
    { szoveg: 'Megnézem a Fiókomban', url: e.link },
  ]

  const szoveg = [
    nev, '', ...bekezdesek.flatMap((b) => [b, '']),
    ...gombok.map((g) => `${g.szoveg}: ${g.url}`), '',
    story, '', 'Andris', 'SideQuest', `Instagram: @side_quest.bp (${INSTAGRAM_URL})`, '', '--', lablec,
  ].join('\n')

  const p = 'margin:0 0 16px 0;'
  const nemToro = (s) => esc_(s).replace(esc_(mikor), esc_(mikor).replace(/-/g, '‑'))
  const gombHtml = gombok
    .map((g) => `<a href="${esc_(g.url)}" style="display:inline-block;margin:0 8px 8px 0;padding:10px 18px;background-color:${MARKA_KEK};color:${SOTETKEK};border:2px solid ${SOTETKEK};border-radius:3px;font-size:14px;font-weight:bold;text-decoration:none;">${esc_(g.szoveg)}</a>`)
    .join('')
  const bekezdesHtml = bekezdesek
    .map((b) => (e.kod && b === `A kódod: ${e.kod}`
      ? `<p style="${p}">A kódod: <strong style="font-family:Consolas,Menlo,monospace;font-size:18px;letter-spacing:1px;">${esc_(e.kod)}</strong></p>`
      : `<p style="${p}">${nemToro(b)}</p>`))
    .join('\n')
  const html = `<!doctype html>
<html lang="hu">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc_(targy)}</title>
</head>
<body style="margin:0;padding:16px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:22px;text-align:left;">
<div style="max-width:560px;">
<p style="margin:0 0 20px 0;"><img src="${LOGO_URL}" width="120" height="118" alt="SideQuest" style="display:block;width:120px;height:auto;border:0;"></p>
<p style="${p}">${esc_(nev)}</p>
${bekezdesHtml}
<p style="margin:0 0 8px 0;">${gombHtml}</p>
<p style="${p}">${esc_(story)}</p>
<p style="margin:0 0 6px 0;">Andris<br>SideQuest</p>
<p style="margin:0 0 28px 0;font-size:13px;"><a href="${INSTAGRAM_URL}" style="color:inherit;">@side_quest.bp</a></p>
<p style="margin:0;font-size:12px;line-height:18px;color:#888888;">${esc_(lablec)}</p>
</div>
</body>
</html>`
  return { targy, szoveg, html }
}

/** Kezi elonezet (nem kuld): a ot fajta level szovege a naploba, proba adattal. */
function dropLevelElonezet() {
  const alap = { keresztnev: 'Andris', partner: 'Padel King Savoya', ajanlat: '4 fővel 2 500 Ft/főtől a 60 perces játék', kod: 'PROBA-KOD', felfedes_nap: 8,
    lejarat_iso: new Date(Date.now() + 8 * 86400000).toISOString(), foglalas_url: 'https://playtomic.com/clubs/padel-king-savoya', link: 'https://sidequestbp.hu/fiokom/' }
  for (const fajta of ['igenyles', 'nap2', 'foglalas_lejar', 'felfedes', 'kod_lejar']) {
    const l = dropLevel_({ ...alap, fajta, kod: fajta === 'felfedes' || fajta === 'kod_lejar' ? alap.kod : null })
    console.log(`=== ${fajta}: ${l.targy}\n${l.szoveg}`)
  }
}
