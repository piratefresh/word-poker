// Frame the star, ball and bumper together in the practice picker.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { bare, launch, review, root, screens } from "./studio.mjs";

const browser = await launch();
try {
  const page = await bare(browser, screens[1]);
  const icon = await page.evaluate(() => {
    const { camera } = machine.views[1];
    camera.setViewOffset(844, 390, 63, 94, 94, 94);
    machine.gl.setSize(144, 144, false);
    machine.draw({ win: 1.4 });
    return machine.gl.domElement.toDataURL().split(",")[1];
  });
  writeFileSync(join(review, "icon.png"), Buffer.from(icon, "base64"));
  const image = await page.evaluate(() => {
    const { camera } = machine.views[1];
    camera.setViewOffset(844, 390, -4, 66, 326, 203);
    machine.gl.setSize(480, 300, false);
    machine.draw({ win: 1.4 });
    return machine.gl.domElement.toDataURL("image/webp", 0.91).split(",")[1];
  });
  writeFileSync(
    join(root, "apps/mobile/assets/images/table-skins/pinball-orbit.webp"),
    Buffer.from(image, "base64"),
  );
  // The same poses cover loading, rotation and unavailable GL.
  for (const { name, wide, width, height } of screens) {
    const stills = await page.evaluate(
      ({ wide, width, height }) => {
        machine.orient(wide);
        const { camera } = machine.views[Number(wide)];
        camera.clearViewOffset();
        machine.gl.setSize(width * 2, height * 2, false);
        const render = (pose) => {
          machine.draw(pose);
          return machine.gl.domElement.toDataURL("image/webp", 0.91).split(",")[1];
        };
        return {
          "": render({}),
          "-raise": render({ layout: 1 }),
          "-clear": render({ hideRight: true }),
          "-lit": render({ win: 1.4 }),
        };
      },
      { wide, width, height },
    );
    for (const [pose, data] of Object.entries(stills)) {
      writeFileSync(
        join(root, "apps/mobile/assets/images/ui/pinball-" + name + pose + ".webp"),
        Buffer.from(data, "base64"),
      );
    }
  }
} finally {
  await browser.close();
}
