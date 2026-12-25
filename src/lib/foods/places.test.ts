import { describe, expect, it } from "vitest";
import { isOnSite, officialSource } from "./places";

describe("officialSource", () => {
  it("knows a chain however its name is written", () => {
    expect(officialSource("KFC")?.site).toBe("kfc.ro");
    expect(officialSource("kfc România")?.site).toBe("kfc.ro");
    expect(officialSource("McDonald's")?.site).toBe("mcdonalds.ro");
    expect(officialSource("Mc Donalds")?.site).toBe("mcdonalds.ro");
  });

  it("reads McDonald's pages without www, which turns programs away", () => {
    expect(officialSource("McDonald's")?.origin).toBe("https://mcdonalds.ro");
  });

  it("does not know other places", () => {
    expect(officialSource("Bistro Ana")).toBeNull();
    expect(officialSource("Mega Image")).toBeNull();
    expect(officialSource("")).toBeNull();
  });
});

describe("isOnSite", () => {
  it("accepts the site and its subdomains over HTTPS, nothing else", () => {
    expect(isOnSite("https://kfc.ro/a.pdf", "kfc.ro")).toBe(true);
    expect(isOnSite("https://www.kfc.ro/meniu", "kfc.ro")).toBe(true);
    expect(isOnSite("http://kfc.ro/meniu", "kfc.ro")).toBe(false);
    expect(isOnSite("https://fakekfc.ro/meniu", "kfc.ro")).toBe(false);
    expect(isOnSite("https://kfc.ro.evil.example/", "kfc.ro")).toBe(false);
    expect(isOnSite("not a url", "kfc.ro")).toBe(false);
  });
});
