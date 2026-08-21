# Kyltornet

Bevakning av nya synliga kyltornsposter i kommunala webbdiarier.

## Lokal start

1. Kopiera `.env.example` till `.env.local` och fyll i värden.
2. Kör `pnpm install`.
3. Kör `pnpm db:migrate` och `pnpm db:seed` om du vill initiera databasen i förväg. Webbappen gör annars detta säkert vid första databasanropet.
4. Kör `pnpm dev` och öppna `http://localhost:3000`.

Kyltornet innehåller nu 48 bevakningsmål i 15 län/nationella områden: Stockholms läns 26 kommuner samt regionala kompletteringskällor, Borås, Eskilstuna, Gävle, Göteborg, Halmstad, Helsingborg, Jönköping, Linköping, Luleå, Malmö, Mölndal, Norrköping, Örebro, Staffanstorp, Sunne, Umeå, Uppsala och Västerås. Stockholms län visas som en sammanfattningsrad som kan fällas ut till de 26 kommunerna. Kontrollpanelen kan filtreras per län och skiljer tydligt på automatiska och manuella källor.

Stockholm, Solna, Huddinge, Värmdö, Södertälje, Borås, Eskilstuna, Halmstad, Norrköping och Västerås använder verifierade publika HTTP-/JSON-flöden och behöver därför inte Playwright eller ScraperAPI. Gävle, Luleå, Umeå och Uppsala ligger kvar som manuella källor eftersom deras publika sökningar inte ger en verifierad komplett miljödiariehämtning.

De automatiska källorna har uttryckliga begränsningar i kommunvyn. Exempelvis bevakar Eskilstuna endast publicerade handlingar från de senaste 62 dagarna, Halmstads publika sökning omfattar fem år, Norrköpings publika diarium saknar garanterad täckning av bygg- och miljökontorets verksamhet och Västerås e-diarium är under uppbyggnad. En lyckad körning ska därför tolkas som lyckad hämtning av den publika källan — inte som ett komplett myndighetsregister.

Region Gävleborg, Region Uppsala, Göteborgs Stad, Mölndal, Staffanstorp, Forshaga, Sunne, Malmö, Linköping, Örebro, Helsingborg, Jönköping och Länsstyrelsernas gemensamma diarium visas som manuella eller kompletterande bevakningsmål. De körs inte automatiskt förrän en komplett och verifierad miljödiarieadapter finns; detaljsidan länkar i stället till den officiella källan och registratorskontakt där sådan finns. Playwright finns kvar i worker-paketet för framtida källor där en riktig webbläsare krävs.

## Vercel

Välj **Next.js** som Application Preset och låt Root Directory vara repots rot. `vercel.json` pekar byggsteget och output till `apps/web`.

Koppla en Neon-databas och lägg dessutom in `ADMIN_PASSWORD_HASH`, `SESSION_SECRET` och `CRON_SECRET`. För e-post behövs `RESEND_API_KEY` och `ALERT_FROM_EMAIL`. `SCRAPER_API_KEY` är valfri och används inte av de nu aktiverade direkta HTTP-/JSON-adaptrarna.

Knappen **Kör alla nu** hämtar alla aktiverade kommuner direkt i en Vercel Function. Varje kommunvy har också en egen körknapp. En skyddad Vercel Cron anropar samma scanner dagligen 05.15 UTC; databasen avgör vilka kommuner som har nått sitt valda intervall. Cloud Run-workern finns kvar för framtida, tyngre Playwright-källor.

Första lyckade körningen per källa är alltid en tyst historisk baslinje. Handlingarnas publika metadata sparas; själva dokumentfilen sparas aldrig. När en registratorsadress är verifierad kan detaljsidan öppna ett färdigifyllt e-postutkast med diarienummer och ärenderubrik.

Urvalsvyn sparar sina filter och sin sortering i databasen när du väljer **Spara ändringar**. I Resultat kan du lägga till upp till 20 separata sökord eller fraser; de sparas omedelbart. `kyltorn` är obligatoriskt och utökas automatiskt med varianterna `kyl-torn` och `kyl torn`. Varje träff kopplas till alla sökord som gav utslag, även om ett eget sökord senare inaktiveras. Resultattabellens kugghjul visar eller döljer kolumner och sparar valet mellan sidbyten.

Flikarna Resultat och Arkiv har fritext-, kommun-, status-, sökords-, kategori- och datumfilter. Ett ärende kan ha flera sökord och egna kategorier. Kartan använder SCB:s förenklade CC0-kommungränser där geometri har importerats och OpenStreetMap för hela Sverige. Nya adresser geokodas server-side via Nominatim med högst ett anrop per sekund och svaret cachelagras i databasen. Kartans högerspalt är en alternativ klickbar ärendelista; kommungränserna ligger under markörerna så att markörernas informationsrutor går att öppna. Sätt `GEOCODING_ENABLED=false` för att stänga av automatisk geokodning.

## Säkerhet

Lägg aldrig lösenord, sessionsnycklar, databaslösenord eller Resend-nycklar i Git. Loggar ska inte innehålla anti-forgery-token, cookies eller råa dokument.
