# Study Notes
Static portal and public learning cards, with local guest progress and encrypted owner progress synchronization. No WordPress or PHP needed.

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

### Vocabulary list enrichment
Keep the original daily card arrays and their order unchanged. For every new or revised DAY, also publish `data/details/day-NNN.json` in the same commit (optional for old files, required for complete bilingual lists). Match each key exactly to the first field of its card in `data/day-NNN.json`.
```json
{"day":1,"en":{"prolong":{"example":"The prolonged retreat of mountain slopes can produce a pediplain.","translation":"산지 사면의 장기간 후퇴는 페디플레인을 형성할 수 있다."}},"es":{"la casa":"집"}}
```
For all English cards, supply one accurate geography-related example sentence using the target word (or its inflected form) and its Korean translation. When the word came from that DAY's geography quiz, preferably paraphrase the relevant stem as a declarative explanatory sentence; otherwise use an original geography-related example. For all Spanish cards, give the Korean gloss matching the existing English gloss. Do not modify the original card order, original formats, existing meanings, or progress IDs merely to add these details.

## Contact
All site pages share the footer linking to /contact/ and /privacy/. Turnstile uses the public site key in contact/contact.js; the study-contact Worker validates the token via Siteverify (success, hostname and action) and only then returns the contact address. Configure TURNSTILE_SECRET and CONTACT_EMAIL as production Secrets in Cloudflare. Never commit the actual email address or secret key to this repository. No email is sent by the site itself; the verified visitor can copy the email address or open their own mail app manually. No automatic mail app launch or preset subject/body. Keep the separate study-sync Worker unchanged.
