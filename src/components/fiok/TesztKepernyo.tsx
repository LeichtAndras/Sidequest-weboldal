import { useState } from 'react'
import BevaltasKepernyo from './BevaltasKepernyo'
import type { AktivBevaltas } from '../../fiok/fiok'

/**
 * CSAK a fejlesztoi szerveren (npm run dev, lasd App.tsx): a kasszai
 * kepernyo kitalalt adattal, hogy valodi beváltás nelkul lehessen nezni.
 *
 *   ?kepernyo=alap | mq | mqszoveg | welcome | drop | perc | lejart | regi | anonim | feltetel | letszam | leonoria | ar
 *   (az alap nevben direkt "ANdris": a kepernyo nagybetusito formazasat mutatja)
 */
const ESETEK: Record<string, Omit<AktivBevaltas, 'lejarat' | 'eltolas'> & { hatra: number }> = {
  alap: { id: 't1', partner: 'Sugár Bowling', tipus: 'alap', szoveg: '10% kedvezmény', jelveny: '10%', keresztnev: 'ANdris', rovidKod: 'SB-047', hatra: 297 },
  mq: { id: 't2', partner: 'Sugár Bowling', tipus: 'alap', szoveg: '15% kedvezmény · Mai Quest', jelveny: '15%', keresztnev: 'Andris', rovidKod: 'SB-048', hatra: 297 },
  mqszoveg: {
    id: 't3',
    partner: 'Baltadobálás',
    tipus: 'alap',
    szoveg: '30% kedvezmény · Mai Quest · +1 ingyen dobás',
    jelveny: '30%',
    keresztnev: 'Andris',
    rovidKod: 'BD-012',
    hatra: 297,
  },
  welcome: { id: 't4', partner: 'TimeHeist', tipus: 'welcome', szoveg: '40% kedvezmény', jelveny: '40%', keresztnev: 'Kristóf', rovidKod: 'TH-003', hatra: 297 },
  drop: { id: 't5', partner: 'TimeHeist', tipus: 'drop', szoveg: '2 fő 1 áráért', jelveny: null, keresztnev: 'Andris', rovidKod: 'TH-118', hatra: 297 },
  perc: { id: 't6', partner: 'Sugár Bowling', tipus: 'alap', szoveg: '15% kedvezmény · Mai Quest', jelveny: '15%', keresztnev: 'Andris', rovidKod: 'SB-1204', hatra: 42 },
  lejart: { id: 't7', partner: 'Sugár Bowling', tipus: 'alap', szoveg: '20% kedvezmény', jelveny: '20%', keresztnev: 'Andris', rovidKod: 'SB-031', hatra: 0 },
  anonim: { id: 't9', partner: 'Baltadobálás', tipus: 'alap', szoveg: '25% kedvezmény', jelveny: '25%', keresztnev: '', rovidKod: 'BD-013', hatra: 297, anonim: true },
  feltetel: { id: 't10', partner: 'SugárMozi', tipus: 'alap', szoveg: '20% kedvezmény', jelveny: '20%', keresztnev: 'andris', rovidKod: 'SM-021', hatra: 297 },
  // Plusz mezo a kod alatt (partners.json extraField)
  letszam: { id: 't11', partner: 'Baltadobálás', tipus: 'alap', szoveg: '25% kedvezmény', jelveny: '25%', keresztnev: 'Andris', rovidKod: 'BD-014', hatra: 297, extra: { tipus: 'letszam', ertek: 4 } },
  leonoria: { id: 't13', partner: 'Leonoria Kvízbox', tipus: 'alap', szoveg: '10% kedvezmény', jelveny: '10%', keresztnev: 'Andris', rovidKod: 'LK-012', hatra: 297, extra: { tipus: 'letszam', ertek: 2 } },
  ar: { id: 't12', partner: 'Yoáron', tipus: 'alap', szoveg: '10% kedvezmény', jelveny: '10%', keresztnev: 'Andris', rovidKod: 'YO-007', hatra: 297, extra: { tipus: 'ar', ertek: 12500 } },
  regi: { id: 't8', partner: 'Sugár Bowling', tipus: 'alap', szoveg: '20% kedvezmény', jelveny: '20%', keresztnev: 'Andris', rovidKod: 'K7QM', hatra: 297 },
}

export default function TesztKepernyo() {
  const [eset] = useState(() => {
    const nev = new URLSearchParams(window.location.search).get('kepernyo')
    const e = nev ? ESETEK[nev] : undefined
    if (!e) return null
    const { hatra, ...adat } = e
    return { ...adat, lejarat: Date.now() + hatra * 1000, eltolas: 0 } satisfies AktivBevaltas
  })
  const [nyitva, setNyitva] = useState(true)
  if (!eset || !nyitva) return null
  return <BevaltasKepernyo bevaltas={eset} onBezar={() => setNyitva(false)} />
}
