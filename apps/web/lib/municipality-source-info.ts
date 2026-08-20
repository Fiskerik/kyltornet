export type MunicipalitySourceMode = "automatic" | "limited" | "manual";

export type MunicipalitySourceInfo = {
  mode: MunicipalitySourceMode;
  modeLabel: string;
  officialUrl: string;
  officialLabel: string;
  coverage: string;
  limitations: string[];
  contact?: {
    label: string;
    email: string;
  };
};

/**
 * Human-verified information about the public source for the expansion area.
 *
 * This is intentionally separate from the source adapter configuration. A
 * municipality can have an official diary page without having a safe,
 * automated kyltorn adapter. The UI must make that distinction explicit.
 */
export const MUNICIPALITY_SOURCE_INFO: Record<string, MunicipalitySourceInfo> = {
  eskilstuna: {
    mode: "automatic",
    modeLabel: "Automatisk · begränsad täckning",
    officialUrl: "https://www.eskilstuna.se/kommun-och-politik/ta-del-av-beslut/diarium/sok-i-kommunens-diarium",
    officialLabel: "Eskilstuna kommun – sök i kommunens diarium",
    coverage: "Automatisk sökning efter kyltorn i Samhällsbyggnadsnämndens publicerade handlingar.",
    limitations: [
      "Bevakningen kan bara läsa de senaste 62 dagarna eftersom den publika visningen är kortvarig.",
      "Kommunens ärendesökning fungerar för närvarande inte; endast handlingssökningen bevakas."
    ]
  },
  gavle: {
    mode: "manual",
    modeLabel: "Manuell källa",
    officialUrl: "https://www.gavle.se/kommun-och-politik/forvaltning-och-organisation/gavle-kommuns-diarium/",
    officialLabel: "Gävle kommun – kommunens diarium",
    coverage: "Webbdiariet publicerar i nuläget främst kommunstyrelsens och valnämndens ärenden.",
    limitations: [
      "Miljö- och hälsoskyddsärenden/kyltorn täcks inte av den verifierade publika källan.",
      "Begär därför ut uppgifter manuellt från kommunen tills en relevant källa har verifierats."
    ]
  },
  norrkoping: {
    mode: "automatic",
    modeLabel: "Automatisk · osäker miljötäckning",
    officialUrl: "https://diariet.norrkoping.se/",
    officialLabel: "Norrköping – sök i diariet",
    coverage: "Automatisk sökning efter kyltorn i kommunens publika ärenden och handlingar.",
    limitations: [
      "Kommunen anger att bygg- och miljökontorets verksamhet registreras i ett separat system.",
      "En lyckad körning innebär därför inte att kommunens samtliga kyltornsanmälningar har täckts."
    ]
  },
  uppsala: {
    mode: "manual",
    modeLabel: "Manuell källa",
    officialUrl: "https://www.uppsala.se/kommun-och-politik/arkiv-och-allmanna-handlingar/allmanna-handlingar-och-diarium/",
    officialLabel: "Uppsala kommun – allmänna handlingar och diarium",
    coverage: "Kommunens officiella information om diariet och vägen för att begära ut allmänna handlingar.",
    limitations: [
      "Uppsalas webbdiarium är för närvarande nedstängt på grund av tekniska problem.",
      "Det finns därför ingen verifierad automatisk hämtning från kommunen ännu."
    ],
    contact: {
      label: "Miljöförvaltningen",
      email: "miljoforvaltningen@uppsala.se"
    }
  },
  vasteras: {
    mode: "automatic",
    modeLabel: "Automatisk · begränsad historik",
    officialUrl: "https://www.vasteras.se/kommun-och-politik/beslut-insyn-och-rattssakerhet/diarium-och-allmanna-handlingar.html",
    officialLabel: "Västerås – diarium och allmänna handlingar",
    coverage: "Automatisk sökning efter kyltorn i miljö- och konsumentnämndens publicerade handlingar.",
    limitations: [
      "Visningen omfattar i första hand innevarande och föregående år.",
      "E-diariet är under uppbyggnad och fler nämnder och funktioner läggs till löpande."
    ]
  }
};

export function getMunicipalitySourceInfo(municipalityId: string) {
  return MUNICIPALITY_SOURCE_INFO[municipalityId] ?? null;
}
