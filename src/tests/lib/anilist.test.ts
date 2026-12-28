import { describe, expect, it } from "vite-plus/test";

import { anilistProxyArgs } from "@/lib/anilist/anilist.proxy.utils";

describe("anilist/proxy", () => {
  describe("anilistProxyArgs", () => {
    it("returns no keys without a proxy", () => {
      expect(anilistProxyArgs(null)).toEqual({});
    });

    it("returns no keys for a blank proxy", () => {
      expect(anilistProxyArgs("   ")).toEqual({});
    });

    it("returns the trimmed proxy for a set proxy", () => {
      expect(anilistProxyArgs("  http://127.0.0.1:7890 ")).toEqual({
        proxyUrl: "http://127.0.0.1:7890",
      });
    });
  });
});
