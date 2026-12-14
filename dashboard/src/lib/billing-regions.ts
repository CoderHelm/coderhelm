/**
 * Countries, their states or provinces, and their business tax ids, for the
 * billing address and tax id on the checkout. Names come from the browser
 * (`Intl.DisplayNames`), so they read in the person's own language.
 *
 * Which countries are held for review, and which are taxed, is the server's
 * business (BILLING_FLAGS and Stripe Tax); nothing here decides a price.
 */

/** Countries Stripe takes card payments from, by ISO code. */
export const COUNTRY_CODES = [
  "AD",
  "AE",
  "AG",
  "AI",
  "AL",
  "AM",
  "AO",
  "AR",
  "AT",
  "AU",
  "AW",
  "AX",
  "AZ",
  "BA",
  "BB",
  "BD",
  "BE",
  "BF",
  "BG",
  "BH",
  "BI",
  "BJ",
  "BL",
  "BM",
  "BN",
  "BO",
  "BQ",
  "BR",
  "BS",
  "BT",
  "BW",
  "BZ",
  "CA",
  "CD",
  "CF",
  "CG",
  "CH",
  "CI",
  "CK",
  "CL",
  "CM",
  "CN",
  "CO",
  "CR",
  "CV",
  "CW",
  "CY",
  "CZ",
  "DE",
  "DJ",
  "DK",
  "DM",
  "DO",
  "DZ",
  "EC",
  "EE",
  "EG",
  "EH",
  "ER",
  "ES",
  "ET",
  "FI",
  "FJ",
  "FK",
  "FO",
  "FR",
  "GA",
  "GB",
  "GD",
  "GE",
  "GF",
  "GG",
  "GH",
  "GI",
  "GL",
  "GM",
  "GN",
  "GP",
  "GQ",
  "GR",
  "GT",
  "GU",
  "GW",
  "GY",
  "HK",
  "HN",
  "HR",
  "HT",
  "HU",
  "ID",
  "IE",
  "IL",
  "IM",
  "IN",
  "IS",
  "IT",
  "JE",
  "JM",
  "JO",
  "JP",
  "KE",
  "KG",
  "KH",
  "KI",
  "KM",
  "KN",
  "KR",
  "KW",
  "KY",
  "KZ",
  "LA",
  "LB",
  "LC",
  "LI",
  "LK",
  "LR",
  "LS",
  "LT",
  "LU",
  "LV",
  "MA",
  "MC",
  "MD",
  "ME",
  "MF",
  "MG",
  "MK",
  "ML",
  "MN",
  "MO",
  "MQ",
  "MR",
  "MS",
  "MT",
  "MU",
  "MV",
  "MW",
  "MX",
  "MY",
  "MZ",
  "NA",
  "NC",
  "NE",
  "NG",
  "NI",
  "NL",
  "NO",
  "NP",
  "NR",
  "NU",
  "NZ",
  "OM",
  "PA",
  "PE",
  "PF",
  "PG",
  "PH",
  "PK",
  "PL",
  "PM",
  "PN",
  "PR",
  "PS",
  "PT",
  "PY",
  "QA",
  "RE",
  "RO",
  "RS",
  "RW",
  "SA",
  "SB",
  "SC",
  "SE",
  "SG",
  "SH",
  "SI",
  "SJ",
  "SK",
  "SL",
  "SM",
  "SN",
  "SO",
  "SR",
  "SS",
  "ST",
  "SV",
  "SX",
  "SZ",
  "TC",
  "TD",
  "TF",
  "TG",
  "TH",
  "TJ",
  "TK",
  "TL",
  "TM",
  "TN",
  "TO",
  "TR",
  "TT",
  "TV",
  "TW",
  "TZ",
  "UA",
  "UG",
  "US",
  "UY",
  "UZ",
  "VA",
  "VC",
  "VE",
  "VG",
  "VN",
  "VU",
  "WF",
  "WS",
  "XK",
  "YE",
  "YT",
  "ZA",
  "ZM",
  "ZW",
] as const;

