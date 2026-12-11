import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

// Glow around bright things, the way light bleeds in an eye or a camera. The
// bright things alone (layer 1 of the scenes: the Sun, the brightest stars and
// planets, and black copies of whatever stands in front of them) are drawn
// into a half-size picture, blurred at five sizes, each half the one before,
// and the blurs are added over the finished frame. Faint stars never enter
// that picture, so they are left exactly as they are.
const LEVELS = 5;
const WEIGHTS = [1.0, 1.0, 1.0, 1.0, 1.0];

const quadVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// A 9-tap Gaussian in five reads, using the hardware's blend between texels.
const blurFragment = /* glsl */ `
  uniform sampler2D tSource;
  uniform vec2 uStep;
  varying vec2 vUv;
  void main() {
    vec3 sum = texture2D(tSource, vUv).rgb * 0.2270270270;
    sum += (texture2D(tSource, vUv + uStep * 1.3846153846).rgb + texture2D(tSource, vUv - uStep * 1.3846153846).rgb) * 0.3162162162;
    sum += (texture2D(tSource, vUv + uStep * 3.2307692308).rgb + texture2D(tSource, vUv - uStep * 3.2307692308).rgb) * 0.0702702703;
    gl_FragColor = vec4(sum, 1.0);
  }
`;

const addFragment = /* glsl */ `
  uniform sampler2D tLevels[${LEVELS}];
  uniform float uWeights[${LEVELS}];
  varying vec2 vUv;
  void main() {
    vec3 sum = vec3(0.0);
    ${Array.from({ length: LEVELS }, (_, i) => `sum += uWeights[${i}] * texture2D(tLevels[${i}], vUv).rgb;`).join('\n    ')}
    // A little noise, so faint glow fades smoothly instead of in steps.
    float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) / 255.0;
    gl_FragColor = vec4(sum + dither * step(1.0 / 255.0, max(sum.r, max(sum.g, sum.b))), 1.0);
  }
`;

export function createBloom(renderer) {
  const floats = renderer.extensions.has('EXT_color_buffer_half_float') || renderer.extensions.has('EXT_color_buffer_float');
  const target = () => new THREE.WebGLRenderTarget(1, 1, { type: floats ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: false });
  const source = target();
  const across = Array.from({ length: LEVELS }, target);
  const down = Array.from({ length: LEVELS }, target);

  const blur = new THREE.ShaderMaterial({
    uniforms: { tSource: { value: null }, uStep: { value: new THREE.Vector2() } },
    vertexShader: quadVertex,
    fragmentShader: blurFragment,
    depthTest: false,
    depthWrite: false,
  });
  const add = new THREE.ShaderMaterial({
    uniforms: { tLevels: { value: down.map((t) => t.texture) }, uWeights: { value: WEIGHTS } },
    vertexShader: quadVertex,
    fragmentShader: addFragment,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const quad = new FullScreenQuad(blur);
  const size = new THREE.Vector2();
  const clearColour = new THREE.Color();

  function setSize() {
    renderer.getDrawingBufferSize(size);
    let w = Math.max(1, Math.round(size.x / 2));
    let h = Math.max(1, Math.round(size.y / 2));
    source.setSize(w, h);
    for (let i = 0; i < LEVELS; i++) {
      across[i].setSize(w, h);
      down[i].setSize(w, h);
      w = Math.max(1, Math.round(w / 2));
      h = Math.max(1, Math.round(h / 2));
    }
  }
  setSize();

  // Draw the bright things between begin and end, with the cameras on layer 1.
  function begin() {
    renderer.getClearColor(clearColour);
    renderer.setRenderTarget(source);
    renderer.setClearColor(0x000000);
    renderer.clear();
    renderer.autoClear = false;
  }

  function end() {
    let input = source;
    for (let i = 0; i < LEVELS; i++) {
      blur.uniforms.tSource.value = input.texture;
      blur.uniforms.uStep.value.set(1 / across[i].width, 0);
      renderer.setRenderTarget(across[i]);
      quad.render(renderer);
      blur.uniforms.tSource.value = across[i].texture;
      blur.uniforms.uStep.value.set(0, 1 / down[i].height);
      renderer.setRenderTarget(down[i]);
      quad.render(renderer);
      input = down[i];
    }
    renderer.setRenderTarget(null);
    quad.material = add;
    quad.render(renderer);
    quad.material = blur;
    renderer.setClearColor(clearColour);
    renderer.autoClear = true;
  }

  return { setSize, begin, end };
}
