#!/bin/sh
# A plakatbol ket fajl. Az oldalon mutatott, tomoritett JPG (-web.jpg) mindig
# ebbol keszul. Az OG kep (-og.jpg) itt egyszinu hatterrel keszul (gyors
# tartalek); a 2026-12-10-i, hatar nelkuli valtozat a scripts/esemeny-og.mjs-sel
# (lasd ott). A hatter szine hex, # nelkul (masodik parameter).
#
#   sh scripts/esemeny-og.sh public/esemeny/outfitbattle.png C9C9C9
#
# Eredmeny:
#   public/esemeny/outfitbattle-og.jpg   megosztasi kep (OG), 1200x630
#   public/esemeny/outfitbattle-web.jpg  az oldalon mutatott plakat (ugyanaz a
#                                        meret, JPEG, joval kisebb fajl)
# Plakat csere: az uj PNG a helyere, es ez a szkript ujra.
set -e
PLAKAT="${1:-public/esemeny/outfitbattle.png}"
SZIN="${2:-C9C9C9}"
KI="${PLAKAT%.*}-og.jpg"
WEB="${PLAKAT%.*}-web.jpg"
TMP="$(mktemp -d)"
sips -Z 630 "$PLAKAT" --out "$TMP/kicsi.png" >/dev/null
sips --resampleHeight 630 "$TMP/kicsi.png" --out "$TMP/kicsi.png" >/dev/null
sips -s format jpeg -s formatOptions 88 -p 630 1200 --padColor "$SZIN" "$TMP/kicsi.png" --out "$KI" >/dev/null
rm -rf "$TMP"
sips -s format jpeg -s formatOptions 82 "$PLAKAT" --out "$WEB" >/dev/null
sips -g pixelWidth -g pixelHeight "$KI" | tail -2
ls -la "$KI" "$WEB" | awk '{print $5, $9}'
echo "Kesz: $KI, $WEB"
