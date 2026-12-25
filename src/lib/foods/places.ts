// The restaurants whose published values the app can read itself: each site
// lists its product pages in a sitemap, and each product page shows the
// product's values as text. Keys are names without case, diacritics, spaces
// or punctuation: "McDonald's" becomes "mcdonalds".

export type OfficialSource = {
  /** The site the values must come from; its subdomains count too. */
  site: string;
  /** Where the app fetches pages, ahead of their paths. */
  origin: string;
  /** The sitemap, at `origin`. */
  sitemap: string;
  /** Where the product pages are: `${menu}<category>/<product>`. */
  menu: string;
  /**
   * Categories of menus, buckets and boxes, which the model is not offered:
   * the parser lists a menu's foods one by one, and the model once chose
   * the Big Mac menu for a Big Mac.
   */
  combos: readonly string[];
  /**
   * How every product page gives its values. The model tells grams from
   * millilitres, but it once read a Big Mac's values, published per serving,
   * as per 100 g: the site decides.
   */
  publishes: "per100" | "perServing";
};

const OFFICIAL_SOURCES: Record<string, OfficialSource> = {
  // "/meniu/pui/crispy-strips": values per 100 g or 100 ml, and what one
  // piece weighs ("1 buc. 30g").
  kfc: {
    site: "kfc.ro",
    origin: "https://kfc.ro",
    sitemap: "/sitemap.xml",
    menu: "/meniu/",
    combos: ["meniuri", "buckets", "boxes", "meniu-copii"],
    publishes: "per100",
  },
  // "/produse/vita/big-mactm": values per serving ("Declaratie nutritionala/
  // portie"). The sitemap lists www.mcdonalds.ro, which turns programs away
  // (December 2026); the same pages without www do not.
  mcdonalds: {
    site: "mcdonalds.ro",
    origin: "https://mcdonalds.ro",
    sitemap: "/sitemap.xml",
    menu: "/produse/",
    combos: ["meniuri"],
    publishes: "perServing",
  },
};

/**
 * Where to read a place's values, or null for a place the app cannot read,
 * whose foods keep the model's estimate. "KFC Romania" and "kfc" find KFC.
 */
export function officialSource(place: string): OfficialSource | null {
  const key = place
    .normalize("NFD")
    .replace(/\p{Mark}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  for (const [name, source] of Object.entries(OFFICIAL_SOURCES)) {
    if (key.startsWith(name)) return source;
  }
  return null;
}

/** Whether `url` is on `site` or a subdomain of it ("www.kfc.ro"), over HTTPS. */
export function isOnSite(url: string, site: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  return (
    parsed.protocol === "https:" && (host === site || host.endsWith(`.${site}`))
  );
}
