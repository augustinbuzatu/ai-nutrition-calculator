import { type OfficialSource, isOnSite } from "./places";

// Reading restaurant sites. The app opens every page itself, so the model only
// reads what the app fetched, and the checks know which page that was.

/** Says it is a program; a browser's name would not be honest. */
const USER_AGENT = "Mozilla/5.0 (compatible; NutritionLookup/1.0)";

/** Far above any page the app reads: KFC's product pages are 1 MB of HTML. */
const MAX_BYTES = 5_000_000;

/**
 * How much of a page's text the model reads: about 900 tokens. Groq's free
 * plan allows 8,000 a minute, and a product page's values, with the weight of
 * a piece, fit in less (KFC's pages have 4,000 characters of text, half of it
 * menus, ingredients and small print).
 */
export const MAX_PAGE_CHARS = 3_000;

/** A page the app fetched: where it ended up, after redirects, and its body. */
export type FetchedPage = { url: string; body: string };

/** Fetches `url`. Throws if the site does not answer with the page. */
export async function openPage(url: string): Promise<FetchedPage> {
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`${url} answered ${response.status}.`);
  const size = Number(response.headers.get("content-length"));
  if (size > MAX_BYTES) throw new Error(`${url} is too large: ${size} bytes.`);
  return { url: response.url, body: await response.text() };
}

/**
 * The product pages a source's sitemap lists, as `<category>/<product>` under
 * its menu ("pui/crispy-strips"), each once. Anything else is ignored: pages
 * off its site, categories, combos, restaurants.
 */
export function productPaths(
  source: OfficialSource,
  sitemap: string,
): string[] {
  const paths = new Set<string>();
  for (const [, loc] of sitemap.matchAll(/<loc>\s*([^<]*?)\s*<\/loc>/g)) {
    let url: URL;
    try {
      url = new URL(decodeEntities(loc));
    } catch {
      continue;
    }
    const path = url.pathname.replace(/\/$/, "");
    const product = path.slice(source.menu.length);
    if (
      isOnSite(url.href, source.site) &&
      path.startsWith(source.menu) &&
      /^[^/]+\/[^/]+$/.test(product) &&
      !source.combos.includes(product.split("/")[0])
    ) {
      paths.add(product);
    }
  }
  return [...paths];
}

/** How long a site's product list is kept: sitemaps rarely change. */
export const PRODUCT_LIST_MS = 60 * 60 * 1000;

const productLists = new Map<string, { paths: string[]; until: number }>();

/**
 * The product pages a source's sitemap lists, kept for an hour by the server
 * that read them: fewer requests to the site, and fewer lookups lost when it
 * answers with a page that lists nothing, as kfc.ro has, for minutes at a
 * time. Throws when there are none, which is not kept.
 */
export async function listProducts(source: OfficialSource): Promise<string[]> {
  const url = `${source.origin}${source.sitemap}`;
  const kept = productLists.get(url);
  if (kept && Date.now() < kept.until) return kept.paths;
  const paths = productPaths(source, (await openPage(url)).body);
  if (paths.length === 0) {
    throw new Error(`${source.site}'s sitemap lists no product pages.`);
  }
  productLists.set(url, { paths, until: Date.now() + PRODUCT_LIST_MS });
  return paths;
}

/** Forgets the kept product lists, for tests. */
export function forgetProductLists(): void {
  productLists.clear();
}

/**
 * The listed path the model meant, or null. Its answer exactly, or else the
 * one path that ends with it: the model once answered "meniu-big-mactm" for
 * "meniuri/meniu-big-mactm".
 */
export function listedPath(
  answer: string | null,
  paths: readonly string[],
): string | null {
  const wanted = answer?.trim().replace(/^\/+|\/+$/g, "");
  if (!wanted) return null;
  if (paths.includes(wanted)) return wanted;
  const ending = paths.filter((path) => path.endsWith(`/${wanted}`));
  return ending.length === 1 ? ending[0] : null;
}

/** Where the app fetches a product page from `productPaths`. */
export function productUrl(source: OfficialSource, path: string): string {
  return `${source.origin}${source.menu}${path}`;
}

/**
 * A page's text as a reader sees it: no title, markup, scripts or styles, on
 * one line.
 */
export function pageText(html: string): string {
  const text = html
    .replace(/<(title|script|style|noscript|svg)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]*>/g, " ");
  return oneLine(decodeEntities(text));
}

/**
 * A page's title ("Big Mac® | McDonald's"), or "" without one. It names the
 * product, which the excerpt can leave out.
 */
export function pageTitle(html: string): string {
  const title = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(html)?.[1];
  return title ? oneLine(decodeEntities(title)) : "";
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * At most `MAX_PAGE_CHARS` of a page's text, starting a little before its
 * first energy value: a piece's weight often comes before the table.
 */
export function excerpt(text: string): string {
  if (text.length <= MAX_PAGE_CHARS) return text;
  const energy = text.search(/\bkcal\b|\bkj\b|valoare energetic/i);
  const start = Math.max(0, energy - MAX_PAGE_CHARS / 2);
  return text.slice(start, start + MAX_PAGE_CHARS);
}

const NAMED_ENTITIES = new Map([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
  ["nbsp", " "],
]);

/** "&lt;0,5" -> "<0,5". Entities it does not know stay as they are. */
function decodeEntities(text: string): string {
  return text.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
    (entity, code: string) => {
      if (!code.startsWith("#")) {
        return NAMED_ENTITIES.get(code.toLowerCase()) ?? entity;
      }
      const point =
        code[1] === "x" || code[1] === "X"
          ? Number.parseInt(code.slice(2), 16)
          : Number.parseInt(code.slice(1), 10);
      return point > 0 && point <= 0x10ffff
        ? String.fromCodePoint(point)
        : entity;
    },
  );
}
