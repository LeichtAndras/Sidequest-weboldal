/**
 * Megosztasi kepek (og:image) 1200x630-ban, a partnerek meglevo hero
 * fotojabol (public/venues/<slug>.webp, 960x720). Csak a <head> hivatkozik
 * rajuk, az oldalon nem latszanak. Ujrafuttathato:
 *
 *   node scripts/og-kepek.mjs
 *
 * Kimenet: public/og/<slug>.jpg
 */
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const gyoker = join(dirname(fileURLToPath(import.meta.url)), '..')
const ki = join(gyoker, 'public/og')
mkdirSync(ki, { recursive: true })

const partners = JSON.parse(readFileSync(join(gyoker, 'src/data/partners.json'), 'utf8'))
for (const p of partners) {
  if (!p.venue) continue
  const forras = join(gyoker, 'public/venues', p.venue)
  const cel = join(ki, `${p.slug}.jpg`)
  // A fotok fokusza kozepen van; a 4:3 -> 1200:630 vagas a teteje es alja
  await sharp(forras)
    .resize(1200, 630, { fit: 'cover', position: 'centre' })
    .jpeg({ quality: 82, mozjpeg: true })
    .toFile(cel)
  console.log(`og/${p.slug}.jpg`)
}