/** EU member states and the UK: checkout needs a verified VAT number (spec 10.7). Mirrors the gateway's list. */
export const VAT_COUNTRIES = new Set([
  "AT",
  "BE",
  "BG",
  "HR",
  "CY",
  "CZ",
  "DK",
  "EE",
  "FI",
  "FR",
  "DE",
  "GR",
  "HU",
  "IE",
  "IT",
  "LV",
  "LT",
  "LU",
  "MT",
  "NL",
  "PL",
  "PT",
  "RO",
  "SK",
  "SI",
  "ES",
  "SE",
  "GB",
]);

export function needsVat(country: string | undefined): boolean {
  return !!country && VAT_COUNTRIES.has(country.toUpperCase());
}

let names: Intl.DisplayNames | null = null;

/** "United States" for "US", in the browser's language. */
export function countryName(code: string): string {
  try {
    names ??= new Intl.DisplayNames(
      [
        typeof navigator !== "undefined" ? navigator.language : "en-US",
        "en-US",
      ],
      { type: "region" },
    );
    return names.of(code) ?? code;
  } catch {
    return code;
  }
}

/** Every country, sorted by its name. */
export function countryOptions(): { value: string; label: string }[] {
  return COUNTRY_CODES.map((c) => ({ value: c, label: countryName(c) })).sort(
    (a, b) => a.label.localeCompare(b.label),
  );
}

/** The country to start with: the browser's region when Stripe takes it, else the United States. */
export function guessCountry(): string {
  if (typeof navigator === "undefined") return "US";
  const region = (navigator.language || "").split("-")[1]?.toUpperCase();
  return region && (COUNTRY_CODES as readonly string[]).includes(region)
    ? region
    : "US";
}

const US_STATES: [string, string][] = [
  ["AL", "Alabama"],
  ["AK", "Alaska"],
  ["AZ", "Arizona"],
  ["AR", "Arkansas"],
  ["CA", "California"],
  ["CO", "Colorado"],
  ["CT", "Connecticut"],
  ["DE", "Delaware"],
  ["DC", "District of Columbia"],
  ["FL", "Florida"],
  ["GA", "Georgia"],
  ["HI", "Hawaii"],
  ["ID", "Idaho"],
  ["IL", "Illinois"],
  ["IN", "Indiana"],
  ["IA", "Iowa"],
  ["KS", "Kansas"],
  ["KY", "Kentucky"],
  ["LA", "Louisiana"],
  ["ME", "Maine"],
  ["MD", "Maryland"],
  ["MA", "Massachusetts"],
  ["MI", "Michigan"],
  ["MN", "Minnesota"],
  ["MS", "Mississippi"],
  ["MO", "Missouri"],
  ["MT", "Montana"],
  ["NE", "Nebraska"],
  ["NV", "Nevada"],
  ["NH", "New Hampshire"],
  ["NJ", "New Jersey"],
  ["NM", "New Mexico"],
  ["NY", "New York"],
  ["NC", "North Carolina"],
  ["ND", "North Dakota"],
  ["OH", "Ohio"],
  ["OK", "Oklahoma"],
  ["OR", "Oregon"],
  ["PA", "Pennsylvania"],
  ["RI", "Rhode Island"],
  ["SC", "South Carolina"],
  ["SD", "South Dakota"],
  ["TN", "Tennessee"],
  ["TX", "Texas"],
  ["UT", "Utah"],
  ["VT", "Vermont"],
  ["VA", "Virginia"],
  ["WA", "Washington"],
  ["WV", "West Virginia"],
  ["WI", "Wisconsin"],
  ["WY", "Wyoming"],
  ["AS", "American Samoa"],
  ["GU", "Guam"],
  ["MP", "Northern Mariana Islands"],
  ["PR", "Puerto Rico"],
  ["VI", "U.S. Virgin Islands"],
  ["AA", "Armed Forces Americas"],
  ["AE", "Armed Forces Europe"],
  ["AP", "Armed Forces Pacific"],
];
const CA_PROVINCES: [string, string][] = [
  ["AB", "Alberta"],
  ["BC", "British Columbia"],
  ["MB", "Manitoba"],
  ["NB", "New Brunswick"],
  ["NL", "Newfoundland and Labrador"],
  ["NS", "Nova Scotia"],
  ["NT", "Northwest Territories"],
  ["NU", "Nunavut"],
  ["ON", "Ontario"],
  ["PE", "Prince Edward Island"],
  ["QC", "Quebec"],
  ["SK", "Saskatchewan"],
  ["YT", "Yukon"],
];
const AU_STATES: [string, string][] = [
  ["ACT", "Australian Capital Territory"],
  ["NSW", "New South Wales"],
  ["NT", "Northern Territory"],
  ["QLD", "Queensland"],
  ["SA", "South Australia"],
  ["TAS", "Tasmania"],
  ["VIC", "Victoria"],
  ["WA", "Western Australia"],
];

