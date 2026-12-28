import { useEffect, useMemo } from "react";
import { FramebufferTexture, LinearFilter, ShaderMaterial, UniformsUtils, Vector2 } from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { FXAAShader } from "three/examples/jsm/shaders/FXAAShader.js";

import { useFrame, useThree } from "@/components/screens/game/backdrop/scene-canvas";

/**
 * expo-gl has no multisampling on Android, so the sign's edges come out jagged next to the still's.
 * This draws the street, copies the picture, and draws it back smoothed (FXAA).
 */
export function StreetSmoothing() {
  // The buffer's own size: size × density can round to a pixel less, which shifts the picture.
  const width = useThree((state) => state.gl.getContext().drawingBufferWidth);
  const height = useThree((state) => state.gl.getContext().drawingBufferHeight);
  const pass = useMemo(() => {
    const picture = new FramebufferTexture(width, height);
    // FXAA smooths by reading between pixels; this kind of texture doesn't by default.
    picture.minFilter = LinearFilter;
    picture.magFilter = LinearFilter;
    const material = new ShaderMaterial({ ...FXAAShader, uniforms: UniformsUtils.clone(FXAAShader.uniforms) });
    material.uniforms.tDiffuse.value = picture;
    material.uniforms.resolution.value = new Vector2(1 / width, 1 / height);
    return { picture, material, quad: new FullScreenQuad(material) };
  }, [width, height]);
  useEffect(
    () => () => {
      pass.picture.dispose();
      pass.material.dispose();
      pass.quad.dispose();
    },
    [pass],
  );

  // A priority above 0 takes the drawing over from fiber.
  useFrame(({ gl, scene, camera }) => {
    // Fiber puts every render on screen as it ends. Hold that back, or the jagged one would flash.
    const context = gl.getContext() as WebGLRenderingContext & { endFrameEXP: () => void };
    const show = context.endFrameEXP;
    context.endFrameEXP = () => {};
    try {
      gl.render(scene, camera);
    } finally {
      context.endFrameEXP = show;
    }
    gl.copyFramebufferToTexture(pass.picture);
    pass.quad.render(gl);
  }, 1);

  return null;
}
