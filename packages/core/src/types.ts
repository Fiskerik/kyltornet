export const INTERVAL_OPTIONS = [1, 3, 7, 14, 30] as const;
export type IntervalDays = (typeof INTERVAL_OPTIONS)[number];

export type AdapterKind = "http-json" | "html" | "playwright" | "unsupported";
export type Confidence = "high" | "review" | "irrelevant";
export type RunMode = "baseline" | "scheduled" | "manual";

export type NormalizedDocument = {
  externalId: string;
  type: string | null;
  subtitle: string | null;
  status: string | null;
  statusDate: string | null;
  requestUrl: string;
};

export type NormalizedRecord = {
  externalId: string;
  municipalityId: string;
  diaryNumber: string | null;
  title: string;
  status: string | null;
  registeredDate: string | null;
  classificationCode: string | null;
  sourceUrl: string;
  confidence: Confidence;
  rawMetadata: Record<string, unknown>;
  documents: NormalizedDocument[];
  /** IDs of configured search keywords whose source query returned this record. */
  matchedKeywordIds?: string[];
};

export type SearchKeywordInput = {
  id: string;
  keyword: string;
  /** Query variants sent to the source. All variants map back to this keyword. */
  queries: string[];
};

export type AdapterInput = {
  from: string;
  to: string;
  runId: string;
  /** Configured keywords. Missing/empty input uses the legacy kyltorn variants. */
  keywords?: SearchKeywordInput[];
};

export interface SourceAdapter {
  readonly id: string;
  readonly kind: AdapterKind;
  collect(input: AdapterInput): Promise<NormalizedRecord[]>;
}

export type MunicipalitySeed = {
  id: string;
  name: string;
  county: string;
};

export const STOCKHOLM_MUNICIPALITY_ID = "stockholm";

export const STOCKHOLM_COUNTY_MUNICIPALITIES: MunicipalitySeed[] = [
  ["botkyrka", "Botkyrka"],
  ["danderyd", "Danderyd"],
  ["ekero", "Ekerö"],
  ["haninge", "Haninge"],
  ["huddinge", "Huddinge"],
  ["jarfalla", "Järfälla"],
  ["lidingo", "Lidingö"],
  ["nacka", "Nacka"],
  ["norrtalje", "Norrtälje"],
  ["nykvarn", "Nykvarn"],
  ["nynashamn", "Nynäshamn"],
  ["salem", "Salem"],
  ["sigtuna", "Sigtuna"],
  ["sollentuna", "Sollentuna"],
  ["solna", "Solna"],
  ["stockholm", "Stockholms stad"],
  ["sundbyberg", "Sundbyberg"],
  ["sodertalje", "Södertälje"],
  ["tyreso", "Tyresö"],
  ["taby", "Täby"],
  ["upplands-bro", "Upplands-Bro"],
  ["upplands-vasby", "Upplands Väsby"],
  ["vallentuna", "Vallentuna"],
  ["vaxholm", "Vaxholm"],
  ["varmdo", "Värmdö"],
  ["osteraker", "Österåker"]
].map(([id, name]) => ({ id, name, county: "Stockholms län" }));

export const CENTRAL_SWEDEN_EXPANSION_MUNICIPALITIES: MunicipalitySeed[] = [
  { id: "eskilstuna", name: "Eskilstuna", county: "Södermanlands län" },
  { id: "gavle", name: "Gävle", county: "Gävleborgs län" },
  { id: "norrkoping", name: "Norrköping", county: "Östergötlands län" },
  { id: "uppsala", name: "Uppsala", county: "Uppsala län" },
  { id: "vasteras", name: "Västerås", county: "Västmanlands län" }
];

export const NATIONAL_EXPANSION_MUNICIPALITIES: MunicipalitySeed[] = [
  { id: "boras", name: "Borås", county: "Västra Götalands län" },
  { id: "halmstad", name: "Halmstad", county: "Hallands län" },
  { id: "lulea", name: "Luleå", county: "Norrbottens län" },
  { id: "umea", name: "Umeå", county: "Västerbottens län" }
];

export const MONITORED_MUNICIPALITIES: MunicipalitySeed[] = [
  ...STOCKHOLM_COUNTY_MUNICIPALITIES,
  ...CENTRAL_SWEDEN_EXPANSION_MUNICIPALITIES,
  ...NATIONAL_EXPANSION_MUNICIPALITIES
];
