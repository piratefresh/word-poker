import { createRng } from "@wordpoker/game-rules";

import { testDictionary } from "@/test-support/dictionary-fixtures";

import { dealWarmUp, warmUpLetters, warmUpWordError } from "./warm-up";

const dictionary = testDictionary(["CAT", "POKER", "MONSTER", "AAA"]);

describe("warmUpLetters", () => {
  it("keeps only A to Z, upper-cased, up to seven", () => {
    expect(warmUpLetters("po-ker 1")).toBe("POKER");
    expect(warmUpLetters("abcdefghij")).toBe("ABCDEFG");
  });
});

describe("warmUpWordError", () => {
  it("takes a dictionary word of 3 to 7 letters", () => {
    expect(warmUpWordError("CAT", dictionary)).toBeNull();
    expect(warmUpWordError("MONSTER", dictionary)).toBeNull();
  });

  it("asks for 3 to 7 letters", () => {
    expect(warmUpWordError("", dictionary)).toBe("Use 3 to 7 letters.");
    expect(warmUpWordError("AA", dictionary)).toBe("Use 3 to 7 letters.");
  });

  it("refuses a word the dictionary does not hold", () => {
    expect(warmUpWordError("POKRE", dictionary)).toBe("Not in our dictionary, try another");
  });
});

describe("dealWarmUp", () => {
  it("deals the word's own letters, two in hand and the rest on the table", () => {
    const deal = dealWarmUp("MONSTER", createRng(1));
    expect(deal.privateTiles).toHaveLength(2);
    expect(deal.community).toHaveLength(5);
    const letters = [...deal.privateTiles, ...deal.community].map((tile) => tile.letter);
    expect([...letters].sort()).toEqual([..."MONSTER"].sort());
    expect(letters.join("")).not.toBe("MONSTER");
    expect(deal.privateTiles.every((tile) => tile.points > 0)).toBe(true);
  });

  it("gives every tile its own id", () => {
    const deal = dealWarmUp("AAA", createRng(1));
    const ids = [...deal.privateTiles, ...deal.community].map((tile) => tile.id);
    expect(new Set(ids).size).toBe(3);
  });
});
