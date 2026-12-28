import { AnimationMixer, LoopOnce, Matrix4, NoToneMapping, SRGBColorSpace, WebGLRenderer } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/** Drive the two authored clips independently. No code in this viewer advances a hand. */
export async function mount(canvas, bytes, initial = 0, density = 2) {
  const gl = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "low-power" });
  gl.outputColorSpace = SRGBColorSpace;
  gl.toneMapping = NoToneMapping;
  gl.setClearColor(0x102640);
  // Allocate once. Some WebKit compositors lose the displayed frame if a WebGL canvas
  // changes its backing dimensions after first paint. Both layouts use the same pixel count.
  const [w, h] = initial ? [844, 390] : [390, 844];
  gl.setSize(Math.round(w * density), Math.round(h * density), false);
  const model = await new GLTFLoader().parseAsync(bytes, "");
  const views = model.scenes.map((scene, index) => {
    const root = scene.children[0];
    const camera = scene.getObjectByProperty("isCamera", true);
    if (index !== initial) {
      // Store the second view sideways. CSS undoes this at presentation, with no camera motion.
      camera.projectionMatrix.premultiply(new Matrix4().makeRotationZ(Math.PI / 2));
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
    const mixer = new AnimationMixer(root);
    function clip(name) {
      const data = model.animations.find((a) => a.name === root.name + name);
      const action = mixer.clipAction(data);
      action.setLoop(LoopOnce, 1);
      action.clampWhenFinished = true;
      action.paused = true;
      return action.play();
    }
    const tide = clip("Tide");
    const win = clip("Win");
    const part = (key) => root.getObjectByName(root.name + key);
    const hidden = ["Port", "Starboard", "Contact", "Sparkle", "Treasure", "Glow"].map(part);
    return { scene, camera, mixer, tide, win, hidden, part };
  });
  let current = views[initial];
  function setView(index) {
    current = views[index];
  }
  function draw(seconds, progress) {
    const { scene, camera, mixer, win, tide, hidden } = current;
    tide.time = seconds % tide.getClip().duration;
    win.time = Math.max(0, Math.min(1, progress)) * win.getClip().duration;
    mixer.update(0);
    for (const item of hidden) item.visible = progress > 0;
    gl.render(scene, camera);
    return gl.info.render;
  }
  return { draw, setView, seconds: views[0].win.getClip().duration, views, gl };
}
