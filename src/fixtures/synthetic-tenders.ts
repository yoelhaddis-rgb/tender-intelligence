import type { AssessmentOutput } from "@/lib/tenders/types";

/**
 * SYNTHETIC demo tenders. These are invented for tests and demos. They are NOT real notices.
 * Buyer names, places and numbers are made up. CPV codes are only there to look realistic.
 * The "simulated" analyses are hand-written fixtures, not output of a real AI model.
 * Every evidence quote is an exact piece of the description (checked by a unit test).
 */
export type SyntheticTender = {
  sourceId: string;
  title: string;
  description: string;
  buyerName: string;
  buyerCountry: string;
  language: string;
  cpvCodes: string[];
  /** How many days before "now" the notice was published (set when the data is seeded). */
  publishedDaysAgo: number;
  /** Days from "now" until the deadline. Negative = already closed. */
  deadlineInDays: number;
  /** Simulated analysis. Missing = "Not analysed". */
  analysis?: AssessmentOutput;
};

export const SIMULATED_ANALYSIS = {
  method: "LLM",
  provider: "fixture",
  model: "simulated-fixture",
  promptVersion: "fixture-v0",
  catalogVersion: "fixture",
} as const;

export const syntheticTenders: SyntheticTender[] = [
  {
    sourceId: "SYN-001",
    title: "Erweiterung Kläranlage Musterstadt: Membranbelebungsanlage (MBR) für 60.000 EW",
    description:
      "Die Stadtentwässerung Musterstadt erweitert die Kläranlage um eine Membranbelebungsanlage (MBR) mit Ultrafiltrationsmodulen. " +
      "Ausgeschrieben werden Lieferung, Montage und Inbetriebnahme der Membranmodule sowie der zugehörigen Pumpentechnik. " +
      "Die Anlage ist für 60.000 Einwohnerwerte ausgelegt.",
    buyerName: "Stadtentwässerung Musterstadt (synthetic)",
    buyerCountry: "DE",
    language: "de",
    cpvCodes: ["90420000", "42912000"],
    publishedDaysAgo: 9,
    deadlineInDays: 5,
    analysis: {
      summary:
        "The buyer wants a membrane bioreactor with ultrafiltration modules for a wastewater plant, including supply and start-up of the membrane modules.",
      priority: "HIGH",
      opportunityType: "DIRECT",
      suggestedBrand: "Wilo Martin",
      matches: [
        {
          capability: "Membrane bioreactor (MBR) wastewater treatment",
          brand: "Wilo Martin",
          reason: "The buyer asks for an MBR with ultrafiltration modules. This is membrane-based wastewater treatment.",
          evidenceQuote: "Membranbelebungsanlage (MBR) mit Ultrafiltrationsmodulen",
          evidenceVerified: true,
        },
        {
          capability: "Supply of membrane modules",
          brand: "Wilo Martin",
          reason: "The buyer buys the membrane modules directly (supply, installation and start-up).",
          evidenceQuote: "Lieferung, Montage und Inbetriebnahme der Membranmodule",
          evidenceVerified: true,
        },
      ],
      missingInformation: [
        "Required effluent quality limits",
        "Budget or estimated contract value",
        "Delivery date for the membrane modules",
      ],
      riskFactors: ["The technical specification may favour one membrane supplier. Check it before investing time."],
      explanation:
        "Two clear, checkable statements point to membrane technology that the buyer purchases directly, so the fit is strong.",
      recommendedAction: "Ask the buyer's project lead for the technical specification this week.",
    },
  },
  {
    sourceId: "SYN-002",
    title: "Hergebruik van effluent: uitbreiding rioolwaterzuivering met ultrafiltratie",
    description:
      "Waterschap Voorbeeldstad wil het gezuiverde effluent van de rioolwaterzuivering hergebruiken als proceswater. " +
      "Hiervoor wordt een ultrafiltratie-installatie met membraanmodules gevraagd, inclusief ontwerp, levering en beheer gedurende vijf jaar.",
    buyerName: "Waterschap Voorbeeldstad (synthetic)",
    buyerCountry: "NL",
    language: "nl",
    cpvCodes: ["90420000", "42912000"],
    publishedDaysAgo: 4,
    deadlineInDays: 20,
    analysis: {
      summary:
        "A water board wants an ultrafiltration plant with membrane modules to reuse treated wastewater as process water, with a five-year service period.",
      priority: "HIGH",
      opportunityType: "DIRECT",
      suggestedBrand: "Wilo Martin",
      matches: [
        {
          capability: "Ultrafiltration for wastewater reuse",
          brand: "Wilo Martin",
          reason: "The buyer asks for an ultrafiltration plant with membrane modules to reuse effluent.",
          evidenceQuote: "ultrafiltratie-installatie met membraanmodules",
          evidenceVerified: true,
        },
      ],
      missingInformation: ["Capacity of the plant", "Required water quality for reuse", "Budget"],
      riskFactors: ["A five-year service period may need a local service partner."],
      explanation: "The notice names the technology and the purpose clearly. The missing capacity must be clarified.",
      recommendedAction: "Check the tender documents for capacity and water quality, then contact the buyer.",
    },
  },
  {
    sourceId: "SYN-003",
    title: "Wasserwerk Nordheide: Neubau der Aufbereitungsstufe zur Trinkwasserversorgung",
    description:
      "Der Wasserverband Nordheide beschafft eine neue Aufbereitungsstufe für Trinkwasser. " +
      "Gefordert wird eine Ultrafiltrationsanlage zur Entfernung von Trübstoffen und Keimen mit einer Leistung von 400 m³/h. " +
      "Angebote sind elektronisch einzureichen.",
    buyerName: "Wasserverband Nordheide (synthetic)",
    buyerCountry: "DE",
    language: "de",
    cpvCodes: ["65100000", "42912000"],
    publishedDaysAgo: 6,
    deadlineInDays: 12,
    analysis: {
      summary: "A water association buys a drinking water ultrafiltration plant with a capacity of 400 m³/h.",
      priority: "HIGH",
      opportunityType: "DIRECT",
      suggestedBrand: "Wilo Martin",
      matches: [
        {
          capability: "Drinking-water ultrafiltration units",
          brand: "Wilo Martin",
          reason: "The buyer asks for an ultrafiltration plant to treat drinking water.",
          evidenceQuote: "Ultrafiltrationsanlage zur Entfernung von Trübstoffen und Keimen",
          evidenceVerified: true,
        },
      ],
      missingInformation: ["Raw water quality", "Delivery and commissioning dates"],
      riskFactors: ["Drinking water products may need approvals. Check the requirements."],
      explanation: "The plant type and the capacity are stated. The fit for drinking water treatment is direct.",
      recommendedAction: "Download the tender documents and check the raw water data.",
    },
  },
  {
    sourceId: "SYN-004",
    title: "Neubau Wasserwerk Talboden: Bauleistungen einschließlich Aufbereitungstechnik",
    description:
      "Die Gemeinde Talboden vergibt als Generalunternehmerleistung den Neubau eines Wasserwerks. " +
      "Der Leistungsumfang umfasst Hochbau, Rohrleitungsbau und die Aufbereitungstechnik für Trinkwasser. " +
      "Die Aufbereitungstechnik wird nicht näher beschrieben.",
    buyerName: "Gemeinde Talboden (synthetic)",
    buyerCountry: "AT",
    language: "de",
    cpvCodes: ["45252100", "65100000"],
    publishedDaysAgo: 14,
    deadlineInDays: 3,
    analysis: {
      summary:
        "A municipality gives one general contractor the whole waterworks build, including the drinking water treatment technology.",
      priority: "MEDIUM",
      opportunityType: "INDIRECT",
      suggestedBrand: "Wilo Steinhardt",
      matches: [
        {
          capability: "Drinking water treatment technology",
          brand: "Wilo Steinhardt",
          reason:
            "Treatment technology is part of the works contract. The buyer will not buy it directly, so the approach is via the contractor.",
          evidenceQuote: "die Aufbereitungstechnik für Trinkwasser",
          evidenceVerified: true,
        },
      ],
      missingInformation: ["Which treatment steps are needed", "Who the general contractor will be"],
      riskFactors: ["The deadline is very close.", "The treatment technology is not described in detail."],
      explanation: "A product fit is possible but only as a component inside a larger works contract.",
      recommendedAction: "Find out which contractors are bidding and offer them a quote for the treatment step.",
    },
  },
  {
    sourceId: "SYN-005",
    title: "Sewer rehabilitation phase 2: relining of 4.2 km combined sewer",
    description:
      "The city requests relining of 4.2 km of combined sewer pipes using cured-in-place pipe (CIPP) technology. " +
      "Work includes cleaning, camera inspection and reinstatement of house connections.",
    buyerName: "City of Exampleville (synthetic)",
    buyerCountry: "BE",
    language: "en",
    cpvCodes: ["45232400"],
    publishedDaysAgo: 11,
    deadlineInDays: 25,
    analysis: {
      summary: "Pipe relining of a combined sewer. No pumps, membranes or treatment equipment are mentioned.",
      priority: "LOW",
      opportunityType: "NONE",
      suggestedBrand: null,
      matches: [],
      missingInformation: [],
      riskFactors: [],
      explanation: "The work is pipe renovation only. Nothing in the text points to a Martin or Steinhardt product.",
      recommendedAction: "No action needed. You can mark it as not relevant.",
    },
  },
  {
    sourceId: "SYN-006",
    title: "Sanierung ARA Seebach: Gesamtleistung Verfahrenstechnik und Nachklärung",
    description:
      "Der Abwasserverband Seebach saniert seine Abwasserreinigungsanlage (ARA). " +
      "Die Gesamtleistung umfasst die Planung und den Bau einer erweiterten biologischen Stufe. " +
      "Ob die Nachklärung konventionell oder mit Membrantechnik ausgeführt wird, ist im Variantenvergleich zu klären.",
    buyerName: "Abwasserverband Seebach (synthetic)",
    buyerCountry: "CH",
    language: "de",
    cpvCodes: ["90420000", "45252100"],
    publishedDaysAgo: 3,
    deadlineInDays: 30,
    analysis: {
      summary:
        "A wastewater association renovates its plant as one package. Membrane technology is one possible option for the final clarification.",
      priority: "MEDIUM",
      opportunityType: "INDIRECT",
      suggestedBrand: "Wilo Martin",
      matches: [
        {
          capability: "Membrane technology as an option for clarification",
          brand: "Wilo Martin",
          reason: "The text says membrane technology may be used. The choice is still open and made by the contractor.",
          evidenceQuote: "oder mit Membrantechnik ausgeführt wird",
          evidenceVerified: true,
        },
      ],
      missingInformation: ["Who will lead the design", "Criteria for the variant comparison"],
      riskFactors: ["The membrane option may not be chosen."],
      explanation: "The fit depends on a later decision inside a package contract, so the opportunity is indirect.",
      recommendedAction: "Contact the planners or bidders and offer information on the membrane variant.",
    },
  },
  {
    sourceId: "SYN-007",
    title: "Framework agreement: wastewater monitoring services",
    description:
      "Framework agreement for monitoring services in the field of wastewater. Details are available in the tender documents.",
    buyerName: "Administration of Exampleland (synthetic)",
    buyerCountry: "LU",
    language: "en",
    cpvCodes: ["90400000"],
    publishedDaysAgo: 2,
    deadlineInDays: 18,
    analysis: {
      summary: "A framework agreement for wastewater monitoring. The notice text is too short to judge a product fit.",
      priority: "INSUFFICIENT_INFO",
      opportunityType: "UNKNOWN",
      suggestedBrand: null,
      matches: [],
      missingInformation: [
        "What is monitored (water quality, flow or equipment)",
        "Whether any equipment is supplied",
      ],
      riskFactors: [],
      explanation: "The notice only gives a topic. The tender documents may contain more detail.",
      recommendedAction: "Open the tender documents before deciding.",
    },
  },
  {
    sourceId: "SYN-008",
    title: "Schoonmaak en onderhoud zwembad De Waterlelie",
    description:
      "Dagelijkse schoonmaak, onderhoud van de filterinstallatie en waterkwaliteitscontrole van het gemeentelijke zwembad.",
    buyerName: "Gemeente Voorbeeld (synthetic)",
    buyerCountry: "NL",
    language: "nl",
    cpvCodes: ["90911200"],
    publishedDaysAgo: 5,
    deadlineInDays: 40,
  },
  {
    sourceId: "SYN-009",
    title: "Hochwasserschutz Elbaue: Neubau Schöpfwerk mit Pumpen",
    description:
      "Der Deichverband Elbaue baut ein neues Schöpfwerk. Zu liefern sind vier Hochwasserpumpen mit Steuerung und die zugehörigen Rohrleitungen.",
    buyerName: "Deichverband Elbaue (synthetic)",
    buyerCountry: "DE",
    language: "de",
    cpvCodes: ["45247000", "42122130"],
    publishedDaysAgo: 8,
    deadlineInDays: 16,
  },
  {
    sourceId: "SYN-010",
    title: "Levering van chemicaliën voor waterbehandeling (raamovereenkomst)",
    description:
      "Raamovereenkomst voor de levering van chemicaliën voor de waterbehandeling, in bulk en in IBC-containers, voor een periode van twee jaar.",
    buyerName: "Waterbedrijf Voorbeeld (synthetic)",
    buyerCountry: "BE",
    language: "nl",
    cpvCodes: ["24000000"],
    publishedDaysAgo: 30,
    deadlineInDays: -3,
  },
];
