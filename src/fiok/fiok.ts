import { useSyncExternalStore } from 'react'
import { teszteloEszkozJelolese } from './funnel'
import type { SupabaseClient } from '@supabase/supabase-js'
import { kliens, vanTaroltMunkamenet } from './kliens'
import { kinalatFrissitese } from './kinalat'

/**
 * A fiok allapota, egy helyen. A hero pirula, a belepo ablak, a Fiokom
 * oldal es kesobb a kartyak gombjai is ezt olvassak.
 *
 * "ismeretlen": a szerveren es a hidratalasnal, amikor meg nem tudjuk.
 * "kint": nincs belepve senki.
 * "bent": van munkamenet. Ha a keresznev null, a profil meg nincs kitoltve,
 *         ilyenkor a belepo ablak a profil lepessel folytatja.
 */
export type Fiok = {
  allapot: 'ismeretlen' | 'kint' | 'bent'
  email: string | null
  keresztnev: string | null
  /**
   * A sajat igenylesek (claims), legujabb elol. Null, amig nincs betoltve.
   * Ebbol tudja a kartya, hogy van-e aktiv beváltás, es ma bevaltotta-e mar.
   */
  igenylesek: Igenyles[] | null
  /**
   * Az igenylesek betoltese hibara futott (pl. nincs net). Ilyenkor az
   * igenylesek ures lista, a Fiokom oldal ujraprobalast kinal.
   */
  igenylesHiba: boolean
  /** Nyitva van-e a belepo ablak. */
  ablak: boolean
  /**
   * A belepo lap tetejen kilogo matrica szovege, ha a user a welcome
   * popupbol jott (pl. "−50% vár rád"). Null: az altalanos SideQuest matrica.
   */
  ablakCimke: string | null
  /**
   * "regisztracio": egy hely beváltás gombjarol vagy az ajandek popupbol
   * nyilt, ilyenkor a lap az ajandekkal kezd ("Regisztrálj 30 mp alatt").
   */
  ablakMod: 'belepes' | 'regisztracio'
  /** A legnagyobb valaszthato ajandek %, a regisztracios szoveghez. */
  ablakMax: number | null
  /**
   * Ennel a helynel nyiljon ki a beváltás ablak (regisztracio vagy belepes
   * utan, vagy a ?bevaltas=1 cimrol). A hely kartyaja nullazza.
   */
  bevaltasKeres: string | null
  /** A kartyahoz gorgessunk-e (a kiemelt helyrol nem: ott nyilik az ablak). */
  bevaltasGorget: boolean
  /** Kert-e heti tippeket e-mailben (profiles.marketing_opt_in). */
  marketing: boolean
  /** Kert-e e-mailt az uj dropokrol (profiles.drop_notify); null: meg nem dontott (= ki). */
  dropErtesites: boolean | null
  /**
   * Tesztelo fiok (profiles.tesztelo). A szerver (uj_jogosult) a tesztelonek
   * a meg ki nem kapcsolt partnernel is engedi a beváltást; a kliens ebbol
   * tudja, hogy ott is mutathatja a Beváltom gombot.
   */
  tesztelo: boolean
  /**
   * A regisztracios lapon a "Regisztráció nélkül folytatom" gomb ennel a
   * helynel (alap kedvezmeny, belepes nelkul). Null: nincs ilyen gomb.
   */
  ablakFolytatas: string | null
  /** Ennel a helynel induljon a belepes nelkuli beváltás; a kartya nullazza. */
  anonimKeres: string | null
}

/** Egy sor a claims tablabol, ahogy a user latja. */
export type Igenyles = {
  id: string
  offer_id: number
  partner_slug: string
  tipus: 'alap' | 'welcome' | 'drop'
  szoveg: string
  igenyelve: string
  bevaltva: string | null
  lejarat: string
  /** Online partnernel a kiosztott kod, kulonben null. */
  kod: string | null
  rovid_kod: string
  /** Visszaadott drop ("Mégsem kell"): a hely visszakerult a keretbe. */
  visszaadva?: string | null
  /** Ismetelheto drop igenylese (pl. Padel King). */
  ismetelheto?: boolean
  /** Mikor nezte meg az online kodjat ("Mutasd a kódom"); utana nem adhato vissza. */
  felfedve?: string | null
  /**
   * Drop foglalas (2026-12-08): a kod le van foglalva, de felfedesig nincs az
   * igenylesben (kod ures). Lasd src/fiok/kodIdo.ts.
   */
  kod_foglalva?: boolean
}

