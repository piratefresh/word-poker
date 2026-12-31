import { NoToneMapping, SRGBColorSpace, WebGLRenderer } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { pinballMachine } from "../../../../apps/mobile/src/components/screens/game/backdrop/pinball-machine";

export async function mount(canvas, data, wide) {
  const gl = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "low-power",
  });
  gl.outputColorSpace = SRGBColorSpace;
  gl.toneMapping = NoToneMapping;
  const model = await new GLTFLoader().parseAsync(data, "");
  const views = [pinballMachine(model, false), pinballMachine(model, true)];
  function orient(landscape) {
    wide = landscape;
    const width = wide ? 844 : 390;
    const height = wide ? 390 : 844;
    views[Number(wide)].fit(width, height);
    gl.setSize(2 * width, 2 * height, false);
  }
  orient(wide);
  const rest = {
    hand: 0,
    win: 0,
    kick: 0,
    orbit: 0,
    flick: 0,
    bet: 0,
    raise: 0,
    allIn: 0,
    bump: 0,
    solar: 0,
    ice: 0,
    layout: 0,
  };
  function draw(at = {}) {
    const { table, camera, pose } = views[Number(wide)];
    pose({ ...rest, ...at });
    gl.render(table, camera);
    return gl.info.render;
  }
  return { views, draw, orient, gl };
}
