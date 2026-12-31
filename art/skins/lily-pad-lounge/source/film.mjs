// Capture a repeatable swim from the packed viewer, including its poses for Blender.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, screens } from "../../hologram-table/source/pack.mjs";

const url = new URL("../index.html?proof", import.meta.url);
const here = fileURLToPath(new URL(".", url));
const scratch = resolve(here, "../../../.tmp/sto-1344");
const output = join(here, "review");
mkdirSync(scratch, { recursive: true });
mkdirSync(output, { recursive: true });

const browser = await launch();
try {
  for (const { index, name } of screens) {
    const page = await browser.newPage();
    await page.goto(url.href);
    await page.waitForSelector('main[data-ready="live"]');
    const video = spawn("ffmpeg", [
      "-v", "error", "-y", "-f", "image2pipe", "-framerate", "30", "-vcodec", "mjpeg", "-i", "pipe:0",
      "-an", "-c:v", "libx264", "-crf", "16", "-preset", "medium", "-pix_fmt", "yuv420p",
      "-movflags", "+faststart", join(output, name + ".mp4"),
    ], { stdio: ["pipe", "ignore", "inherit"], windowsHide: true });
    const done = once(video, "close");
    try {
      const samples = [];
      for (let frame = 0; frame < 600; frame += 10) {
        const batch = await page.evaluate(([index, frame]) => {
          const canvas = document.querySelector("canvas");
          const { root } = window.proof.views[index];
          const fish = ["Koi", "Gold"].map(key => root.getObjectByName(root.name + key));
          return Array.from({ length: 10 }, (_, i) => {
            const t = (frame+i)/30;
            window.proof.draw(index, t, Math.min(1.7, Math.max(0, t-6.5)));
            return {
              image: canvas.toDataURL("image/jpeg", 0.97).split(",")[1],
              pose: fish.map(ob => [...ob.position, ob.rotation.z, ob.scale.x,
                ...ob.getObjectByName(ob.name+"Body").morphTargetInfluences]),
            };
          });
        }, [index, frame]);
        for (const { image, pose } of batch) {
          samples.push(pose);
          if (!video.stdin.write(Buffer.from(image, "base64"))) await once(video.stdin, "drain");
        }
      }
      writeFileSync(join(scratch, name+"-swim.json"), JSON.stringify(samples));
    } finally {
      video.stdin.end();
      await page.close();
    }
    if ((await done)[0]) throw new Error("Could not encode " + name);
    console.log(name, "600 frames");
  }
} finally {
  await browser.close();
}
