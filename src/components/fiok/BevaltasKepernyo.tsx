import { useEffect, useState } from "react";
import { gorgetesZarolasa } from "../../fiok/gorgetesZar";
import { createPortal } from "react-dom";
import partnersData from "../../data/partners.json";
import type { Partner } from "../../types";
import type { AktivBevaltas } from "../../fiok/fiok";
import { nevFormazas } from "../../fiok/nev";
import { extraFelirat, extraOlvasasa } from "../../fiok/extraMezo";

const partnerek = partnersData as Partner[];

/** A kepernyo 5 percig el a beváltás utan; ehhez fogy a csik. */
const ELETTARTAM = 5 * 60 * 1000;

const ORA_FORMA = new Intl.DateTimeFormat("hu-HU", {
  timeZone: "Europe/Budapest",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

const HONAP = new Intl.DateTimeFormat("hu-HU", {
  timeZone: "Europe/Budapest",
  month: "short",
});
const NAP = new Intl.DateTimeFormat("hu-HU", {
  timeZone: "Europe/Budapest",
  day: "numeric",
});
const HET_NAPJA = new Intl.DateTimeFormat("hu-HU", {
  timeZone: "Europe/Budapest",
  weekday: "long",
});

/** "NOV. 26., CSÜTÖRTÖK" (a nagybetus a CSS-bol jon). */
const datumSor = (ido: number) =>
  `${HONAP.format(ido).replace(/\.?$/, ".")} ${NAP.format(ido).replace(/\.?$/, ".")}, ${HET_NAPJA.format(ido)}`;

const ket = (n: number) => String(n).padStart(2, "0");

/** "10%" -> "−10%"; mas jelveny (pl. "2=1") marad. */
function kedvezmenySzoveg(jelveny: string): string {
  const szam = jelveny.trim().match(/^(\d+)\s?%$/);
  return szam ? `−${szam[1]}%` : jelveny;
}

/**
 * A szerver szovegebol: "15% kedvezmény · Mai Quest · +1 ingyen ital".
 * A fo resz a kedvezmeny, utana a Mai Quest jelzes es a szoveges extra.
 */
function szovegReszek(szoveg: string) {
  const reszek = szoveg.split(" · ");
  const mq = reszek.indexOf("Mai Quest");
  return {
    fo: reszek[0],
    maiQuest: mq >= 0,
    extra: mq >= 0 ? reszek.slice(mq + 1).join(" · ") || null : null,
  };
}

type Props = {
  bevaltas: AktivBevaltas;
  onBezar: () => void;
};

/**
 * A pultnal felmutatott kodkepernyo, minden pultnal beváltós partnernel
 * ugyanez. A pultosnak 2 mp alatt latnia kell: mi a kedvezmeny, hogy a
 * kepernyo el (nem kepernyokep), es hogy meg ervenyes.
 *
 * A tobbi ablakkal azonos marka hatteren, az oldal kartya-stilusaval (krem,
 * sotetkek korvonal, kemeny eltolt arnyek), gorgetes nelkul (360x640-en is):
 *   felso sor: kis logo, bezaras (krem kor)
 *   a hely fotoja a nevvel
 *   a kedvezmeny nagyban, a MAI QUEST felirat stilusaban; alatta
 *   "1 kód / foglalás", a feltetel, es ha van, a letszam / vegosszeg pirula
 *   az elo kartya: pulzalo pont + datum, masodpercre jaro ora, 5 perc alatt
 *   fogyo csik, atuszo fenycsik (kepernyokep ellen), es perforacio alatt az
 *   azonosito (belepve mellette kicsiben a nev)
 *
 * Az orat a szerver idejehez igazitjuk. 5 perc utan: a hatter es a kartya
 * szurke, az ora helyen piros "LEJÁRT", a pont eltunik, a csik ures.
 */
export default function BevaltasKepernyo({ bevaltas, onBezar }: Props) {
  const [most, setMost] = useState(() => Date.now() + bevaltas.eltolas);
  const [kepHiba, setKepHiba] = useState(false);

  // A masodpercre jaro ora es a fogyo csik
  useEffect(() => {
    const ido = window.setInterval(
      () => setMost(Date.now() + bevaltas.eltolas),
      250,
    );
    return () => window.clearInterval(ido);
  }, [bevaltas.eltolas]);

  // A kepernyo ne aludjon el, amig a pultos nezi
  useEffect(() => {
    let zar: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & {
      wakeLock?: {
        request: (t: "screen") => Promise<{ release: () => Promise<void> }>;
      };
    };
    nav.wakeLock
      ?.request("screen")
      .then((z) => (zar = z))
      .catch(() => {});
    return () => {
      void zar?.release().catch(() => {});
    };
  }, []);

  // Esc zar; a lap alatta nem gorog (iOS-on is, lasd gorgetesZar.ts)
  useEffect(() => {
    const billentyu = (e: KeyboardEvent) => {
      if (e.key === "Escape") onBezar();
    };
    window.addEventListener("keydown", billentyu);
    const feloldas = gorgetesZarolasa();
    return () => {
      window.removeEventListener("keydown", billentyu);
      feloldas();
    };
  }, [onBezar]);

  const maradek = Math.max(0, bevaltas.lejarat - most);
  const lejart = maradek <= 0;
  const mp = Math.ceil(maradek / 1000);
  const arany = Math.min(1, maradek / ELETTARTAM);

  const partner = partnerek.find((p) => p.name === bevaltas.partner);
  const kep = partner?.venue && !kepHiba ? `/venues/${partner.venue}` : null;
  const { fo, maiQuest, extra } = szovegReszek(bevaltas.szoveg);
  const kedvezmeny = bevaltas.jelveny ? kedvezmenySzoveg(bevaltas.jelveny) : fo;
  const feltetel = partner?.conditions?.trim() || null;
  const nev = bevaltas.keresztnev ? nevFormazas(bevaltas.keresztnev) : null;
  // Letszam / vegosszeg a megerositesbol (ujranyitaskor a helyi tarolobol)
  const pluszAdat = bevaltas.extra ?? extraOlvasasa(bevaltas.id);
  const ora = lejart ? bevaltas.lejarat : most;

  return createPortal(
    <div
      className={`kk${lejart ? " kk-lejart" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Kedvezmény beváltása, ${bevaltas.partner}`}
    >
      <div className="kk-belso">
        {/* 1. Felso sor: kis logo, bezaras */}
        <div className="kk-fejlec">
          <img
            className="kk-logo"
            src="/sidequest-logo-uj-fejlec.webp"
            alt="SideQuest"
            width={34}
            height={28}
          />
          <button
            type="button"
            className="kk-zaro"
            onClick={onBezar}
            aria-label="Bezárás"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M6 6l12 12M18 6 6 18"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>

        {/* A tobbi a fejlec alatti helyen, fuggolegesen kozepen */}
        <div className="kk-tartalom">
          {/* 2. A hely fotoja a nevvel */}
          <div className="kk-foto-sav">
            {kep ? (
              <img
                className="kk-foto"
                src={kep}
                alt=""
                decoding="async"
                onError={() => setKepHiba(true)}
              />
            ) : null}
            <h2 className="kk-nev">{bevaltas.partner}</h2>
          </div>

          {/* 3. A kedvezmeny */}
          <div className="kk-kedvezmeny-resz">
            {/* A MAI QUEST felirat stilusa: feher kitoltes, vastag sotetkek korvonal */}
            <p
              className={`kk-kedvezmeny${bevaltas.jelveny ? "" : " kk-kedvezmeny-szoveg"}`}
            >
              <span className="kk-kedvezmeny-hatso" aria-hidden="true">
                {kedvezmeny}
              </span>
              <span className="kk-kedvezmeny-elso">{kedvezmeny}</span>
            </p>
            <p className="kk-kicsi">
              {maiQuest ? `Mai Quest${extra ? ` · ${extra}` : ""} · ` : ""}1 kód
              / foglalás
            </p>
            {feltetel ? (
              <p className="kk-kicsi kk-feltetel">{feltetel}</p>
            ) : null}
            {pluszAdat ? (
              <p
                className="kk-plusz"
                aria-label={
                  pluszAdat.tipus === "letszam"
                    ? `${pluszAdat.ertek} fő`
                    : `Végösszeg: ${extraFelirat(pluszAdat)}`
                }
              >
                {extraFelirat(pluszAdat)}
              </p>
            ) : null}
          </div>

          {/* 4. Az elo kartya */}
          <div className="kk-elo-kartya">
            {/* Lassan atuszo fenycsik: kepernyokepen all, elo kepernyon mozog */}
            <span className="kk-fenycsik" aria-hidden="true" />
            <p className="kk-elo-sor">
              {!lejart ? <span className="kk-pont" aria-hidden="true" /> : null}
              {lejart ? datumSor(ora) : `Élő · ${datumSor(ora)}`}
            </p>
            {lejart ? (
              <p className="kk-ora kk-ora-lejart" role="status">
                Lejárt
              </p>
            ) : (
              <p className="kk-ora" role="timer" aria-live="off">
                {ORA_FORMA.format(ora)}
              </p>
            )}
            <div className="kk-ido-sor">
              <div
                className="kk-csik"
                role="progressbar"
                aria-label="Hátralévő idő"
                aria-valuemin={0}
                aria-valuemax={300}
                aria-valuenow={mp}
              >
                <span
                  className="kk-csik-toltes"
                  style={{ transform: `scaleX(${arany})` }}
                />
              </div>
              <span className="kk-hatra">
                {lejart ? "0:00" : `Még ${Math.floor(mp / 60)}:${ket(mp % 60)}`}
              </span>
            </div>
            {/* 5. Az azonosito, a perforacio alatt: minden, amit a pultos nez, egy helyen */}
            <div className="kk-azonosito">
              <p className="kk-kicsi kk-cimke">Azonosító</p>
              <p className="kk-kod-sor">
                <span className="kk-kod">{bevaltas.rovidKod}</span>
                {nev ? (
                  <span className="kk-kicsi kk-nev-kicsi">{nev}</span>
                ) : null}
              </p>
            </div>
          </div>

        </div>
      </div>
    </div>,
    document.body,
  );
}
