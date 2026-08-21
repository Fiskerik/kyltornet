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
  "region-gavleborg": {
    mode: "manual",
    modeLabel: "Manuell · regional kompletteringskälla",
    officialUrl: "https://www.regiongavleborg.se/politik/allmanna-handlingar/webbdiarium/",
    officialLabel: "Region Gävleborg – webbdiarium",
    coverage: "Regionens webbdiarium visar registrerade ärenden, skrivelser och beslut sedan 2012.",
    limitations: [
      "Det är en regional källa och inte ett kommunalt register över kyltornsanmälningar.",
      "Dokument visas inte direkt i webbdiariet och behöver begäras från regionens diarium."
    ],
    contact: { label: "Region Gävleborgs diarium", email: "rg@regiongavleborg.se" }
  },
  "region-uppsala": {
    mode: "manual",
    modeLabel: "Manuell · regional kompletteringskälla",
    officialUrl: "https://regionuppsala.se/politik-och-paverkan/handlingar/diarium/",
    officialLabel: "Region Uppsala – Public360-webbdiarium",
    coverage: "Regionens webbdiarium visar ärenden och handlingar från de senaste sex månaderna.",
    limitations: [
      "Det är en regional källa och inte ett kommunalt register över kyltornsanmälningar.",
      "Äldre eller saknade ärenden behöver begäras från registraturen."
    ],
    contact: { label: "Registraturen Region Uppsala", email: "begaran.handling@regionuppsala.se" }
  },
  goteborg: {
    mode: "manual",
    modeLabel: "Manuell · förvaltningsvisa diarier",
    officialUrl: "https://goteborg.se/wps/portal?uri=gbglnk%3Agbg.page.8cffa423-ba53-4ae0-af95-44c254fcb7df",
    officialLabel: "Göteborgs Stad – diarium och arkiv",
    coverage: "Göteborgs Stad beskriver diarier hos respektive förvaltning och publicerar vissa nämndhandlingar öppet.",
    limitations: [
      "Det finns inget enda verifierat publikt miljödiarium för hela staden.",
      "Miljöärenden behöver begäras från rätt förvaltnings registrator."
    ],
    contact: { label: "Stadsledningskontoret", email: "stadsledningskontoret@stadshuset.goteborg.se" }
  },
  molndal: {
    mode: "manual",
    modeLabel: "Manuell · miljönämnden saknas i webbdiariet",
    officialUrl: "https://www.molndal.se/kommun-och-politik/insyn-och-paverkan/diarium",
    officialLabel: "Mölndals stad – diarium",
    coverage: "Mölndals webbdiarium visar publika ärenderubriker och kopplade handlingar för verksamheter som ingår.",
    limitations: [
      "Miljönämnden är uttryckligen undantagen från webbdiariet.",
      "Kyltornsärenden måste därför begäras från kommunen."
    ],
    contact: { label: "Mölndals stad", email: "kontakt@molndal.se" }
  },
  staffanstorp: {
    mode: "manual",
    modeLabel: "Manuell · kommunstyrelsens diarium",
    officialUrl: "https://staffanstorp.se/kommun-och-politik/diarium-och-arkiv/webbdiarium/",
    officialLabel: "Staffanstorp – webbdiarium",
    coverage: "Kommunstyrelsens diarium kan sökas från 2019 med ärenderubrik, ärendemening och datum.",
    limitations: [
      "Webbdiariet omfattar inte verifierat miljö- och byggdiarium.",
      "Äldre eller förvaltningsspecifika ärenden behöver begäras manuellt."
    ],
    contact: { label: "Staffanstorps kommun", email: "kansli@staffanstorp.se" }
  },
  forshaga: {
    mode: "manual",
    modeLabel: "Manuell · begränsad nämndtäckning",
    officialUrl: "https://www.forshaga.se/kommunochpolitik/diariumarkivochsekretess/webbdiarium.4.3300aa9d1919743136a4dd80.html",
    officialLabel: "Forshaga – webbdiarium",
    coverage: "Forshagas webbdiarium visar offentliga handlingar från oktober 2024 och framåt.",
    limitations: [
      "Den verifierade publika sökningen är främst kommunstyrelsens diarium.",
      "Miljö- och byggärenden behöver verifieras eller begäras manuellt."
    ],
    contact: { label: "Forshaga kommun", email: "kommun@forshaga.se" }
  },
  sunne: {
    mode: "manual",
    modeLabel: "Manuell · ingen verifierad öppen sökning",
    officialUrl: "https://www.sunne.se/kommun/kommun-och-politik/diarium-arkiv-och-sekretess/hur-kan-du-anvanda-diariet/",
    officialLabel: "Sunne – så används diariet",
    coverage: "Kommunen beskriver diarium och hur allmänna handlingar begärs ut.",
    limitations: [
      "Ingen verifierad publik fritextsökning för miljöärenden har aktiverats.",
      "Begär kyltornsärenden från miljö- och byggfunktionen."
    ],
    contact: { label: "Kommunkansliet", email: "kommun@sunne.se" }
  },
  malmo: {
    mode: "manual",
    modeLabel: "Manuell · förvaltningsvisa diarier",
    officialUrl: "https://malmo.se/Om-Malmo-stad/Arenden-och-handlingar.html",
    officialLabel: "Malmö stad – ärenden och handlingar",
    coverage: "Malmö publicerar nämndhandlingar och beskriver hur allmänna handlingar lämnas ut.",
    limitations: [
      "Miljöförvaltningens diarium är inte verifierat som ett öppet, komplett fritext-API.",
      "Ärenden behöver därför begäras från rätt förvaltnings registrator."
    ]
  },
  linkoping: {
    mode: "manual",
    modeLabel: "Manuell · Ciceron utan verifierad miljötäckning",
    officialUrl: "https://www.linkoping.se/kommun-och-politik/kommunens-organisation/kommunfullmaktige",
    officialLabel: "Linköping – kommunens digitala diarium",
    coverage: "Linköping publicerar föredragningslistor, handlingar och protokoll i ett digitalt Ciceron-diarium.",
    limitations: [
      "Den öppna ytan är främst sammanträdeshandlingar och miljöförvaltningens täckning är inte verifierad.",
      "Kyltornsärenden behöver begäras från kommunen tills en adapter verifierats."
    ],
    contact: { label: "Kommunens diarium", email: "kommunstyrelsensdiarium@linkoping.se" }
  },
  orebro: {
    mode: "manual",
    modeLabel: "Manuell · ingen verifierad öppen miljösökning",
    officialUrl: "https://www.orebro.se/kommun--politik.html",
    officialLabel: "Örebro kommun – kommun och politik",
    coverage: "Kommunen publicerar protokoll och vissa sammanträdeshandlingar.",
    limitations: [
      "Ingen komplett publik fritextsökning för miljöförvaltningens diarium har verifierats.",
      "Begär kyltornsärenden från registrator."
    ]
  },
  helsingborg: {
    mode: "manual",
    modeLabel: "Manuell · två års publik historik",
    officialUrl: "https://helsingborg.se/kommun-och-politik/kontakt-och-paverkan/diarium-handlingar-och-protokoll/",
    officialLabel: "Helsingborg – diarier, handlingar och protokoll",
    coverage: "Helsingborgs diarier visar publika ärenden och handlingar från de senaste två åren.",
    limitations: [
      "Diarierna är förvaltningsvisa och miljötäckningen är inte verifierad automatiskt.",
      "Äldre eller saknade ärenden begärs från rätt registrator."
    ]
  },
  jonkoping: {
    mode: "manual",
    modeLabel: "Manuell · förvaltningsvisa diarier",
    officialUrl: "https://www.jonkoping.se/kommun--politik/arkiv-och-allmanna-handlingar/allmanna-offentliga-handlingar",
    officialLabel: "Jönköping – allmänna offentliga handlingar",
    coverage: "Jönköping beskriver förvaltningarnas diarier och hur allmänna handlingar kan begäras ut.",
    limitations: [
      "Det finns ingen verifierad komplett publik miljösökning för automatisk hämtning.",
      "Begär kyltornsärenden från relevant förvaltnings registrator."
    ],
    contact: { label: "Kommunstyrelsens diarie", email: "kommunstyrelse@jonkoping.se" }
  },
  lansstyrelserna: {
    mode: "manual",
    modeLabel: "Manuell · nationell kompletteringskälla",
    officialUrl: "https://diarium.lansstyrelsen.se/",
    officialLabel: "Länsstyrelsernas gemensamma diarium",
    coverage: "Det nationella diariet kan sökas på ärenderubrik, status, län och kommun och visar diarienummer samt handlingmetadata.",
    limitations: [
      "Det är en kompletteringskälla och inte kommunernas egna diarium.",
      "Dokument visas inte direkt i webbdiariet och måste begäras från ansvarig länsstyrelse."
    ]
  },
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
