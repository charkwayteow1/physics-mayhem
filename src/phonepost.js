// The phone version of the post-processing: the same picture as the effect composer, drawn for a
// fraction of the memory traffic, which is what heats a phone up. The composer passes the whole
// screen through edge-smoothed, high-precision buffers after every effect. Here only the scene
// itself is smoothed, once, and one last step adds glow, tone mapping and lens straight to the screen.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { makeFinalMaterial } from './lens.js';

export class PhonePost {
  // `bloom` and `lens` are the composer's own passes: their settings apply here too.
  constructor(renderer, scene, camera, bloom, lens) {
    Object.assign(this, { renderer, scene, camera, bloom });
    // Packed colour is half the size of half-float and just as bright; the scene needs no alpha.
    const packed = !!renderer.getContext().getExtension('EXT_color_buffer_float');
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      samples: 4, resolveDepthBuffer: false,
      ...(packed ? { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type } : { type: THREE.HalfFloatType }),
    });
    this.final = makeFinalMaterial(lens);
    this.final.uniforms.sceneMap.value = this.target.texture;
    this.final.uniforms.bloomMap.value = bloom.renderTargetsHorizontal[0].texture;
    this.quad = new FullScreenQuad();
    this.forget = true;
  }

  // Builds the shaders of every step in the background, each for the buffer it will draw to.
  compile() {
    const r = this.renderer, b = this.bloom, prev = r.getRenderTarget();
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry());
    mesh.geometry.deleteAttribute('normal'); // like the quad they are drawn with, or it would be a different shader
    const steps = [[this.final, null]];
    if (b.enabled) steps.push([b.materialHighPassFilter, b.renderTargetBright], ...b.separableBlurMaterials.map((m, i) => [m, b.renderTargetsVertical[i]]), [b.compositeMaterial, b.renderTargetsHorizontal[0]]);
    const waits = steps.map(([material, target]) => {
      mesh.material = material;
      r.setRenderTarget(target);
      return r.compileAsync(mesh, this.camera);
    });
    r.setRenderTarget(prev);
    mesh.geometry.dispose();
    return Promise.all(waits);
  }

  render() {
    const r = this.renderer;
    r.getDrawingBufferSize(_size);
    this.target.setSize(_size.x, _size.y);
    r.setRenderTarget(this.target);
    r.render(this.scene, this.camera);
    if (this.forget) this.discard();
    if (this.bloom.enabled) this.glow();
    this.final.uniforms.bloomOn.value = this.bloom.enabled ? 1 : 0;
    this.final.uniforms.toneMappingExposure.value = r.toneMappingExposure;
    this.draw(this.final, null);
  }

  // The smoothed buffer and its depth are done with: tell the graphics chip not to save them.
  discard() {
    const r = this.renderer, gl = r.getContext(), fb = r.properties.get(this.target).__webglMultisampledFramebuffer;
    if (!fb) return;
    r.state.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    r.state.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  }

  draw(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.quad.render(this.renderer);
  }

  // UnrealBloomPass.render without its last step, which blends into the smoothed scene buffer.
  glow() {
    const b = this.bloom, X = UnrealBloomPass.BlurDirectionX, Y = UnrealBloomPass.BlurDirectionY;
    b.highPassUniforms.tDiffuse.value = this.target.texture;
    b.highPassUniforms.luminosityThreshold.value = b.threshold;
    this.draw(b.materialHighPassFilter, b.renderTargetBright);
    let input = b.renderTargetBright;
    for (let i = 0; i < b.nMips; i++) {
      const m = b.separableBlurMaterials[i];
      m.uniforms.colorTexture.value = input.texture;
      m.uniforms.direction.value = X;
      this.draw(m, b.renderTargetsHorizontal[i]);
      m.uniforms.colorTexture.value = b.renderTargetsHorizontal[i].texture;
      m.uniforms.direction.value = Y;
      this.draw(m, b.renderTargetsVertical[i]);
      input = b.renderTargetsVertical[i];
    }
    const u = b.compositeMaterial.uniforms;
    u.bloomStrength.value = b.strength;
    u.bloomRadius.value = b.radius;
    u.bloomTintColors.value = b.bloomTintColors;
    this.draw(b.compositeMaterial, b.renderTargetsHorizontal[0]);
  }
}
const _size = new THREE.Vector2();
