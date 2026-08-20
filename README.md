# Kyltornet

Bevakning av nya synliga kyltornsposter i kommunala webbdiarier.

## Lokal start

1. Kopiera `.env.example` till `.env.local` och fyll i värden.
2. Kör `pnpm install`.
3. Kör `pnpm db:migrate` och `pnpm db:seed` om du vill initiera databasen i förväg. Webbappen gör annars detta säkert vid första databasanropet.
4. Kör `pnpm dev` och öppna `http://localhost:3000`.

Stockholmsadaptern använder webbdiariets publika HTTP-flöde och behöver därför inte Playwright. Playwright används av worker-paketet för kommuner där en JavaScript-webbplats kräver en riktig webbläsare.

## Vercel

Välj **Next.js** som Application Preset och låt Root Directory vara repots rot. `vercel.json` pekar byggsteget och output till `apps/web`.

Koppla en Neon-databas och lägg dessutom in `ADMIN_PASSWORD_HASH`, `SESSION_SECRET` och `CRON_SECRET`. För e-post behövs `RESEND_API_KEY` och `ALERT_FROM_EMAIL`. `SCRAPER_API_KEY` är valfri och används inte av Stockholms direkta HTTP-adapter.

Knappen **Kör nu** kör hämtningen direkt i en Vercel Function. En skyddad Vercel Cron anropar samma scanner dagligen 05.15 UTC; databasen avgör vilka kommuner som har nått sitt valda intervall. Cloud Run-workern finns kvar för framtida, tyngre Playwright-källor.

Första lyckade körningen per källa är alltid en tyst historisk baslinje. Stockholms diarium publicerar metadata om handlingar men inte dokumentfiler; detaljsidan länkar därför till miljöförvaltningens kontaktväg för att begära ut handlingen.

## Säkerhet

Lägg aldrig lösenord, sessionsnycklar, databaslösenord eller Resend-nycklar i Git. Loggar ska inte innehålla anti-forgery-token, cookies eller råa dokument.
