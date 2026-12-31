import { createRng } from "@wordpoker/game-rules";
import { AnimationMixer, LoopOnce, WebGLRenderer } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { pondMotion } from "../../../../apps/mobile/src/components/screens/game/backdrop/pond-motion";

export async function mount(canvas, glb, seed) {
  const random = seed === undefined ? Math.random : createRng(seed);
  const gl = new WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" });
  const bytes = Uint8Array.from(atob(glb), c => c.charCodeAt(0));
  const model = await new GLTFLoader().parseAsync(bytes.buffer, "");
  const views = model.scenes.map((scene) => {
    const root = scene.children[0];
    const camera = root.getObjectByProperty("isCamera", true);
    const mixer = new AnimationMixer(root);
    const win = mixer.clipAction(model.animations.find(a => a.name === root.name + "Win"));
    win.setLoop(LoopOnce, 1);
    win.clampWhenFinished = win.paused = true;
    win.play();
    return { scene, root, camera, mixer, win, swim: pondMotion(root, camera, random) };
  });
  let active;
  function draw(wide, seconds, winTime, raising = false) {
    const view = views[Number(wide)];
    if (active !== view) {
      active = view;
      gl.setSize(wide ? 1688 : 780, wide ? 780 : 1688, false);
    }
    view.win.time = winTime;
    view.mixer.update(0);
    view.swim(seconds, raising);
    gl.render(view.scene, view.camera);
    return gl.info.render;
  }
  function restart() {
    for (const view of views) view.swim = pondMotion(view.root, view.camera, random);
  }
  return { draw, views, restart };
}
