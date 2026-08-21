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
  boras: {
    mode: "automatic",
    modeLabel: "Automatisk · offentlig metadata",
    officialUrl: "https://www.boras.se/kommunochpolitik/motenhandlingarochbeslut/webbdiarium.4.6c29461621e5c328725a1e.html",
    officialLabel: "Borås Stad – webbdiarium",
    coverage: "Automatisk fritextsökning i Borås publika ärenden och handlingar via kommunens öppna Ciceron-flöde.",
    limitations: [
      "Sekretessbelagda handlingar och dokument med skyddade personuppgifter visas inte.",
      "En lyckad sökning garanterar inte att alla verksamhetssystem eller nämnder ingår i webbdiariet."
    ],
    contact: {
      label: "Borås Stad",
      email: "boras.stad@boras.se"
    }
  },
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
    modeLabel: "Manuell · begränsad nämndtäckning",
    officialUrl: "https://www.gavle.se/kommun-och-politik/forvaltning-och-organisation/gavle-kommuns-diarium/",
    officialLabel: "Gävle kommun – kommunens diarium",
    coverage: "Webbdiariet publicerar kommunstyrelsens och valnämndens ärenden samt tillhörande dokumentmetadata.",
    limitations: [
      "Miljö- och hälsoskyddsärenden täcks inte av den verifierade publika källan.",
      "Begär därför ut uppgifter manuellt från kommunen tills en relevant källa har verifierats."
    ],
    contact: {
      label: "Gävle kommun",
      email: "gavle.kommun@gavle.se"
    }
  },
  halmstad: {
    mode: "automatic",
    modeLabel: "Automatisk · fem års historik",
    officialUrl: "https://www.halmstad.se/kommunochpolitik/diariumocharkiv/sokidiariet.n329.html",
    officialLabel: "Halmstads kommun – sök i diariet",
    coverage: "Automatisk fritextsökning i Halmstads publika ärenden och handlingar via kommunens öppna Ciceron-flöde.",
    limitations: [
      "Den publika sökningen omfattar de senaste fem åren.",
      "Sekretessbelagda ärenden och uppgifter med personuppgifter publiceras inte."
    ],
    contact: {
      label: "Halmstad direkt",
      email: "direkt@halmstad.se"
    }
  },
  lulea: {
    mode: "manual",
    modeLabel: "Manuell · sökflödet ej verifierat",
    officialUrl: "https://www.lulea.se/kommun--politik/moten-handlingar-och-protokoll/sok-i-kommunens-diarium.html",
    officialLabel: "Luleå kommun – sök i kommunens diarium",
    coverage: "Kommunens webbdiarium har separata sökningar för ärenden, handlingar och postlista.",
    limitations: [
      "Det publika sökflödet gav inte verifierbara resultat i automatiserade provkörningar.",
      "Källan aktiveras därför inte förrän en komplett hämtning kan bevisas utan risk för tyst bortfall."
    ],
    contact: {
      label: "Luleå kommun",
      email: "Lulea.kommun@lulea.se"
    }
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
  umea: {
    mode: "manual",
    modeLabel: "Manuell · miljöärenden saknas",
    officialUrl: "https://www.umea.se/kommunochpolitik/diariumarkivochsekretess/diarium.4.88db09b1724ee319ca4a3.html",
    officialLabel: "Umeå kommun – diarium",
    coverage: "Kommunens webbdiarium visar offentlig diarienummer-, datum-, rubrik- och händelsemetadata för de verksamheter som ingår.",
    limitations: [
      "Miljö- och hälsoskyddsnämndens ärenden kan inte verifieras i det publika sökflödet.",
      "Kyltornsuppgifter behöver därför begäras ut manuellt från kommunen."
    ],
    contact: {
      label: "Umeå kommun",
      email: "umea.kommun@umea.se"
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