/**
 * A welcome ajandek allapota, a sajat igenylesekbol szamolva:
 *   nincs:     meg nem valasztott
 *   aktiv:     valasztott, a lejaratig a pultnal bevalthato
 *   bevaltott: felhasznalta, tobbet nem valaszthat
 *   lejart:    nem valtotta be idoben, ujra valaszthat
 */
export type WelcomeAllapot = {
  statusz: 'nincs' | 'aktiv' | 'bevaltott' | 'lejart'
  igenyles: Igenyles | null
}

/** Null, amig az igenylesek nincsenek betoltve. */
export function welcomeAllapot(igenylesek: Igenyles[] | null): WelcomeAllapot | null {
  if (igenylesek === null) return null
  // A visszaadott ("Mégsem kell") nem szamit: helyette valaszthat masikat
  const sajat = igenylesek.filter((c) => c.tipus === 'welcome' && !c.visszaadva)
  const bevaltott = sajat.find((c) => c.bevaltva !== null)
  if (bevaltott) return { statusz: 'bevaltott', igenyles: bevaltott }
  const utolso = sajat[0] ?? null
  if (!utolso) return { statusz: 'nincs', igenyles: null }
  return { statusz: Date.parse(utolso.lejarat) > Date.now() ? 'aktiv' : 'lejart', igenyles: utolso }
}

/** Valaszthat-e most welcome ajandekot. */
export const valaszthat = (w: WelcomeAllapot | null) => w !== null && (w.statusz === 'nincs' || w.statusz === 'lejart')

/** Az aktiv, meg be nem valtott welcome ajandek ennel a partnernel, ha van. */
export function aktivWelcome(igenylesek: Igenyles[] | null, slug: string): Igenyles | null {
  const w = welcomeAllapot(igenylesek)
  return w?.statusz === 'aktiv' && w.igenyles?.partner_slug === slug ? w.igenyles : null
}

const KINT = { email: null, keresztnev: null, igenylesek: null, igenylesHiba: false, marketing: false, dropErtesites: null, tesztelo: false }

const SZERVER: Fiok = {
  allapot: 'ismeretlen',
  ...KINT,
  ablak: false,
  ablakCimke: null,
  ablakMod: 'belepes',
  ablakMax: null,
  bevaltasKeres: null,
  bevaltasGorget: true,
  ablakFolytatas: null,
  anonimKeres: null,
}

let allapot: Fiok = SZERVER
const figyelok = new Set<() => void>()

function beallit(uj: Partial<Fiok>) {
  allapot = { ...allapot, ...uj }
  figyelok.forEach((f) => f())
}

let figyeloKesz = false

/**
 * A kliens, bekotott figyelovel. Barmelyik uton toltjuk be (tarolt
 * munkamenet vagy uj belepes), a kijelentkezest es a lejart munkamenetet
 * mindig eszrevesszuk, peldaul ha egy masik fulon lep ki.
 */
export async function sbKliens(): Promise<SupabaseClient> {
  const sb = await kliens()
  if (!figyeloKesz) {
    figyeloKesz = true
    sb.auth.onAuthStateChange((esemeny, munkamenet) => {
      if (esemeny === 'SIGNED_OUT' || !munkamenet) {
        beallit({ allapot: 'kint', ...KINT })
      }
    })
  }
  return sb
}

let elindult = false

/**
 * Egyszer fut, a bongeszoben. Ha nincs tarolt munkamenet, a konyvtarat
 * sem toltjuk be. Ha van, rogton "bent"-nek mutatjuk, hogy a pirulan ne
 * villanjon fel a "Belépés", es a hatterben ellenorizzuk.
 */
function indulas() {
  if (elindult || typeof window === 'undefined') return
  elindult = true

  if (!vanTaroltMunkamenet()) {
    beallit({ allapot: 'kint' })
    return
  }

  beallit({ allapot: 'bent' })
  void sbKliens().then(async (sb) => {
    const { data } = await sb.auth.getSession()
    if (!data.session) {
      beallit({ allapot: 'kint', ...KINT })
      return
    }
    await profilBetoltese()
  })
}

function feliratkozas(f: () => void) {
  figyelok.add(f)
  indulas()
  return () => figyelok.delete(f)
}

/**
 * Mukodik-e ennel a helynel a beváltás ennek a felhasznalonak: a hely be
 * van kapcsolva (partners.json ujBevaltas, a szerveren partners.uj_bevaltas),
 * vagy belepett tesztelo (a szerver uj_jogosult fuggvenye ugyanigy dont).
 * Ha nem, a Beváltom gomb meg sem jelenik.
 */
