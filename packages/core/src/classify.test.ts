import { describe, expect, it } from "vitest";
import { classifyTitle } from "./classify";

describe("classifyTitle", () => {
  it("recognises hyphenated and unhyphenated cooling towers", () => {
    expect(classifyTitle("Anmälan av kyltorn, Stockholm")).toBe("high");
    expect(classifyTitle("Anmälan av kyl-torn, Stockholm")).toBe("high");
  });

  it("keeps broad health cases for review", () => {
    expect(classifyTitle("Anmälan av hälsoskyddsverksamhet", "6.8.2")).toBe("review");
    expect(classifyTitle("Legionella i verksamhet")).toBe("review");
    expect(classifyTitle("Miljösanktionsavgift - Kyltorn")).toBe("review");
    expect(classifyTitle("Remiss om legionella i kyltorn")).toBe("review");
  });
});
