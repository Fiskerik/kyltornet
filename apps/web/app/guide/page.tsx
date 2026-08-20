import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AdminShell } from "../../components/admin-shell";
import { hasSession } from "../../lib/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Så här funkar det | Kyltornet",
  description: "En praktisk guide till kommunbevakningen i Kyltornet.",
  robots: { index: false, follow: false }
};

const steps = [
  {
    number: "01",
    title: "Välj kommuner och intervall",
    text: "Öppna Urval och slå på de kommuner du vill bevaka. Välj hur ofta varje kommun ska kontrolleras – exempelvis var 7:e eller 14:e dag – och tryck på Spara ändringar.",
    links: [{ href: "/", label: "Öppna Urval" }]
  },
  {
    number: "02",
    title: "Lägg till sökord",
    text: "I Resultat kan du lägga till egna sökord som söks separat i kommunernas publika källor. Ändringen sparas direkt. Kyltorn är alltid aktiverat och söks även som kyl-torn och kyl torn. Varje träff sparar vilka sökord som gav utslag, så att du kan granska och filtrera dem senare.",
    links: [{ href: "/results", label: "Hantera sökord i Resultat" }]
  },
  {
    number: "03",
    title: "Låt bevakningen köras",
    text: "Den automatiska körningen kontrollerar förfallna kommuner. Du kan också välja Kör alla i Urval eller öppna en kommun och köra just den. Första körningen skapar en tyst historisk baslinje. Därefter används ett överlapp på 14 dagar för att fånga sent publicerade poster och undvika dubbletter.",
    links: []
  },
  {
    number: "04",
    title: "Granska Resultat",
    text: "Resultat visar de sammanslagna träffarna från bevakade kommuner. På varje rad ser du bland annat status, träffande sökord och kategorier. Använd filtren för kommun, status, sökord och kategori. Klicka på kolumnrubrikerna för att sortera och använd kugghjulet för att visa eller dölja kolumner; valet sparas automatiskt.",
    links: [{ href: "/results", label: "Öppna Resultat" }]
  },
  {
    number: "05",
    title: "Öppna ärendet och begär handlingar",
    text: "Klicka på en rad för att se ärendets diarienummer, rubrik, status, adress och publicerade metadata. Där finns också länken till kommunens originalkälla och, när kommunen visar handlingar, en länk per handling. Om dokumentet inte kan öppnas direkt använder du Begär ut handling för att skicka en färdigifylld begäran till registratorn.",
    links: []
  },
  {
    number: "06",
    title: "Använd Karta för geografisk överblick",
    text: "Kartan visar publicerade ärenden med ungefärliga, geokodade positioner från den adress som står i handlingen. Grön plupp betyder aktivt kyltorn, gul pågående ärende, grå avslutat ärende och röd oklar status. Klicka på en plupp eller välj ärendet i listan bredvid kartan. Kommungränserna kan användas för att zooma till en kommun.",
    links: [{ href: "/map", label: "Öppna Karta" }]
  },
  {
    number: "07",
    title: "Arkivera sådant du inte vill ha i Resultat",
    text: "På ärenderaden eller ärendedetaljen kan du arkivera en post. Den finns då kvar för spårbarhet men döljs från den vanliga resultatvyn. Öppna Arkiv när du vill söka bland arkiverade poster eller återställa en post.",
    links: [{ href: "/archive", label: "Öppna Arkiv" }]
  }
] as const;

export default async function GuidePage() {
  if (!(await hasSession(await cookies()))) redirect("/login");

  return (
    <AdminShell activeTab="guide">
      <div className="guide-page">
        <div className="guide-hero">
          <p className="eyebrow">Kom igång med Kyltornet</p>
          <h1>Så här funkar det</h1>
          <p className="lede">Kyltornet samlar synliga diarieträffar från kommunernas publika källor, så att du kan upptäcka, jämföra och följa upp ärenden på ett ställe.</p>
        </div>

        <section className="guide-intro panel" aria-labelledby="guide-intro-heading">
          <div>
            <p className="eyebrow">En enkel arbetsgång</p>
            <h2 id="guide-intro-heading">Från urval till uppföljning</h2>
          </div>
          <p>Ställ in bevakningen en gång, låt de automatiska körningarna hitta nya poster och använd Resultat, Karta och Arkiv för den dagliga granskningen.</p>
        </section>

        <div className="guide-grid">
          {steps.map((step) => (
            <section className="guide-card panel" key={step.number}>
              <div className="guide-step-heading">
                <span className="guide-step-index" aria-hidden="true">{step.number}</span>
                <h2>{step.title}</h2>
              </div>
              <p>{step.text}</p>
              {step.links.length > 0 && <div className="guide-links">{step.links.map((link) => <Link className="guide-link" href={link.href} key={link.href}>{link.label} <span aria-hidden="true">→</span></Link>)}</div>}
            </section>
          ))}
        </div>

        <aside className="guide-limitations" aria-labelledby="guide-limitations-heading">
          <div className="guide-limitations-icon" aria-hidden="true">i</div>
          <div>
            <h2 id="guide-limitations-heading">Bra att känna till om täckningen</h2>
            <ul>
              <li>Kyltornet sparar och visar publik diarimetadata. Själva dokumentfilerna lagras inte i systemet.</li>
              <li>Det finns inget nationellt register; resultatet är därför inte ett komplett register över alla kyltorn eller ärenden.</li>
              <li>Källtäckningen varierar mellan kommunerna. Vissa har automatiskt sökbara diarier, andra har begränsad publicering eller kräver en manuell begäran.</li>
              <li>En kartposition är ungefärlig och bygger på den publicerade adressen. Saknad eller ofullständig adress kan göra att ett ärende inte visas på kartan.</li>
            </ul>
          </div>
        </aside>
      </div>
    </AdminShell>
  );
}