export const bevaltasElerheto = (ujBevaltas: boolean | undefined, fiok: Fiok) =>
  ujBevaltas === true || (fiok.allapot === 'bent' && fiok.tesztelo)

export function useFiok(): Fiok {
  return useSyncExternalStore(
    feliratkozas,
    () => allapot,
    () => SZERVER,
  )
}

export const belepesNyitasa = () =>
  beallit({ ablak: true, ablakCimke: null, ablakMod: 'belepes', ablakMax: null, ablakFolytatas: null })
/** A welcome popupbol: a lap tetejen a valasztott ajandek matricaja. */
export const belepesNyitasaAjandekkal = (cimke: string, max: number | null = null) =>
  beallit({ ablak: true, ablakCimke: cimke, ablakMod: 'regisztracio', ablakMax: max, ablakFolytatas: null })

/**
 * Regisztracio egy hely beváltás gombjarol: a lap az ajandekkal kezd, a
 * matrican a legnagyobb %. A visszautat a hivo menti (vissza.ts).
 */
export const regisztracioNyitasa = (max: number | null, folytatas: string | null = null) =>
  beallit({
    ablak: true,
    ablakCimke: max !== null ? `Akár −${max}% vár rád` : 'Ajándék vár rád',
    ablakMod: 'regisztracio',
    ablakMax: max,
    ablakFolytatas: folytatas,
  })

/** Ennel a helynel induljon a belepes nelkuli beváltás; null: kesz. */
export const anonimKerese = (slug: string | null) => beallit({ anonimKeres: slug })

/** Ennel a helynel nyiljon ki a beváltás ablak; null: kesz. */
export const bevaltasKerese = (slug: string | null, gorget = true) =>
  beallit({ bevaltasKeres: slug, bevaltasGorget: gorget })
export const belepesBezarasa = () => beallit({ ablak: false })

/** Felhasznalonak mutathato hiba, mindig magyarul. */
export class FiokHiba extends Error {
  /** Gepnek szolo ok, ha a hivo maskepp kezelne (pl. "hibas_kod"). */
  ok?: string

  constructor(uzenet: string, ok?: string) {
    super(uzenet)
    this.ok = ok
  }
}

function forditas(hiba: unknown): FiokHiba {
  const h = hiba as { code?: string; status?: number; message?: string; name?: string }
  if (h?.code === 'over_email_send_rate_limit' || h?.code === 'over_request_rate_limit' || h?.status === 429) {
    return new FiokHiba('Most túl sok kódot kértél. Várj egy kicsit, és próbáld újra.')
  }
  // A Supabase a rossz es a lejart kodra ugyanazt mondja; a hivo az ido
  // alapjan donti el, melyik volt (lasd BelepesAblak)
  if (h?.code === 'otp_expired' || /expired|invalid/i.test(h?.message ?? '')) {
    return new FiokHiba('Ez a kód hibás vagy lejárt. Nézd meg újra, vagy kérj új kódot.', 'hibas_kod')
  }
  if (h?.code === 'email_address_invalid' || h?.code === 'validation_failed') {
    return new FiokHiba('Ez az e-mail-cím nem tűnik jónak. Nézd meg, nincs-e elírva.')
  }
  if (h?.name === 'AuthRetryableFetchError' || h?.name === 'TypeError') {
    return new FiokHiba('Nincs kapcsolat. Ellenőrizd a netet, és próbáld újra.')
  }
  return new FiokHiba('Valami félrement. Próbáld újra pár másodperc múlva.')
}

/** Betolti a sajat profilt. Ha meg nincs, a keresztnev null marad. */
export async function profilBetoltese() {
  const sb = await sbKliens()
  const { data: felhasznalo } = await sb.auth.getUser()
  if (!felhasznalo.user) {
    beallit({ allapot: 'kint', ...KINT })
    return
  }
  // Minden oszlop: igy az uj oszlopok (pl. marketing_opt_in) hianya sem rontja el
  const { data } = await sb.from('profiles').select('*').maybeSingle()
  beallit({
    allapot: 'bent',
    email: felhasznalo.user.email ?? null,
    keresztnev: (data?.first_name as string | undefined) ?? null,
    marketing: data?.marketing_opt_in === true,
    dropErtesites: typeof data?.drop_notify === 'boolean' ? (data.drop_notify as boolean) : null,
    tesztelo: data?.tesztelo === true,
  })
  if (data?.tesztelo === true) teszteloEszkozJelolese()
  await igenylesekBetoltese()
}

