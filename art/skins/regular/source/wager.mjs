// Drive the game's own Raise panel in both the screen recording and the
// file-based test. Drag toward the jug, select a preset, then dismiss the
// layer without committing the wager or changing the recorded deal.
import assert from "node:assert/strict";

export async function exerciseWager(host, game, capture = false) {
  const by = (id) => game.getByTestId(id).first();
  const rail = by("wager-slider");
  await rail.waitFor();
  await host.waitForTimeout(capture ? 650 : 380);
  const box = await rail.boundingBox();
  const ownsInput = await rail.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const front = document.elementFromPoint(r.x + r.width / 2, r.y + r.height * 0.13);
    return (
      el.contains(front) &&
      getComputedStyle(document.getElementById("regular-live")).pointerEvents === "none"
    );
  });
  assert.ok(ownsInput, "The slider must receive the drag even above the jug");
  const x = box.x + box.width / 2;
  const y = (f) => box.y + box.height * f;
  await host.mouse.move(x, y(0.94));
  await host.mouse.down();
  await host.mouse.move(x, y(0.135), { steps: capture ? 38 : 12 });
  await host.mouse.up();
  const amount = async () => (await by("action-wager").innerText()).match(/[$][\d,]+/)[0];
  const drag = await amount();
  await host.waitForTimeout(capture ? 580 : 90);
  await by("wager-preset-half-pot").click();
  const preset = await amount();
  assert.notEqual(drag, preset);
  await host.waitForTimeout(capture ? 680 : 90);
  const outside = await by("wager-slider-dismiss").boundingBox();
  await host.mouse.click(outside.x + outside.width * 0.2, outside.y + outside.height * 0.37);
  await rail.waitFor({ state: "hidden" });
  await host.waitForTimeout(capture ? 720 : 270);
  return { ownsInput, drag, preset, dismissed: true };
}
