import E from './data/esemeny-outfitverseny.json'
import EsemenyBlokk, { instaLinkek } from './components/EsemenyBlokk'

/**
 * Esemeny oldal (2026-12-12): SideQuest Outfit Battle, /outfitverseny/ (a cim
 * marad). Ide mennek a hirdetesek, es ezt indexeli a Google. Ugyanaz a
 * tartalom, mint a fooldal tetejen, amig az esemeny atveszi (EsemenyBlokk):
 * plakat, Előjelentkezem, nyeremenyek, reszletek. Az adatok egy fajlban:
 * src/data/esemeny-outfitverseny.json.
 */
export default function Outfitverseny() {
  return (
    <div className="relative min-h-dvh ev-oldal">
      <div className="oldal-hatter" />

      <header className="op-fejlec">
        <a href="/" className="op-logo" aria-label="SideQuest főoldal">
          {/* Az uj marka logo (mint a fooldalon), 94 KB; a regi atlatszo PNG 629 KB volt egy 61 px-es kepnek */}
          <img src="/sidequest-logo-uj-540.webp" alt="SideQuest" width={540} height={530} />
        </a>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-[480px] px-5 pb-14">
        <EsemenyBlokk />
      </main>
    </div>
  )
}

const EMAIL = 'sidequestbp@gmail.com'

/**
 * /outfitverseny/szabalyzat/ (2026-12-10): az Outfit Battle, a vasarloi
 * sorsolas es a napkozbeni sorsolasok szabalyzata, Andris szovege szo szerint.
 * A szekhely es az adoszam az Impresszumbol (Impresszum.tsx).
 */
export function OutfitSzabalyzat() {
  return (
    <div className="relative min-h-dvh">
      <div className="oldal-hatter" />
      <div className="tartalom-szakasz">
        <div className="tartalom-arnyek" />
        <div className="relative z-10 mx-auto w-full max-w-[480px] px-5 pt-10 pb-12 md:max-w-[640px]">
          <a href={`/${E.slug}/`} className="mozi-vissza">
            Vissza az Outfit Battle-höz
          </a>
          <h1 className="mozi-cim">Outfit Battle – Szabályzat</h1>
          <div className="mozi-oldal-panel">
            <div className="tn-panel-belso mozi-panel adat-szoveg sz-szoveg">
              <h2 className="adat-alcim">1. Szervező</h2>
              <p>
                Az Outfit Battle eseményt és a hozzá kapcsolódó nyereményjátékokat a SideQuest (Leicht András egyéni vállalkozó,
                székhely: 1119 Budapest, Rátz László utca 25/B, adószám: 92230037-1-43, e-mail:{' '}
                <a href={`mailto:${EMAIL}`}>{EMAIL}</a>) szervezi a Budapest Vintage Store-ral együttműködésben.
              </p>

              <h2 className="adat-alcim">2. Időpont és helyszín</h2>
              <p>
                2026. december 19., szombat, 11:00–18:00, Budapest Vintage Store, 1053 Budapest, Kossuth Lajos utca 15. A részvétel
                ingyenes.
              </p>

              <h2 className="adat-alcim">3. Ki vehet részt?</h2>
              <p>
                Bárki részt vehet, aki az esemény ideje alatt személyesen megjelenik a helyszínen. Előjelentkezés nem feltétele a
                részvételnek. 16 év alatti résztvevő is nevezhet; 18 év alatti nyertes a nyereményt szülője vagy törvényes
                képviselője beleegyezésével veheti át. A szervezők és családtagjaik nem nyerhetnek.
              </p>

              <h2 className="adat-alcim">4. Outfit Battle</h2>
              <p>
                <strong>Nevezés:</strong>{' '}
                {instaLinkek(
                  'gyere el a legjobb outfitedben, posztold ki Instagram storyba, és jelöld meg a @side_quest.bp és a @budapestvintagestore oldalát. A story legyen nyilvános, hogy lássuk a jelölést.',
                )}
              </p>
              <p>
                <strong>A nyertesek kiválasztása:</strong>{' '}
                {instaLinkek(
                  'a nyertesek egy részét a SideQuest és a Budapest Vintage Store csapata választja ki, a többi nyertest a közönség szavazata alapján hirdetjük ki. A szavazás módját a helyszínen és a @side_quest.bp Instagram-oldalon ismertetjük.',
                )}
              </p>
              <p>
                <strong>Nyeremények:</strong> Ed Hardy pulcsi, Ralph Lauren póló, 2 órás padel 4 főre, 1 óra bowling a Sugár
                Bowlingban, 2 mozijegy, Pixity 6 főre. Hogy melyik nyertes melyik nyereményt kapja, azt a szervező dönti el.
              </p>

              <h2 className="adat-alcim">5. Sorsolás a vásárlók között</h2>
              <p>
                {instaLinkek(
                  'Aki december 19-én 11:00 és 18:00 között vásárol a Budapest Vintage Store-ban, automatikusan részt vesz egy vadonatúj ESSENTIALS pulcsi sorsolásán (a nyertes által választott színben és méretben, a készlet erejéig). Ehhez a vásárláson kívül más teendő nincs. A sorsolás a napi vásárlási blokkok alapján történik; a nyertes blokk számát a @side_quest.bp és a @budapestvintagestore Instagram-oldalán hirdetjük ki, a nyereményt a blokk felmutatásával lehet átvenni a boltban.',
                )}
              </p>

              <h2 className="adat-alcim">6. Sorsolások az esemény alatt</h2>
              <p>
                Az esemény alatt több kisebb nyereményt is kisorsolunk a helyszínen jelen lévők között. A sorsolások idejét és módját
                a helyszínen jelentjük be. A nyertesnek a húzáskor jelen kell lennie; ha nincs jelen, újat húzunk.
              </p>

              <h2 className="adat-alcim">7. Eredményhirdetés és értesítés</h2>
              <p>
                {instaLinkek(
                  'Az Outfit Battle nyerteseit az esemény után a @side_quest.bp Instagram-oldalon hirdetjük ki, és Instagram-üzenetben értesítjük őket. Ha a nyertes (vagy a vásárlói sorsolás nyertese) az eredményhirdetéstől számított 7 napon belül nem jelentkezik, a nyeremény másnak adható.',
                )}
              </p>

              <h2 className="adat-alcim">8. A nyeremények átvétele</h2>
              <p>
                A nyeremények átvételének módját a nyertessel egyeztetjük. A nyeremény készpénzre nem váltható és nem cserélhető. A
                partnerhelyszínek (padel, bowling, mozi, Pixity) nyereményei az adott helyszín foglalási és nyitvatartási szabályai
                szerint használhatók fel.
              </p>

              <h2 className="adat-alcim">9. Adatkezelés</h2>
              <p>
                A nyertesek kiválasztásához és értesítéséhez csak az Instagram-nevet használjuk, kizárólag erre a célra. A nyertesek
                Instagram-nevét az eredményhirdetésben közzétehetjük. Részletek: <a href="/adatkezeles/">sidequestbp.hu/adatkezeles/</a>
              </p>

              <h2 className="adat-alcim">10. Egyéb</h2>
              <p>
                A szervező fenntartja a jogot, hogy a szabályzatot indokolt esetben módosítsa; a módosítást ezen az oldalon tesszük
                közzé. Kérdés esetén: <a href={`mailto:${EMAIL}`}>{EMAIL}</a>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
