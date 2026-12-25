import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_PAGE_CHARS,
  PRODUCT_LIST_MS,
  excerpt,
  forgetProductLists,
  listProducts,
  listedPath,
  openPage,
  pageText,
  pageTitle,
  productPaths,
  productUrl,
} from "./pages";
import { officialSource } from "./places";

const kfc = officialSource("KFC")!;
const mcdonalds = officialSource("McDonald's")!;

describe("productPaths", () => {
  it("lists the product pages under the menu, each once, without combos", () => {
    const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
      <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
        <url><loc>https://kfc.ro/meniu</loc></url>
        <url><loc>https://kfc.ro/meniu/pui</loc></url>
        <url><loc> https://kfc.ro/meniu/pui/crispy-strips </loc></url>
        <url><loc>https://www.kfc.ro/meniu/pui/crispy-strips/</loc></url>
        <url><loc>https://kfc.ro/meniu/bauturi/cola?size=0.5&amp;ice=1</loc></url>
        <url><loc>https://kfc.ro/restaurante/bucuresti/afi-cotroceni</loc></url>
        <url><loc>https://kfc.ro/meniu/pui/crispy-strips/alergeni</loc></url>
        <url><loc>https://kfc.ro/meniu/meniuri/meniu-crispy-strips</loc></url>
        <url><loc>https://kfc.ro/meniu/buckets/hot-bucket</loc></url>
        <url><loc>https://kfc.ro.evil.example/meniu/pui/fake</loc></url>
        <url><loc>http://kfc.ro/meniu/pui/hot-wings</loc></url>
        <url><loc>not a url</loc></url>
      </urlset>`;
    expect(productPaths(kfc, sitemap)).toEqual([
      "pui/crispy-strips",
      "bauturi/cola",
    ]);
  });

  it("reads a sitemap that lists the site with www", () => {
    const sitemap =
      "<loc>https://www.mcdonalds.ro/produse/vita/big-mactm</loc><loc>https://www.mcdonalds.ro/presa/noutati</loc>";
    expect(productPaths(mcdonalds, sitemap)).toEqual(["vita/big-mactm"]);
  });
});

describe("listProducts", () => {
  const listing = `<urlset><url><loc>https://kfc.ro/meniu/pui/crispy-strips</loc></url></urlset>`;

  beforeEach(() => {
    forgetProductLists();
    vi.useFakeTimers({ toFake: ["Date"] });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** A sitemap that answers with these bodies, one per request. */
  function sitemapAnswering(...bodies: string[]) {
    const fetch = vi.fn(async () => {
      const response = new Response(bodies.shift());
      Object.defineProperty(response, "url", {
        value: "https://kfc.ro/sitemap.xml",
      });
      return response;
    });
    vi.stubGlobal("fetch", fetch);
    return fetch;
  }

  it("keeps a site's list for an hour", async () => {
    const fetch = sitemapAnswering(listing, listing);

    expect(await listProducts(kfc)).toEqual(["pui/crispy-strips"]);
    vi.setSystemTime(Date.now() + PRODUCT_LIST_MS - 1);
    expect(await listProducts(kfc)).toEqual(["pui/crispy-strips"]);
    expect(fetch).toHaveBeenCalledOnce();

    vi.setSystemTime(Date.now() + 1);
    await listProducts(kfc);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("throws, and keeps nothing, when the sitemap lists no products", async () => {
    // What kfc.ro once answered, for a few minutes.
    const fetch = sitemapAnswering("<html><body>Meniu</body></html>", listing);

    await expect(listProducts(kfc)).rejects.toThrow(
      "kfc.ro's sitemap lists no product pages.",
    );
    expect(await listProducts(kfc)).toEqual(["pui/crispy-strips"]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

describe("listedPath", () => {
  const paths = ["pui/crispy-strips", "vita/big-mactm", "vita/cheeseburger"];

  it("takes a listed path as it is", () => {
    expect(listedPath("vita/big-mactm", paths)).toBe("vita/big-mactm");
    expect(listedPath(" /vita/big-mactm/ ", paths)).toBe("vita/big-mactm");
  });

  it("takes the one listed path an answer cut short means", () => {
    expect(listedPath("big-mactm", paths)).toBe("vita/big-mactm");
    expect(listedPath("mactm", paths)).toBeNull();
  });

  it("refuses anything else", () => {
    for (const answer of [null, "", "pui/hot-wings", "../../evil", "vita"]) {
      expect(listedPath(answer, paths)).toBeNull();
    }
    const twice = ["pui/burger", "vegetarian/burger"];
    expect(listedPath("burger", twice)).toBeNull();
  });
});

describe("productUrl", () => {
  it("opens product pages at the source's origin", () => {
    expect(productUrl(kfc, "pui/crispy-strips")).toBe(
      "https://kfc.ro/meniu/pui/crispy-strips",
    );
    expect(productUrl(mcdonalds, "vita/big-mactm")).toBe(
      "https://mcdonalds.ro/produse/vita/big-mactm",
    );
  });
});

describe("pageText", () => {
  it("keeps what a reader sees, with cells apart", () => {
    const html = `<!doctype html><html><head><title>Crispy Strips</title>
      <style>td { color: red }</style><script>const kcal = 999;</script></head>
      <body><!-- 170 kcal --><svg><text>0</text></svg><noscript>Enable JS</noscript>
      <table><tr><td>Crispy Strips&reg;</td><td>252</td><td>13.98</td><td>&lt;0,5</td></tr></table>
      <p>1&nbsp;buc. 30g &amp; McDonald&#039;s &#x219;i &#537;i</p></body></html>`;
    expect(pageText(html)).toBe(
      "Crispy Strips&reg; 252 13.98 <0,5 1 buc. 30g & McDonald's și și",
    );
  });

  it("leaves entities it does not know as they are", () => {
    expect(pageText("&constructor; &#0; &#xFFFFFF; &copy")).toBe(
      "&constructor; &#0; &#xFFFFFF; &copy",
    );
  });
});

describe("pageTitle", () => {
  it("names the page, on one line", () => {
    expect(
      pageTitle(
        "<head><title>\n  Big Mac&reg; | McDonald&#039;s\n</title></head>",
      ),
    ).toBe("Big Mac&reg; | McDonald's");
    expect(pageTitle("<p>No title</p>")).toBe("");
  });
});

describe("excerpt", () => {
  it("keeps a short page whole", () => {
    expect(excerpt("Big Mac 2106/503 kcal")).toBe("Big Mac 2106/503 kcal");
  });

  it("cuts a long page around its first energy value", () => {
    const before = "menu ".repeat(1000);
    const values = "1 buc. 30g. Valoare energetică (kcal) 252";
    const after = " small print".repeat(1000);
    const text = excerpt(`${before}${values}${after}`);
    expect(text).toHaveLength(MAX_PAGE_CHARS);
    expect(text).toContain(values);
    expect(text.indexOf(values)).toBe(
      MAX_PAGE_CHARS / 2 - "1 buc. 30g. ".length,
    );
  });

  it("starts a long page without an energy value at its beginning", () => {
    const text = "word ".repeat(1000);
    expect(excerpt(text)).toBe(text.slice(0, MAX_PAGE_CHARS));
  });
});

describe("openPage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** A response as fetch gives it, from where the request ended up. */
  function served(body: string, url: string, init?: ResponseInit) {
    const response = new Response(body, init);
    Object.defineProperty(response, "url", { value: url });
    return response;
  }

  it("returns where the page ended up, and its body, asking as a program", async () => {
    const fetch = vi.fn(async () =>
      served("<p>252 kcal</p>", "https://www.kfc.ro/meniu/pui/crispy-strips"),
    );
    vi.stubGlobal("fetch", fetch);

    expect(await openPage("https://kfc.ro/meniu/pui/crispy-strips")).toEqual({
      url: "https://www.kfc.ro/meniu/pui/crispy-strips",
      body: "<p>252 kcal</p>",
    });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://kfc.ro/meniu/pui/crispy-strips");
    expect(new Headers(init.headers).get("user-agent")).toMatch(/compatible/);
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("throws when the site turns the request away", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        served(
          "Access Denied",
          "https://www.mcdonalds.ro/produse/vita/big-mactm",
          {
            status: 403,
          },
        ),
      ),
    );
    await expect(
      openPage("https://www.mcdonalds.ro/produse/vita/big-mactm"),
    ).rejects.toThrow("403");
  });

  it("throws for a page far larger than a product page", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        served("x", "https://kfc.ro/big", {
          headers: { "content-length": "50000000" },
        }),
      ),
    );
    await expect(openPage("https://kfc.ro/big")).rejects.toThrow("too large");
  });
});
