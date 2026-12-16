# Research: rendering technology status (2026-12-15)

What the browser and three.js can do today, checked against primary sources. It is research, not a decision. The order of work is in [README.md](README.md).

**Baseline.** Latest three.js is **r187** (npm 0.187.0, 2026-10-30); the app is on r170. three.js facts come from the r187 npm tarball, GitHub release notes and the r187 manual. Browser versions come from MDN browser-compat-data 8.1.13 (2026-12-10); current Chrome 159, Safari 27.2, Firefox 162. Version order below is Chrome / Safari macOS / Safari iOS / Firefox. web3dsurvey figures are measured survey data, not a spec source. Anything not confirmed from a primary source is marked UNVERIFIED.

## 1. HDR canvas output

- **WebGPU** `context.configure({format:'rgba16float', toneMapping:{mode:'extended'}})`: Chrome 129 desktop and Android, unflagged; Firefox no. **Safari is CONFLICTING**: Apple's Safari 26.0 notes say "Added HDR support in WebGPU Canvas", MDN lists Safari and iOS as unsupported, and WebKit bug 272702 has an Aug 2025 report of macOS not displaying extended range. Test on device.
- **WebGL** `gl.drawingBufferStorage(gl.RGBA16F,w,h)`: Chrome 122 only. `drawingBufferToneMapping`: chromestatus "Proposed", no milestone, absent from MDN, so shipped nowhere. No unflagged WebGL HDR display path exists.
- `rec2100-pq/hlg`: not shipped. `srgb-linear` / `display-p3-linear`: Safari 27.0; Chrome milestone 155 on chromestatus, shipping state UNVERIFIED.
- CSS `dynamic-range-limit`: 136 / 26 (macOS 26+) / 26 / no. Safari supports only `standard` and `no-limit`.
- `(dynamic-range: high)`: 98 / 13.1 / 13.4 / 100.
- **three**: WebGPURenderer HDR since r180 (#29573): `new WebGPURenderer({outputType: HalfFloatType})`, `ColorManagement.define({[ExtendedSRGBColorSpace]: ExtendedSRGBColorSpaceImpl})` from `three/addons/math/ColorSpaces.js`, `renderer.outputColorSpace = ExtendedSRGBColorSpace`; example `webgpu_hdr`. WebGLRenderer r187 has no HDR display output; `outputBufferType: HalfFloatType` + `setEffects()` (r182) is an internal buffer only.
- Risk: HDR needs the WebGPU renderer.
- Sources: https://chromestatus.com/feature/5424242161221632 · https://developer.apple.com/documentation/safari-release-notes/safari-26-release-notes · https://bugs.webkit.org/show_bug.cgi?id=272702

## 2. Wide gamut

- `gl.drawingBufferColorSpace='display-p3'`: 104 / 16.4 / 16.4 / 132. `unpackColorSpace`: Chrome 104, Firefox 132, Safari no.
- three: Display P3 since r157; since r170 `ColorManagement.define({[DisplayP3ColorSpace]: DisplayP3ColorSpaceImpl})`, then `renderer.outputColorSpace = DisplayP3ColorSpace`.
- Risk: the manual says `ShaderMaterial`/`RawShaderMaterial` "have to implement their own output color space conversion", so the app's custom shaders and bloom pass must convert themselves.
- Source: https://github.com/mrdoob/three.js/blob/r187/examples/jsm/math/ColorSpaces.js

## 3. WebGPURenderer + TSL

- r187 manual: WebGPURenderer "is still in an experimental state"; WebGLRenderer is "the recommended choice for pure WebGL 2 applications", with "no plans to add larger new features".
- Automatic WebGL2 fallback; `forceWebGL: true`; `import * as THREE from 'three/webgpu'`, `'three/tsl'`; `await renderer.init()`.
- `ShaderMaterial`, `RawShaderMaterial`, `onBeforeCompile`, `EffectComposer`: "not supported", "must be ported to node materials and TSL". Post-processing is `RenderPipeline` (renamed from `PostProcessing`, r183). `wgslFn`/`glslFn` exist; whether `glslFn` works on the WebGPU backend is UNVERIFIED. Addon `transpiler/` has a GLSL decoder with TSL and WGSL encoders.
- Reverse route: WebGLRenderer NodeMaterial compatibility layer (r184, `renderer.setNodesHandler`, `WebGLNodesHandler`); no MRT, no WebGPU post stack.
- Points: WebGPU point primitives are 1 px. Sized points are `new THREE.Sprite(new PointsNodeMaterial({positionNode: instancedBufferAttribute(...)}))` with `sizeNode`.
- WebGPU: Chrome 113 (Windows/macOS/ChromeOS), 121 Android, 144 Linux; Safari and iOS 26; Firefox 141 Windows, 145/147 Apple-silicon macOS, none on Linux, Intel Mac or Android. web3dsurvey: 82% overall, iOS 86%.
- Source: https://github.com/mrdoob/three.js/blob/r187/manual/pages/webgpurenderer.html

## 4. KTX2 / Basis compressed textures

- `KTX2Loader`: `.setTranscoderPath()`, `.detectSupport(renderer)`, `.load()`. The transcoder ships in npm at `three/examples/jsm/libs/basis/basis_transcoder.{js,wasm}` (527 KB wasm); copy it to the public folder.
- Loader target priority: UASTC goes to ASTC 4x4, then BC7, then ETC2; ETC1S goes to ETC2, ETC1, BC7, then BC1/3.
- WebGL2 support (web3dsurvey):

| Format | iOS | Android | macOS | Windows |
|---|---|---|---|---|
| ASTC | 99.8% | 99.8% | 94% | 3% |
| BC7 (BPTC) | 57% | 24% | 86% | 99.7% |
| ETC2 | 99.9% | 99.9% | 90% | 3% |

- WebGPU: `texture-compression-astc` and `-etc2` in Safari 26; `-bc` Chrome only.
- Memory: RGBA8 is 32 bpp; ASTC 4x4, BC7 and ETC2-RGBA are 8 bpp (4:1); BC1 and ETC2-RGB are 4 bpp (8:1); BC4 and EAC-R11 are 4 bpp against R8's 8. By arithmetic, 8192×4096 with mips is about 179 MB, falling to about 45 MB or 22 MB.
- `MAX_TEXTURE_SIZE` (web3dsurvey): iOS ≥8192 100%, ≥16384 96%; Android ≥8192 78%, ≥16384 3%. iPhone tab memory limits: UNVERIFIED.
- Single-channel: yes. KTX2Loader reads non-Basis KTX2 with `VK_FORMAT_BC4/BC5` (r180) and `EAC_R11/R11G11` (r182). Needs `EXT_texture_compression_rgtc` (93 / 14.1 / 18.5 / 65) or `WEBGL_compressed_texture_etc`. The Basis transcode path has no BC4/R11 target, so ship two files.
- Tools: KTX-Software `ktx create` (replaces `toktx`; latest v4.4.2), Apache-2.0 with mixed files in LICENSE.md. `basisu` is Apache-2.0 (tag v2_50). Whether three's bundled transcoder handles Basis 2.x codecs is UNVERIFIED.
- Source: https://github.com/mrdoob/three.js/blob/r187/examples/jsm/loaders/KTX2Loader.js

## 5. Anti-aliasing

- MSAA: `new WebGLRenderTarget(w,h,{samples:4,type:HalfFloatType})`, `renderer.capabilities.maxSamples`, `material.alphaToCoverage`.
- WebGL addons: `FXAAPass` (r177), `SMAAPass`, `SSAARenderPass`, `TAARenderPass` (accumulates only when static).
- WebGPU/TSL only: `TRAANode` (rewritten r179; needs depth and velocity; "MSAA must be disabled"), `TAAUNode` (r184), `FXAANode`, `SMAANode`, `SSAAPassNode`, `FSR1Node`.
- gl.POINTS behaviour under MSAA or temporal AA: UNVERIFIED.
- Source: https://github.com/mrdoob/three.js/tree/r187/examples/jsm/tsl/display

## 6. Tone mapping

- `renderer.toneMapping`: `NoToneMapping`, `LinearToneMapping`, `ReinhardToneMapping`, `CineonToneMapping`, `ACESFilmicToneMapping`, `AgXToneMapping` (r160), `NeutralToneMapping` (r162, Khronos), `CustomToneMapping`.
- Which suits black scenes with tiny bright sources: UNVERIFIED, no primary source compares them. Try them on the real scene.
- Source: https://github.com/mrdoob/three.js/blob/r187/src/constants.js

## 7. Atmosphere and clouds

- `@takram/three-atmosphere` 0.19.1, `three-clouds` 0.7.6, `three-geospatial` 0.9.1: MIT; React peers optional; the README has a "Vanilla Three.js" section, and three's own vanilla example `webgl_loader_3dtiles` uses them.
- Their WebGL path requires pmndrs `postprocessing` (Zlib) and is "not compatible with the one in Three.js examples". Bruneton model, "effectively limited to Earth's atmosphere", ECEF frame fixed.
- WebGPU/TSL: atmosphere done (`@takram/three-atmosphere/webgpu`, Hillaire multiple-scattering LUT in 0.19.0, `StarsNode`); clouds work in progress, GLSL only.
- Cloud cost (their table, v0.0.1): iPhone 13 36–53 fps at Low preset with temporal upscaling, 780×1326.
- Bruneton reference code: BSD-3. Hillaire: `JolifantoBambla/webgpu-sky-atmosphere`, MIT, WebGPU-only, not three. No standalone three Hillaire port found (absence UNVERIFIED).
- Source: https://github.com/takram-design-engineering/three-geospatial

## 8. Tile streaming

- `3d-tiles-renderer` 0.5.5 (2026-12-15): Apache-2.0, vanilla three, React optional. Image tiles on an ellipsoid: `GeneratedSurfacePlugin({overlay: new XYZTilesOverlay({url}), projection:'ellipsoid'})`; also `WMTSTilesOverlay`, `TMSTilesOverlay`, `WMSTilesOverlay`, `WMTSCapabilitiesLoader`.
- Risk: 0.x API churn; three's example pins 0.4.27.
- Lighter: `geo-three` (MIT, `MapView`); spherical mode UNVERIFIED. No maintained clipmap library found (UNVERIFIED).
- Source: https://github.com/NASA-AMMOS/3DTilesRendererJS/blob/master/src/three/plugins/API.md

## 9. WebXR and orientation

- `navigator.xr.requestSession()`: Chrome Android 79, with `immersive-ar` needing an ARCore device. Quest Browser supports `immersive-vr` and `immersive-ar`. visionOS Safari has `immersive-vr` since 18.0; `immersive-ar` appears in no Safari notes through 27.2. iOS Safari, macOS Safari and Firefox: no WebXR.
- `DeviceOrientationEvent.requestPermission()`: iOS 13 per Apple's notes (MDN says 14.5); Chrome 152. User-gesture and HTTPS requirements: UNVERIFIED. iOS lacks `absolute` and `deviceorientationabsolute`; `webkitCompassHeading`: UNVERIFIED.
- Source: https://developer.mozilla.org/en-US/docs/Web/API/XRSystem#browser_compatibility

## 10. UI polish

- `document.startViewTransition()`: 111 / 18 / 18 / 144. `@view-transition`: 126 / 18.2 / 18.2 / 162.
- `@starting-style`: 117 / 17.5 / 17.5 / 129. Discrete `display` transitions: 117 / 18 / 18 / no.
- Scroll-driven `animation-timeline`: 115 / 26 / 26 / 159.
- Source: https://github.com/mdn/browser-compat-data

## 11. Also relevant

- Reversed-Z: WebGLRenderer `reversedDepthBuffer: true` (r169+, needs `EXT_clip_control`: 122 / 17.4 / 17.4 / 159). WebGPURenderer since r183. r187 ignores `logarithmicDepthBuffer` when reversed is on.
- WebGPU-only: compute particles, `GaussianSplat` (r186), examples `webgpu_tsl_earth` and `webgpu_volume_cloud`.
- Chrome 146: WebGPU `featureLevel:'compatibility'`.
- Anisotropy: `renderer.capabilities.getMaxAnisotropy()`; extension support 99.5%.
- Migration: r181 removed WebGL1 code; r186 deprecated the CommonJS build.

## Summary

- **Safe now:** r187 upgrade (from release notes only; never tested against this app, and the 2026-12-15 audit found r170 already has everything but HDR output and the BC4/R11 texture path), MSAA half-float targets, FXAA/SMAA, AgX/Neutral, `@starting-style`, same-document view transitions.
- **Safe now with runtime detection:** KTX2 (`detectSupport`), reversed-Z (`EXT_clip_control`), Display P3 output, `dynamic-range-limit`.
- **With fallback:** WebGPURenderer (WebGL2 backend), scroll-driven animations, DeviceOrientation, WebXR VR, 3d-tiles-renderer, takram atmosphere.
- **Not yet:** WebGL HDR output, takram clouds on WebGPU, iOS WebXR, `rec2100-*`.
- **HDR:** WebGPU only; Chrome confirmed, Safari conflicting.