/** A sajat igenylesek. Az RLS miatt mas userei nem jonnek le. */
export async function igenylesekBetoltese() {
  const sb = await sbKliens()
  const { data, error } = await sb
    .from('claims')
    // Minden oszlop: igy az uj oszlopok (pl. visszaadva) hianya sem rontja el
    .select('*')
    .order('igenyelve', { ascending: false })
  beallit({ igenylesek: error ? [] : ((data ?? []) as Igenyles[]), igenylesHiba: Boolean(error) })
}

/** A szerver valasza egy helyszini beváltásra, ezt mutatja a teljes kepernyo. */
export type AktivBevaltas = {
  id: string
  partner: string
  tipus: 'alap' | 'welcome' | 'drop'
  szoveg: string
  jelveny: string | null
  keresztnev: string
  rovidKod: string
  lejarat: number
  /** A szerver es a telefon orajanak kulonbsege, ezredmasodpercben. */
  eltolas: number
  /** Belepes nelkuli beváltás: nincs nev, alatta a regisztracios sor. */
  anonim?: boolean
  /** A megerositesben megadott letszam vagy vegosszeg (lasd partners.json extraField). */
  extra?: BevaltasExtra
}

export type BevaltasExtra = { tipus: 'letszam' | 'ar'; ertek: number }

/**
 * A beváltás plusz adata (letszam / vegosszeg) a szerverre, a havi
 * elszamolashoz. A beváltás mar megtortent: ha ez nem sikerul (pl. meg nincs
 * a szerveren a bevaltas_adat fuggveny), a kepernyo attol meg mukodik.
 */
export async function bevaltasAdatMentese(igenyles: string, extra: BevaltasExtra): Promise<boolean> {
  try {
    const sb = await sbKliens()
    const { data, error } = await sb.rpc('bevaltas_adat', {
      p_igenyles: igenyles,
      p_letszam: extra.tipus === 'letszam' ? extra.ertek : null,
      p_vegosszeg: extra.tipus === 'ar' ? extra.ertek : null,
    })
    return !error && (data as { statusz?: string } | null)?.statusz === 'ok'
  } catch {
    return false
  }
}

const BEVALTAS_UZENET: Record<string, string> = {
  nincs_belepve: 'Lejárt a belépésed. Lépj be újra.',
  nincs_profil: 'Előbb add meg a keresztneved a Fiókom oldalon.',
  nincs_ajanlat: 'Ennél a helynél most nincs beváltható kedvezmény.',
  nem_elerheto: 'Ennél a helynél még nem működik a beváltás.',
  ma_nem_ervenyes: 'Ez a kedvezmény ma nem érvényes. Nézd meg a feltételeket.',
  napi_limit: 'Ma már beváltottad ennél a helynél. Holnap újra beválthatod.',
  elfogyott: 'Erre a hónapra elfogyott a keret.',
}

/**
 * Alap kedvezmeny: az igenyles es a beváltás egy lepes. Helyszini
 * partnernel a teljes kepernyo adatai jonnek vissza, online partnernel a
 * kod. A szabalyokat (napi limit, keret, napok) a szerver ellenorzi, itt
 * csak forditunk. Utana a sajat listat es a kinalatot is frissitjuk.
 */
export async function alapBevaltasa(ajanlat: number): Promise<{ kepernyo: AktivBevaltas | null; kod: string | null }> {
  const sb = await sbKliens()
  const kuldve = Date.now()
  const { data, error } = await sb.rpc('alap_bevaltas', { p_ajanlat: ajanlat })
  if (error) throw forditas(error)
  const v = data as Record<string, unknown> | null
  const statusz = String(v?.statusz ?? '')
  void kinalatFrissitese()
  void igenylesekBetoltese()
  if (statusz !== 'ok' || !v) {
    throw new FiokHiba(BEVALTAS_UZENET[statusz] ?? 'Nem sikerült a beváltás. Próbáld újra.')
  }
  if (v.mod === 'online_kod') return { kepernyo: null, kod: String(v.kod) }
  return { kod: null, kepernyo: kepernyoAdat(v, kuldve) }
}

const ANONIM_UZENET: Record<string, string> = {
  nincs_ajanlat: 'Ennél a helynél most nincs beváltható kedvezmény.',
  nem_elerheto: 'Ennél a helynél még nem működik a beváltás.',
  ma_nem_ervenyes: 'Ez a kedvezmény ma nem érvényes. Nézd meg a feltételeket.',
  belepes_kell: 'Ennél a helynél a kódhoz be kell lépned.',
}

/**
 * Alap kedvezmeny belepes nelkul (pl. 16 even aluliaknak): ugyanaz a
 * kepernyo, mint belepve, nev nelkul; kozos online kodnal (Pixity) a kod.
 * A szerver nevtelenul szamolja (helyenkent, naponta), szemelyes adat nelkul.
 */
