# Kyltornet

Bevakning av nya synliga kyltornsposter i kommunala webbdiarier.

## Lokal start

1. Kopiera `.env.example` till `.env.local` och fyll i värden.
2. Kör `pnpm install`.
3. Kör `pnpm db:migrate` mot en Postgres-databas.
4. Kör `pnpm db:seed` för de 26 kommunerna och Stockholmskällan.
5. Kör `pnpm dev` och öppna `http://localhost:3000`.

Stockholmsadaptern använder webbdiariets publika HTTP-flöde och behöver därför inte Playwright. Playwright används av worker-paketet för kommuner där en JavaScript-webbplats kräver en riktig webbläsare.

## Vercel

Välj **Next.js** som Application Preset och ange `apps/web` som Root Directory. Låt Build Command, Output Directory och Install Command vara standardvärdena. Vercel hostar admin-UI:t; worker-jobbet körs separat på Cloud Run.

## Säkerhet

Lägg aldrig lösenord, sessionsnycklar, databaslösenord eller Resend-nycklar i Git. Loggar ska inte innehålla anti-forgery-token, cookies eller råa dokument.
