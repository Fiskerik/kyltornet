# Kyltornet

Bevakning av nya synliga kyltornsposter i kommunala webbdiarier.

## Lokal start

1. Kopiera `.env.example` till `.env.local` och fyll i värden.
2. Kör `pnpm install`.
3. Kör `pnpm db:migrate` och `pnpm db:seed` om du vill initiera databasen i förväg. Webbappen gör annars detta säkert vid första databasanropet.
4. Kör `pnpm dev` och öppna `http://localhost:3000`.

Stockholm, Solna, Huddinge, Värmdö och Södertälje använder sina verifierade publika HTTP-/JSON-flöden och behöver därför inte Playwright eller ScraperAPI. Playwright finns kvar i worker-paketet för framtida källor där en riktig webbläsare krävs.

## Vercel

Välj **Next.js** som Application Preset och låt Root Directory vara repots rot. `vercel.json` pekar byggsteget och output till `apps/web`.

Koppla en Neon-databas och lägg dessutom in `ADMIN_PASSWORD_HASH`, `SESSION_SECRET` och `CRON_SECRET`. För e-post behövs `RESEND_API_KEY` och `ALERT_FROM_EMAIL`. `SCRAPER_API_KEY` är valfri och används inte av Stockholms direkta HTTP-adapter.

Knappen **Kör alla nu** hämtar alla aktiverade kommuner direkt i en Vercel Function. Varje kommunvy har också en egen körknapp. En skyddad Vercel Cron anropar samma scanner dagligen 05.15 UTC; databasen avgör vilka kommuner som har nått sitt valda intervall. Cloud Run-workern finns kvar för framtida, tyngre Playwright-källor.

Första lyckade körningen per källa är alltid en tyst historisk baslinje. Handlingarnas publika metadata sparas; själva dokumentfilen sparas aldrig. När en registratorsadress är verifierad kan detaljsidan öppna ett färdigifyllt e-postutkast med diarienummer och ärenderubrik.

Flikarna Resultat och Arkiv har fritext-, kommun-, status-, kategori- och datumfilter. Ett ärende kan ha flera egna kategorier. Karta använder SCB:s förenklade CC0-kommungränser och OpenStreetMap. Nya adresser geokodas server-side via Nominatim med högst ett anrop per sekund och svaret cachelagras i databasen. Sätt `GEOCODING_ENABLED=false` för att stänga av automatisk geokodning.

## Säkerhet

Lägg aldrig lösenord, sessionsnycklar, databaslösenord eller Resend-nycklar i Git. Loggar ska inte innehålla anti-forgery-token, cookies eller råa dokument.