export async function alapBevaltasaAnonim(ajanlat: number): Promise<{ kepernyo: AktivBevaltas | null; kod: string | null }> {
  const sb = await sbKliens()
  const kuldve = Date.now()
  const { data, error } = await sb.rpc('alap_bevaltas_anonim', { p_ajanlat: ajanlat })
  if (error) throw forditas(error)
  const v = data as Record<string, unknown> | null
  const statusz = String(v?.statusz ?? '')
  if (statusz !== 'ok' || !v) {
    throw new FiokHiba(ANONIM_UZENET[statusz] ?? 'Nem sikerült a beváltás. Próbáld újra.')
  }
  if (v.mod === 'online_kod') return { kepernyo: null, kod: String(v.kod) }
  return { kod: null, kepernyo: { ...kepernyoAdat(v, kuldve), anonim: true } }
}

/** A szerver valaszabol a teljes kepernyo adatai. */
function kepernyoAdat(v: Record<string, unknown>, kuldve: number): AktivBevaltas {
  // A halozati ido felet hozzaadjuk, igy az ora masodpercre pontos marad
  const megjott = Date.now()
  const eltolas = Date.parse(String(v.most)) - (kuldve + megjott) / 2
  return {
    id: String(v.id),
    partner: String(v.partner),
    tipus: v.tipus === 'welcome' ? 'welcome' : v.tipus === 'drop' ? 'drop' : 'alap',
    szoveg: String(v.szoveg),
    jelveny: v.jelveny ? String(v.jelveny) : null,
    keresztnev: v.keresztnev ? String(v.keresztnev) : '',
    rovidKod: String(v.rovid_kod),
    lejarat: Date.parse(String(v.lejarat)),
    eltolas,
  }
}

const WELCOME_UZENET: Record<string, string> = {
  nincs_belepve: 'Lejárt a belépésed. Lépj be újra.',
  nincs_profil: 'Előbb add meg a keresztneved a Fiókom oldalon.',
  mar_bevaltotta: 'Az üdvözlő ajándékodat már beváltottad.',
  mar_valasztott: 'Már választottál ajándékot. Előbb azt váltsd be.',
  nincs_ajanlat: 'Ez az ajánlat már nem elérhető.',
  nem_elerheto: 'Ennél a helynél még nem működik az ajándék.',
  elfogyott: 'Ez az ajánlat közben elfogyott. Válassz egy másikat.',
  nincs_ajandek: 'Nincs aktív üdvözlő ajándékod.',
  online_partner: 'Ennél a helynél a kódodat foglaláskor kell beírni.',
  mar_felhasznalt: 'Az üdvözlő ajándékodat már beváltottad.',
  lejart: 'Ez az ajándék már lejárt. Válassz egy másikat.',
  ma_nem_ervenyes: 'Ez az ajándék ma nem érvényes. Nézd meg a feltételeket.',
  meg_nem_indult: 'Ez az ajándék még nem választható.',
  mar_visszaadtad: 'Ezt az ajándékot visszaadtad, újra nem választhatod. Válassz egy másikat.',
}

/** Welcome ajandek valasztasa. Hogy jar-e meg darab, azt a szerver donti el. */
export async function welcomeValasztasa(ajanlat: number) {
  const sb = await sbKliens()
  const { data, error } = await sb.rpc('welcome_valasztas', { p_ajanlat: ajanlat })
  if (error) throw forditas(error)
  const statusz = String((data as { statusz?: string } | null)?.statusz ?? '')
  void kinalatFrissitese()
  await igenylesekBetoltese()
  if (statusz !== 'ok') throw new FiokHiba(WELCOME_UZENET[statusz] ?? 'Nem sikerült a választás. Próbáld újra.')
}

/**
 * Welcome vagy drop bevaltasa a pultnal, ugyanazzal a teljes kepernyovel.
 * Online partnernel nincs ilyen: ott a kod kiadasa a beváltás.
 */
export async function igenylesBevaltasa(igenyles: string): Promise<AktivBevaltas> {
  const sb = await sbKliens()
  const kuldve = Date.now()
  const { data, error } = await sb.rpc('igenyles_bevaltas', { p_igenyles: igenyles })
  if (error) throw forditas(error)
  const v = data as Record<string, unknown> | null
  const statusz = String(v?.statusz ?? '')
  void igenylesekBetoltese()
  if (statusz !== 'ok' || !v) throw new FiokHiba(BEVALTAS2_UZENET[statusz] ?? 'Nem sikerült a beváltás. Próbáld újra.')
  return kepernyoAdat(v, kuldve)
}