/** How a country names its first-level region, and its list when the address needs one. */
export function regionFor(country: string): {
  label: string;
  postal: string;
  options?: { value: string; label: string }[];
  required: boolean;
} {
  const list = (l: [string, string][]) =>
    l.map(([value, label]) => ({ value, label }));
  switch (country) {
    case "US":
      return {
        label: "State",
        postal: "ZIP code",
        options: list(US_STATES),
        required: true,
      };
    case "CA":
      return {
        label: "Province",
        postal: "Postal code",
        options: list(CA_PROVINCES),
        required: true,
      };
    case "AU":
      return {
        label: "State or territory",
        postal: "Postcode",
        options: list(AU_STATES),
        required: true,
      };
    case "GB":
      return {
        label: "County (optional)",
        postal: "Postcode",
        required: false,
      };
    case "IE":
      return { label: "County (optional)", postal: "Eircode", required: false };
    default:
      return {
        label: "Region (optional)",
        postal: "Postal code",
        required: false,
      };
  }
}

/** A business tax id type Stripe knows: its key, its name and an invented example of its shape. */
export interface TaxIdType {
  type: string;
  label: string;
  example: string;
}

const EU_VAT_PREFIX: Record<string, string> = { GR: "EL" };

/** The tax id types for a country, the usual one first; empty when we don't offer one there. */
export function taxIdTypes(country: string): TaxIdType[] {
  if (VAT_COUNTRIES.has(country) && country !== "GB") {
    const p = EU_VAT_PREFIX[country] ?? country;
    return [
      { type: "eu_vat", label: "EU VAT number", example: `${p}123456789` },
    ];
  }
  const byCountry: Record<string, TaxIdType[]> = {
    GB: [{ type: "gb_vat", label: "UK VAT number", example: "GB123456789" }],
    US: [{ type: "us_ein", label: "US EIN", example: "12-3456789" }],
    CA: [
      { type: "ca_bn", label: "Canadian BN", example: "123456789" },
      {
        type: "ca_gst_hst",
        label: "Canadian GST/HST number",
        example: "123456789RT0002",
      },
    ],
    AU: [{ type: "au_abn", label: "Australian ABN", example: "12345678912" }],
    NZ: [
      { type: "nz_gst", label: "New Zealand GST number", example: "123456789" },
    ],
    CH: [
      {
        type: "ch_vat",
        label: "Swiss VAT number",
        example: "CHE-123.456.789 MWST",
      },
    ],
    NO: [
      {
        type: "no_vat",
        label: "Norwegian VAT number",
        example: "123456789MVA",
      },
    ],
    IN: [
      {
        type: "in_gst",
        label: "Indian GST number",
        example: "12ABCDE3456FGZH",
      },
    ],
    SG: [{ type: "sg_gst", label: "Singaporean GST", example: "M12345678X" }],
    JP: [
      {
        type: "jp_trn",
        label: "Japanese Registration Number",
        example: "T1234567891234",
      },
    ],
    ZA: [
      {
        type: "za_vat",
        label: "South African VAT number",
        example: "4123456789",
      },
    ],
    AE: [
      {
        type: "ae_trn",
        label: "United Arab Emirates TRN",
        example: "123456789012345",
      },
    ],
    SA: [
      { type: "sa_vat", label: "Saudi Arabia VAT", example: "123456789012345" },
    ],
    MX: [
      { type: "mx_rfc", label: "Mexican RFC number", example: "ABC010203AB9" },
    ],
    BR: [
      {
        type: "br_cnpj",
        label: "Brazilian CNPJ number",
        example: "01.234.456/5432-10",
      },
    ],
    IL: [{ type: "il_vat", label: "Israel VAT", example: "000012345" }],
    KR: [{ type: "kr_brn", label: "Korean BRN", example: "123-45-67890" }],
  };
  return byCountry[country] ?? [];
}
