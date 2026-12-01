import { describe, expect, it } from "bun:test";
import { normalizeKomgaUrl, testKomgaConnection } from "@/connectors/komga/client";

describe("Phase 1: Komga connector client", () => {
  it("normalizes trailing slashes and rejects invalid URLs", () => {
    expect(normalizeKomgaUrl("http://localhost:25600/")).toBe("http://localhost:25600");
    expect(normalizeKomgaUrl("https://komga.example.com/sub///")).toBe(
      "https://komga.example.com/sub",
    );
    expect(() => normalizeKomgaUrl("not a url")).toThrow();
    expect(() => normalizeKomgaUrl("ftp://komga.example.com")).toThrow();
  });

  it("returns invalid_url result on malformed URL in testKomgaConnection", async () => {
    const result = await testKomgaConnection("bad-url", "abc");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.kind).toBe("invalid_url");
    }
  });
});