const BEVALTAS2_UZENET: Record<string, string> = {
  ...WELCOME_UZENET,
  meg_nem_bevalthato: 'Ez a kód még nem váltható be. Nézd meg, mikortól érvényes.',
  ma_nem_ervenyes: 'Ez a kód ma nem váltható be. Nézd meg, melyik napokon érvényes.',
  visszaadva: 'Ezt a kódot visszaadtad.',
  nincs_igenyles: 'Ezt a kódot nem találjuk a fiókodban.',
  mar_felhasznalt: 'Ezt a kódot már beváltottad.',
  lejart: 'Ez a kód lejárt.',
}

const DROP_UZENET: Record<string, string> = {
  nincs_belepve: 'Lejárt a belépésed. Lépj be újra.',
  nincs_profil: 'Előbb add meg a keresztneved a Fiókom oldalon.',
  nincs_ajanlat: 'Ez a drop már nem elérhető.',
  nem_elerheto: 'Ennél a helynél még nem működik a drop.',
  meg_nem_indult: 'A drop még nem indult el.',
  lezarult: 'A drop lezárult.',
  mar_igenyelted: 'Ebből a dropból már igényeltél.',
  van_aktiv: 'Már van aktív kódod ebből a dropból. Előbb használd fel.',
  varakozas: 'Még nem igényelheted újra. Nézd meg a visszaszámlálót.',
  elfogyott: 'Elfogyott. Legközelebb gyorsabbnak kell lenned!',
}

/** Drop igenylese. Hogy jar-e meg darab, azt a szerver donti el. */
export async function dropIgenyles(ajanlat: number) {
  const sb = await sbKliens()
  const { data, error } = await sb.rpc('drop_igenyles', { p_ajanlat: ajanlat })
  if (error) throw forditas(error)
  const statusz = String((data as { statusz?: string } | null)?.statusz ?? '')
  void kinalatFrissitese()
  await igenylesekBetoltese()
  if (statusz !== 'ok') throw new FiokHiba(DROP_UZENET[statusz] ?? 'Nem sikerült az igénylés. Próbáld újra.')
}

const VISSZAADAS_UZENET: Record<string, string> = {
  nincs_belepve: 'Lejárt a belépésed. Lépj be újra.',
  nincs_igenyles: 'Ezt a kódot nem találjuk a fiókodban.',
  mar_visszaadva: 'Ezt már visszaadtad.',
  lejart: 'Ez a kód már lejárt, nem adható vissza.',
  mar_bevaltva: 'Beváltott ajándékot nem lehet visszaadni.',
  mar_felfedve: 'A kódot már megnézted, ezért nem adható vissza.',
}

/**
 * Az online kod felfedese ("Mutasd a kódom"): a szerver rogziti (az elso
 * ideje szamit), utana a kod latszik, es mar nem adhato vissza.
 */
export async function kodFelfedese(igenyles: string) {
  const sb = await sbKliens()
  const { data, error } = await sb.rpc('kod_felfedese', { p_igenyles: igenyles })
  if (error) throw forditas(error)
  const v = data as { statusz?: string; felfedve?: string; kod?: string | null; lejarat?: string } | null
  if (v?.statusz === 'lejart') throw new FiokHiba('Ez a foglalás már lejárt, a helyed felszabadult.')
  if (v?.statusz !== 'ok') throw new FiokHiba('Nem sikerült megnyitni a kódot. Próbáld újra.')
  const felfedve = v.felfedve ?? new Date().toISOString()
  // Foglalasnal a kod es az uj lejarat a valaszban jon (2026-12-08)
  beallit({
    igenylesek: (allapot.igenylesek ?? []).map((c) =>
      c.id === igenyles ? { ...c, felfedve, kod: v.kod ?? c.kod, lejarat: v.lejarat ?? c.lejarat } : c,
    ),
  })
  // Kozos kodnal a szerver felfedeskor a lejaratot is atallitja (pixity_lejarat.sql): ujratoltes
  void igenylesekBetoltese()
}

/**
 * Drop vagy welcome ajandek visszaadasa ("Mégsem kell"): a hely azonnal
 * visszakerul a keretbe, ugyanazt utana nem igenyelheti ujra. Welcome-nal
 * helyette masik ajandekot valaszthat. A szabalyokat a szerver ellenorzi.
 */
