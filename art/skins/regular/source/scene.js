import {
  AnimationMixer,
  LoopOnce,
  Matrix4,
  NoToneMapping,
  Quaternion,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

// The two cameras share the same pixel count. Keep a single WebGL back buffer
// (WebKit can discard it on resize) and turn the alternate view at presentation.
export async function mount(canvas, bytes, initial = 0, density = 2) {
  const gl = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "low-power" });
  gl.outputColorSpace = SRGBColorSpace;
  gl.toneMapping = NoToneMapping;
  gl.setClearColor(0x210917);
  const [w, h] = initial ? [844, 390] : [390, 844];
  gl.setSize(Math.round(w * density), Math.round(h * density), false);
  const model = await new GLTFLoader().parseAsync(bytes, "");
  const views = model.scenes.map((scene, index) => {
    const root = scene.children[0];
    const camera = scene.getObjectByProperty("isCamera", true);
    const mixer = new AnimationMixer(root);
    function clip(name) {
      const data = model.animations.find((a) => a.name === root.name + name);
      if (!data && name === "Layout") return null;
      const action = mixer.clipAction(data);
      action.setLoop(LoopOnce, 1);
      action.clampWhenFinished = true;
      action.paused = true;
      return action.play();
    }
    const idle = clip("Idle"),
      hand = clip("Hand"),
      win = clip("Win"),
      layout = clip("Layout");
    const home = camera.position.clone(),
      rotation = camera.quaternion.clone();
    const twist = new Matrix4().makeRotationZ(Math.PI / 2);
    function frame(zoom = 1, panX = 0, panY = 0, yaw = 0, pitch = 0, lift = 0) {
      // Pan in the original film plane, orbit about the selected point in the room.
      const centre = new Vector3(panX, panY, lift);
      const orbit = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), yaw);
      orbit.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), pitch));
      camera.position.copy(home).applyQuaternion(orbit).add(centre);
      camera.quaternion.copy(orbit).multiply(rotation);
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
      if (index !== initial) {
        camera.projectionMatrix.premultiply(twist);
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      }
    }
    frame();
    return { scene, camera, mixer, idle, hand, win, layout, frame };
  });
  let current = views[initial];
  function setView(index) {
    current = views[index];
  }
  function draw(time = 0, beat = 0, mode = 0, street = 1.2) {
    const { scene, camera, mixer, idle, hand, win, layout } = current;
    idle.time = time % idle.getClip().duration;
    hand.time = Math.min(hand.getClip().duration, Math.max(0, street));
    win.time = Math.min(win.getClip().duration, Math.max(0, beat));
    if (layout) layout.time = Number(mode);
    mixer.update(0);
    gl.render(scene, camera);
    return gl.info.render;
  }
  return { draw, setView, views, gl };
}
