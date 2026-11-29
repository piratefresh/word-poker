import { TUTORIAL_SCRIPT } from "@wordpoker/game-rules";

import { LESSON_TOUR } from "@/components/onboarding/tours";

import { lessonCoach, lessonLiveControl } from "./lesson-coach";

const at = (id: string) => TUTORIAL_SCRIPT.findIndex((step) => step.id === id);

describe("lessonCoach", () => {
  it("opens on the first step before anything is played", () => {
    expect(lessonCoach(LESSON_TOUR, 0, 0)).toEqual({ index: 0, step: LESSON_TOUR[0] });
  });

  it("shows nothing while the table plays on toward the next step's checkpoint", () => {
    // After the intro steps the coach waits for the hero's call, which comes after Mira's fold.
    const view = lessonCoach(LESSON_TOUR, 2, at("preflop-mira-fold"));
    expect(view).toEqual({ index: 2, step: null });
    expect(lessonCoach(LESSON_TOUR, 2, at("preflop-hero-call")).step?.id).toBe("lesson-call");
  });

  it("moves past an action step once the player has made the move", () => {
    const view = lessonCoach(LESSON_TOUR, 2, at("preflop-ellis-call"));
    expect(view.index).toBe(3);
    expect(view.step).toBeNull();
    expect(lessonCoach(LESSON_TOUR, 2, at("flop-hero-raise")).step?.id).toBe("lesson-flop");
  });

  it("walks the raise one control at a time: RAISE, then the slider, then CONFIRM", () => {
    const flop = LESSON_TOUR.findIndex((step) => step.id === "lesson-flop");
    const runStep = at("flop-hero-raise");
    const ready = (slider: boolean, raise: boolean) => ({ slider, raise, word: false });

    const open = lessonCoach(LESSON_TOUR, flop + 1, runStep);
    expect(open.step?.id).toBe("lesson-raise-open");
    expect(open.step?.target).toBe("raise-button");

    const slide = lessonCoach(LESSON_TOUR, flop + 1, runStep, ready(true, false));
    expect(slide.step?.id).toBe("lesson-raise-amount");
    expect(slide.step?.target).toBe("raise-slider");

    // STO-1108: the press is the raise button (now CONFIRM $60), not the slider over it.
    const press = lessonCoach(LESSON_TOUR, flop + 1, runStep, ready(true, true));
    expect(press.step?.id).toBe("lesson-raise");
    expect(press.step?.target).toBe("raise-button");
    expect(String(press.step?.body)).toContain("CONFIRM");

    // Sliding off the amount puts the coach back on the slider: nothing was requested past it.
    expect(lessonCoach(LESSON_TOUR, flop + 1, runStep, ready(true, false)).step?.id).toBe(
      "lesson-raise-amount",
    );
  });

  it("hands the word from the rack to CHECK once the rack spells it", () => {
    const build = LESSON_TOUR.findIndex((step) => step.id === "lesson-word-build");
    const runStep = at("window-hero-word");
    expect(lessonCoach(LESSON_TOUR, build, runStep).step?.target).toBe("rack");
    const lock = lessonCoach(LESSON_TOUR, build, runStep, { slider: false, raise: false, word: true });
    expect(lock.step?.id).toBe("lesson-word");
    expect(lock.step?.target).toBe("check");
  });

  it("holds the player on the spelling step, and on no step before it", () => {
    const holding = LESSON_TOUR.filter((step) => step.holds === true).map((step) => step.id);
    expect(holding).toEqual(["lesson-word-build"]);
  });

  it("leaves only the coached control live, and nothing while a card only explains", () => {
    for (const step of LESSON_TOUR) {
      const live = lessonLiveControl(step);
      if (step.advance === "action") expect(live).toBe(step.target);
      else expect(live).toBeNull();
    }
    expect(lessonLiveControl(null)).toBeNull();
  });

  it("names the control it leaves live in the card's own words", () => {
    const words = { check: /CALL|CHECK|SUBMIT WORD/, "raise-button": /RAISE|CONFIRM/, "raise-slider": /[Ss]lide/, rack: /[Tt]ap C, L, O, T and H/ };
    for (const step of LESSON_TOUR) {
      const live = lessonLiveControl(step);
      if (live !== null) expect(String(step.body)).toMatch(words[live]);
    }
  });

  it("is over once every step is behind it", () => {
    expect(lessonCoach(LESSON_TOUR, LESSON_TOUR.length, TUTORIAL_SCRIPT.length)).toEqual({
      index: LESSON_TOUR.length,
      step: null,
    });
  });
});