export async function visszaadas(igenyles: string) {
  const sb = await sbKliens()
  const { data, error } = await sb.rpc('visszaadas', { p_igenyles: igenyles })
  if (error) throw forditas(error)
  const statusz = String((data as { statusz?: string } | null)?.statusz ?? '')
  void kinalatFrissitese()
  await igenylesekBetoltese()
  if (statusz !== 'ok') throw new FiokHiba(VISSZAADAS_UZENET[statusz] ?? 'Nem sikerült visszaadni. Próbáld újra.')
}

/** 6 jegyu kodot kuld e-mailben. Uj cimnel a fiokot is letrehozza. */
export async function kodKuldese(email: string) {
  const sb = await sbKliens()
  const { error } = await sb.auth.signInWithOtp({
    email: email.trim(),
    options: { shouldCreateUser: true },
  })
  if (error) throw forditas(error)
}

/** Ellenorzi a kodot. Siker utan igaz, ha a profil meg nincs kitoltve. */
export async function kodEllenorzese(email: string, kod: string): Promise<{ ujFiok: boolean }> {
  const sb = await sbKliens()
  const { error } = await sb.auth.verifyOtp({ email: email.trim(), token: kod.trim(), type: 'email' })
  if (error) throw forditas(error)
  await profilBetoltese()
  return { ujFiok: allapot.keresztnev === null }
}

const PROFIL_UZENET: Record<string, string> = {
  nincs_belepve: 'Lejárt a belépésed. Lépj be újra.',
  hianyzo_elfogadas: 'Mindkét négyzetet be kell pipálnod a folytatáshoz.',
  rossz_nev: 'Írd be a keresztneved (legfeljebb 40 karakter).',
}

/** Elmenti a keresztnevet es a ket elfogadast. A szabalyt a szerver ellenorzi. */
export async function profilMentese(keresztnev: string, elmult16: boolean, elfogadja: boolean, marketing?: boolean) {
  const sb = await sbKliens()
  // A marketing hozzajarulas csak az uj rendszerben megy at (a regi hivas 3 parameteres)
  const { data, error } = await sb.rpc('profil_mentese', {
    p_keresztnev: keresztnev,
    p_elmult_16: elmult16,
    p_elfogadja: elfogadja,
    ...(marketing === undefined ? {} : { p_marketing: marketing }),
  })
  if (error) throw forditas(error)
  const statusz = (data as { statusz?: string } | null)?.statusz
  if (statusz !== 'ok') throw new FiokHiba(PROFIL_UZENET[statusz ?? ''] ?? 'Nem sikerült menteni. Próbáld újra.')
  await profilBetoltese()
}

/** Heti tippek e-mailben: megadas vagy visszavonas. */
export async function marketingBeallitasa(be: boolean) {
  const sb = await sbKliens()
  const { data, error } = await sb.rpc('marketing_beallitasa', { p_be: be })
  if (error) throw forditas(error)
  if ((data as { statusz?: string } | null)?.statusz !== 'ok') {
    throw new FiokHiba('Nem sikerült menteni. Próbáld újra.')
  }
  beallit({ marketing: be })
}

/** "Szólj e-mailben, ha új drop indul" (supabase/drop_ertesites.sql). */
export async function dropErtesitesBeallitasa(be: boolean) {
  const sb = await sbKliens()
  const { data, error } = await sb.rpc('drop_ertesites_beallitasa', { p_be: be })
  if (error) throw forditas(error)
  if ((data as { statusz?: string } | null)?.statusz !== 'ok') {
    throw new FiokHiba('Nem sikerült menteni. Próbáld újra.')
  }
  beallit({ dropErtesites: be })
}

/** A funnel lepesei, ahogy az admin oldal mutatja. */
export const FUNNEL_LEPESEK = [
  'popup_shown',
  'registration_started',
  'registration_completed',
  'gift_chosen',
  'first_redemption',
] as const

export type FunnelOsszesito =
  | { statusz: 'nem_admin' }
  | { statusz: 'ok'; lepesek: Record<(typeof FUNNEL_LEPESEK)[number], number>; hetek: string[] }

/** Admin: lepesenkenti darabszam egy hetre (hetfo, "2026-11-09") vagy osszesen. */
export async function funnelOsszesito(het: string | null): Promise<FunnelOsszesito> {
  const sb = await sbKliens()
  const { data, error } = await sb.rpc('funnel_osszesito', het ? { p_het: het } : {})
  if (error) throw forditas(error)
  return data as FunnelOsszesito
}

/** Drop tolcser lepesei (supabase/padel_felfedes.sql), a sorrendjukben. */
export const DROP_LEPESEK = [
  'kartya_latta',
  'igenylem',
  'belepes_indult',
  'belepes_kesz',
  'igenyles_kesz',
  'felfedve',
  'foglalj_most',
  'megosztas',
] as const

