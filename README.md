# Study Notes
Static portal and public learning cards, with private local-browser progress. No WordPress or PHP needed.

## Routes
- `/`: study menu (`index.html`, `portal.css`). Language Notes and Daily English Geography Quiz are enabled.
- `/language/`: original Language Notes (`language/index.html`). The page uses the root `app.js`, `style.css`, `apple-touch-icon.png` and `data/` files via its base URL. Keeping the same origin and progress keys preserves existing local-browser progress. Update the existing root `data/` directory, not a duplicate under `language/`.
- `/geography/`: daily English geography quiz; see `geography/README.md` for data and publishing workflow.
- Future geomorphology and travel-language sections can be added without changing existing data.

## Publish
GitHub Pages: Settings > Pages > Deploy from a branch > main, /(root). For the custom subdomain, set study.sunwoos.pe.kr in Pages after configuring the DNS record CNAME study -> <github-login>.github.io. Enable HTTPS after the certificate is ready. Preserve existing records for the main domain.

## Update a day
Use data/day-NNN.json (day number, date YYYY-MM-DD, en, kanji, ja, es).
Card arrays: en=[English,Korean], kanji=[shinjitai,kyujitai or empty,Korean hun/eum,kun in hiragana,on in katakana], ja=[kana,kanji form,Korean], es=[Spanish,English].
Add or update a daily file, and update the date's matching entry in data/manifest.json with accurate counts in the same commit. Append new cards to existing decks (do not reorder existing cards) so the progress IDs stay stable. Never publish secrets or private material in this public repository.
