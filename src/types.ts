export type Partner = {
  name: string
  /** URL resz a megosztashoz, pl. "magic-rooms". Innen jon a /magic-rooms/ cim. */
  slug: string
  /**
   * Helye a fooldali partnerlistaban (1 = elso). Egy szam atirasaval
   * valtoztathato; a regisztracios / ajandek listak is ezt kovetik. A Mai
   * Quest valasztasa nem ezt, hanem a partners.json eredeti sorrendjet nezi.
   */
  sorrend?: number
  /** A felvetel datuma, pl. "2026-10-15". Ures: nem uj partner. */
  addedDate?: string
  discount: string
  /**
   * "helyszini": a kasszanal, gombnyomassal valtja be.
   * "online_kod": foglalaskor egyedi koddal (3. fazis).
   */
  redemptionMode?: 'helyszini' | 'online_kod'
  /**
   * Partnerenkenti kapcsolo az uj fiokos beváltáshoz. Hamisnal a latogato
   * a regi modon latja (QR, kozos kod). Teszteleshez ?uj=1, lasd
   * src/fiok/kapcsolo.ts.
   */
  ujBevaltas?: boolean
  /**
   * Rejtett partner (pl. Padel King Savoya az elesites elott): a kartya, a
   * partner oldal es a dropja csak elonezetben latszik (?uj=1 a fejlesztoi
   * szerveren, az eles oldalon tesztelonek). Mas latogato semmit nem lat
   * belole, a partner oldala es a sitemap sora sem keszul el.
   */
  rejtett?: boolean
  /**
   * Csak drop van, alap kedvezmeny nincs (pl. Padel King): a kartya matricaja
   * es a partner oldal kedvezmeny resze a dropot mutatja, a lepesek helyen a
   * drop kartyaja all (igenyles, foglalas, Beváltom).
   */
  csakDrop?: boolean
  /**
   * Fejenkenti ar rovid szovege (pl. Padel King: "2 500 Ft/főtől"). Ahol
   * megadva, a kartyan a chip alatt, a /drop/ oldalon a banner alatt, a
   * partner oldal drop blokkjaban latszik. Ures: semmi.
   */
  perPersonNote?: string
  /**
   * A fejenkenti ar alapja egy rovid sorban (pl. Padel King: "Hétköznap 7 és
   * 17 óra között, 60 perces játék 4 fővel, a kedvezménnyel."). A popupban a
   * fejenkenti ar alatt latszik.
   */
  perPersonAlap?: string
  /**
   * A partner rendes fejenkenti ara ugyanarra (pl. Padel King: "3 250 Ft/fő",
   * 60 perc, hetkoznap napkozben, 4 fo), athuzva a kedvezmenyes ar elott. Csak
   * valodi, aktualis partner ar lehet (Fttv.); a forras a perPersonRegularForras-ban.
   */
  perPersonRegular?: string
  /** A rendes ar forrasa es ellenorzesi datuma (nem latszik az oldalon). */
  perPersonRegularForras?: string
  /**
   * Foglalas telefonon (kiirt szam, pl. "+36 30 123 4567"), ha nincs online
   * foglalas. Ures: nem latszik. Az igenyelt kod foglalasi blokkjaban.
   */
  foglalasTelefon?: string
  /**
   * Ha nincs mit foglalni (pl. Base Bar): egy rovid mondat a foglalasi blokkban,
   * pl. "Nem kell foglalni, gyere be nyitvatartási időben."
   */
  foglalasSzoveg?: string
  /** A drop szazalekos matricaja (pl. −25%) ne latsszon sehol ennel a helynel. */
  hideDropBadge?: boolean
  /**
   * A partner fizet nekunk (vendegenkent / jutalek / kampanydij): a kartyan es
   * a partner oldalon "Fizetett partnerség" jeloles (Fttv. melléklet 11.).
   */
  fizetoPartner?: boolean
  /** Fizetett kampany (pl. Padel King): a jeloles a drop oldalon es a Mai Quest helyen is. */
  fizetettKampany?: boolean
  /** A kartya kepenek alt szovege, ha nem a kategoriabol kepzett. */
  kepAlt?: string
  /** Online partnernel a foglalasi oldal, ide visz a kod mellett a gomb. */
  bookingUrl?: string
  /**
   * Kell-e elore foglalni: kotelezo (csak idoponttal), ajanlott (erdemes, de
   * foglalas nelkul is lehet), nincs (csak menj el). Ebbol keszulnek a
   * beváltási lepesek az uj rendszerben.
   */
  booking?: 'kotelezo' | 'ajanlott' | 'nincs'
  /**
   * A bemutato foglalasi lepesenek szovege, ha nem az alap "Foglalj időpontot"
   * (pl. Sugár Bowling: "Ajánlott előre pályát foglalni…"). Ha van, a hely
   * ket lepeses (foglalas, aztan Beváltom).
   */
  foglalasLepes?: string
  /** Napkorlatos udvozlo ajandeknal a foglalasi mondat az /ajandek/ oldalon (pl. Baltadobálás). */
  ajandekLepes?: string
  /** A Beváltom lepes szovege, ha nem az alap (pl. Yoáron: "A kasszánál… írd be a végösszeget…"). */
  bevaltasLepes?: string
  /** A foglalasi gomb felirata, ha nem "Időpontfoglalás" (pl. "Jegyvásárlás", "Asztalfoglalás"). */
  bookingLabel?: string
  /** Foglalasi tudnivalo az ajandek mellett (pl. "Online legalább 24 órával előtte foglalj, aznapra telefonon."). */
  bookingNote?: string
  /**
   * A helyszinkep fajlneve a /public/venues mappabol, pl. "base-bar.webp".
   * Az npm run helyszinek irja be. Uj hely eseten eleg ezt megadni.
   */
  venue?: string
  category: string
  redeem: string
  /** Online kuponkod, ha van. Ilyenkor megjelenik a Masolas gomb. */
  code?: string
  /** Kep utvonala a public mappabol, pl. "/images/base-bar.jpg". A nyers foto. */
  image?: string
  /** CSS object-position a kephez, pl. "center 20%". Ures: kozep. */
  imagePosition?: string
  /**
   * Kep a lenyilo panel tetejen, a leiras folott, teljes szelessegben.
   * A /public/partnerkepek mappabol a fajlnev kiterjesztes nelkul, pl.
   * "yoaron-ralph-lauren". A scripts/helyszinek.mjs keszit belole webp-et
   * ket szelessegben, vagas nelkul, igy a kepen levo szoveg nem esik le.
   */
  panelImage?: string
  /** A panelkep alt szovege. Panelkep mellett mindig legyen megadva. */
  panelImageAlt?: string
  /**
   * Mely napokon hasznalhato a kedvezmeny. 1 = hetfo ... 7 = vasarnap.
   * Hianyzo vagy ures lista eseten minden nap. A mai ajanlat ez alapjan
   * hagyja ki azt, aki aznap zarva van vagy akinel a kedvezmeny nem el.
   * Pl. a Magic Rooms feltetele: "Csak hetkoznap ervenyes."
   */
  openDays?: number[]
  /**
   * Szerepeljen-e a mai ajanlat forgatasaban. Hianyzo mezo eseten igen.
   * A false teljes kihagyast jelent, nem csak egy-egy napot: ilyenkor a
   * hely sosem kerul fel mai vagy holnapi ajanlatkent.
   */
  dailyPick?: boolean
  /**
   * Az ajanlat szunetel (pl. Magic Rooms, 2026-12-08): a hely kimarad a
   * listakbol, a Mai Questbol es a partnerszambol, de a sajat oldala (/slug/)
   * mukodik: a kartya ott kinyilik, az ajanlat helyen "Új ajánlat hamarosan."
   */
  ajanlatSzunetel?: boolean
  /**
   * Csak regisztracios ajandek van a helyen, alap kedvezmeny nincs (2026-12-11,
   * Magic Rooms): a kartyan az ajandek cimkeje es a szabad helyek, /ajandek/ linkkel.
   */
  csakAjandek?: boolean
  /** A kartya cimkeje, pl. "50% regisztrációs ajándék" */
  ajandekCimke?: string
  /**
   * A kiemelt hely (Mai Quest) kepe: valodi foto a helyrol vagy a termekrol,
   * a /public mappabol, pl. "/venues/sugar-bowling.webp". Ha van -640-es
   * valtozata, azt is hasznaljuk.
   */
  heroImage?: string
  /**
   * A hely logoja, ha nincs valodi foto. A kiemelt helyen ilyenkor kicsiben,
   * matricakent a falra ragasztva latszik.
   */
  logo?: string
  /** A hely szine (pl. "#d6334a"): erre szinezzuk a fal hatteret logo vagy kep nelkul. */
  brandColor?: string
  /**
   * Plusz adat a "pultnál vagyok" megerositesben, a gomb folott (nem kulon
   * kepernyo): "letszam" (Hányan vagytok?, 1-30, alapbol 2) vagy "ar" (a
   * kasszanal kapott vegosszeg kedvezmeny elott, Ft). A kodkepernyon nagyban
   * latszik, es a beváltással egyutt mentodik a havi elszamolashoz.
   */
  extraField?: 'letszam' | 'ar' | null
  /** "Mi ez": egy mondat, mit csinalsz ott (a bemutato elejen, a foto alatt). */
  tagline?: string
  /**
   * Mire vonatkozik a kedvezmeny, pl. "a jegy árából", "fejenként", "a teljes
   * árból". Csak ha biztosan tudjuk; null: nem latszik.
   */
  kedvezmenyMire?: string | null
  /** Mikor ervenyes, ha korlatozott (pl. "Csak hétköznap."), a kedvezmeny soraban. */
  kedvezmenyMikor?: string | null
  /**
   * Kozlemenyes beváltás (pl. Magic Rooms): az utalas kozlemenyebe irando kod.
   * Ha van, a hely sem pultnal beváltós, sem online kodos: nincs Beváltom gomb
   * es nincs kodkepernyo, a kedvezmenyt a helyszinen adjak.
   */
  kozlemenyKod?: string | null
  /** Gyors infok ikonnal (idotartam, letszam, ar/fo). Csak valos adat; ami nincs, az kimarad. */
  infok?: { ikon: 'ido' | 'letszam' | 'ar'; szoveg: string }[]
  /** "Miért menj?" pontok. Jelenleg nem jelenik meg (a bemutato rovid), ures marad. */
  miertJo?: string[]
  /** Nyitvatartas egy sorban, ha megvan (pl. "H-P 14-22, Szo-V 10-22"). */
  nyitvatartas?: string
  /** Lenyilo resz. Ami ures, az nem jelenik meg. */
  description?: string
  address?: string
  steps?: string[]
  conditions?: string
}