export type DropTolcserOsszesito =
  | { statusz: 'nem_admin' }
  | { statusz: 'ok'; lepesek: { lepes: (typeof DROP_LEPESEK)[number]; het: number; ossz: number }[] }

/** Admin: a drop tolcser lepesenkent, az utolso 7 nap es az osszes. */
export async function dropTolcserOsszesito(): Promise<DropTolcserOsszesito> {
  const sb = await sbKliens()
  const { data, error } = await sb.rpc('drop_tolcser_osszesito')
  if (error) throw forditas(error)
  return data as DropTolcserOsszesito
}

export type AdminBevaltas = {
  kod: string
  /** "2026-11-15", budapesti ido */
  datum: string
  /** "18:07" */
  ido: string
  szoveg: string
  tipus: 'alap' | 'welcome' | 'drop'
  keresztnev: string | null
  /** Belepes nelkuli beváltás (nevtelen). */
  anonim?: boolean
  /** A megerositesben megadott letszam (pl. Baltadobálás), ha van. */
  letszam?: number | null
  /** A kasszanal kapott vegosszeg kedvezmeny elott, Ft (pl. Yoáron), ha van. */
  vegosszeg?: number | null
}

/**
 * Tesztelonek: a sajat igenylesei es beváltásai torlese (supabase/teszt_reset.sql),
 * hogy ujra bevalthasson es ujra valaszthasson ajandekot. Visszaadja, hany
 * sor torlodott.
 */
export async function tesztBevaltasokTorlese(): Promise<number> {
  const sb = await sbKliens()
  const { data, error } = await sb.rpc('teszt_bevaltasok_torlese')
  if (error) throw new FiokHiba('Nem sikerült a törlés (lehet, hogy a szerveren még nincs bekapcsolva).')
  const v = data as { statusz?: string; torolve?: number } | null
  if (v?.statusz !== 'ok') throw new FiokHiba(v?.statusz === 'nem_tesztelo' ? 'Ez csak tesztelő fióknak működik.' : 'Nem sikerült a törlés.')
  void kinalatFrissitese()
  await igenylesekBetoltese()
  return v.torolve ?? 0
}

/** Admin: egy hely beváltásai egy honapban (a honap barmelyik napja jo). */
export async function adminBevaltasok(
  partner: string,
  honap: string,
): Promise<{ statusz: 'nem_admin' } | { statusz: 'ok'; sorok: AdminBevaltas[] }> {
  const sb = await sbKliens()
  const { data, error } = await sb.rpc('admin_bevaltasok', { p_partner: partner, p_honap: honap })
  if (error) throw forditas(error)
  return data as { statusz: 'nem_admin' } | { statusz: 'ok'; sorok: AdminBevaltas[] }
}

/** Meres (supabase/indulas_ejfel.sql, admin_meres): egy honap esemenyei, szemelyes adat nelkul. */
export type MeresSor = {
  ido: string
  partner: string
  tipus: 'alap' | 'ajandek' | 'drop' | 'kattintas'
  esemeny: string
  kod: string | null
  letszam: number | null
  vegosszeg: number | null
  belepve: boolean | null
}
export type MeresDb = { esemeny: string; tipus: string; db: number }
export type AdminMeres =
  | { statusz: 'nem_admin' }
  | {
      statusz: 'ok'
      napok: (MeresDb & { nap: string })[]
      partnerek: (MeresDb & { partner: string })[]
      sorok: MeresSor[]
    }

export async function adminMeres(honap: string): Promise<AdminMeres> {
  const sb = await sbKliens()
  const { data, error } = await sb.rpc('admin_meres', { p_honap: honap })
  if (error) throw forditas(error)
  return data as AdminMeres
}

export async function kijelentkezes() {
  const sb = await sbKliens()
  await sb.auth.signOut()
  beallit({ allapot: 'kint', ...KINT })
}

/** Torli a fiokot minden adattal, utana kilepteti a bongeszot is. */
export async function fiokTorlese() {
  const sb = await sbKliens()
  const { data, error } = await sb.rpc('fiok_torlese')
  if (error) throw forditas(error)
  if ((data as { statusz?: string } | null)?.statusz !== 'ok') {
    throw new FiokHiba('Nem sikerült törölni a fiókot. Lépj be újra, és próbáld meg még egyszer.')
  }
  // A szerveren mar nincs meg a fiok, ezert csak helyben toroljuk a munkamenetet
  await sb.auth.signOut({ scope: 'local' })
  beallit({ allapot: 'kint', ...KINT })
}
