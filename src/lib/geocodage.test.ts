import { describe, expect, it } from "vitest";
import { lireLigneCsv } from "./geocodage";

describe("lecture CSV du géocodage", () => {
  it("respecte les guillemets et les virgules internes", () => {
    expect(lireLigneCsv('rec1,"12 rue de Paris, ZI",60420,"TRICOT",49.56,2.59,0.87'))
      .toEqual(["rec1", "12 rue de Paris, ZI", "60420", "TRICOT", "49.56", "2.59", "0.87"]);
  });
  it("gère les guillemets doublés", () => {
    expect(lireLigneCsv('"a ""b"" c",x')).toEqual(['a "b" c', "x"]);
  });
});
