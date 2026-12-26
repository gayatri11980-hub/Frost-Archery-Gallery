import * as THREE from 'three';
import type { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';

export interface WarmupOptions {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  composer?: EffectComposer;
  textures?: THREE.Texture[];
}

export async function warmupShaders({
  renderer,
  scene,
  camera,
  composer,
  textures = [],
}: WarmupOptions): Promise<void> {
  const prevTarget = renderer.getRenderTarget();
  const usesOffscreenPass =
    composer !== undefined &&
    composer.passes.filter((pass) => pass.enabled).length > 1;

  try {
    for (const tex of textures) {
      renderer.initTexture(tex);
    }

    if (usesOffscreenPass && composer) {
      renderer.setRenderTarget(composer.readBuffer);
    }
    try {
      await renderer.compileAsync(scene, camera);
    } catch {
      // Ignore if driver doesn't support parallel shader compile
    }
    if (usesOffscreenPass) {
      renderer.setRenderTarget(prevTarget);
    }

    if (composer) {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
  } finally {
    if (usesOffscreenPass) {
      renderer.setRenderTarget(prevTarget);
    }
  }
}
