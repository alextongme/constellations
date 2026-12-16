import * as THREE from 'three';

// A picture as a texture, without stalling a frame.
//
// An <img> handed to WebGL is decoded on the main thread at the moment of
// upload, and all of it goes to the graphics card in one call: the station's
// five 8192-wide maps froze the screen for 1.7 s mid-flight. Here the picture
// is decoded off the main thread (createImageBitmap, asked for nothing more:
// in Chrome any option, even the flip, adds a pass on the main thread of up
// to 50 ms an 8192-wide map), then sent up one band of rows a frame. Each band
// goes to a small staging texture (WebGL 2's UNPACK_SKIP_ROWS picks it out of
// the whole picture, so nothing is cut or copied) and is then copied into
// place upside down by the graphics card (blitFramebuffer), which is the flip
// three.js would have done. The smaller copies (mipmaps) are made once, after
// the last band. Same pixels, same size, same storage format as three.js
// gives an <img>. The maps carry no colour profile and no alpha, so the
// decoder's defaults leave their pixels alone; a picture with alpha (the
// rings) asks the decoder not to premultiply, as three.js would.
//
// The decoded copy is let go once the graphics card has it (five 8192-wide
// maps would hold some 600 MB). The file is kept, so if the browser drops the
// WebGL context the picture is decoded and sent up again when it comes back.
//
// colour: an sRGB picture (false for data such as relief or water masks).
// alpha: the picture has an alpha channel.
// setup(texture) sets anything else (wrapping, format) before the upload.
// Resolves with the texture once all of it is on the graphics card, or with
// null if it would not load.

// A band is sized to take about BAND_MS of the main thread to send. The cost
// a pixel differs by device and by kind: on a desktop (Chrome, Apple M1 Max)
// colour pictures, which go into sRGB storage, took some 7 ns a pixel and
// one-channel data some 1.2 ns; with the processor slowed four times, as a
// stand-in for a phone, data took 7 ns and colour under 1. So each band is
// timed, and the next one sized from what the last ones cost.
const BAND_MS = 6;
const nsPerPixel = { colour: 7, data: 1.2 }; // a first guess, then learned
const live = new Map(); // texture -> { blob, colour, alpha }
const queue = []; // { texture, bitmap, kind, y, rows (the last band's), done }
let watching = null;

function decode(blob, colour, alpha) {
  if (!alpha) return createImageBitmap(blob);
  return createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: colour ? 'default' : 'none' });
}

// The storage three.js gives each kind, which the staging texture must match
// for the copy to be exact.
function storage(gl, texture) {
  if (texture.format === THREE.RedFormat) return [gl.R8, gl.RED];
  return [texture.colorSpace === THREE.SRGBColorSpace ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA];
}

// Staging textures and the two framebuffers the copy reads and writes, kept
// while there is anything to send.
const STAGE_ROWS = 512;
let stages = new Map(); // `${internal} ${width}` -> { texture, read }
let draw = null;
function stage(gl, internal, width) {
  const key = `${internal} ${width}`;
  let st = stages.get(key);
  if (!st) {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, internal, width, STAGE_ROWS);
    const read = gl.createFramebuffer();
    st = { texture, read, bound: false };
    stages.set(key, st);
  }
  return st;
}
function dropStages(gl) {
  if (!gl.isContextLost()) {
    for (const { texture, read } of stages.values()) {
      gl.deleteTexture(texture);
      gl.deleteFramebuffer(read);
    }
    if (draw) gl.deleteFramebuffer(draw);
  }
  stages = new Map();
  draw = null;
}

function finish(job) {
  job.bitmap.close();
  queue.shift();
  job.done();
}

// One band a frame. The decoded picture's first row is its top, which
// three.js puts at the texture's last row: the band of rows y.. goes to the
// rows that end at height - y, turned over.
function pump(renderer) {
  const gl = renderer.getContext();
  if (gl.isContextLost() || !queue.length) return;
  const job = queue[0];
  const handle = renderer.properties.get(job.texture).__webglTexture;
  if (!handle) finish(job); // disposed before it was all sent
  else {
    const { bitmap, y, kind } = job;
    const { width, height } = bitmap;
    const want = Math.max(8, Math.round((BAND_MS * 1e6) / nsPerPixel[kind] / width));
    const rows = Math.min(height - y, want, STAGE_ROWS, job.rows * 2 || want); // at most double the last band
    job.rows = rows;
    const [internal, format] = storage(gl, job.texture);
    const st = stage(gl, internal, width);
    const { state } = renderer;
    state.bindTexture(gl.TEXTURE_2D, st.texture);
    const start = performance.now();
    // three.js leaves its own flip and premultiply switched on. Chrome ignores
    // them for a decoded picture; WebKit (Safari, every iPhone browser) obeys
    // them, so each band came from the far end of the picture, upside down.
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, rows, format, gl.UNSIGNED_BYTE, bitmap);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    const took = ((performance.now() - start) * 1e6) / (width * rows);
    // A call can return before the work is done (the graphics process queues
    // it), so a reading near zero is not believed outright.
    nsPerPixel[kind] = Math.max(0.3, 0.5 * nsPerPixel[kind] + 0.5 * took);
    if (!draw) draw = gl.createFramebuffer();
    state.bindFramebuffer(gl.READ_FRAMEBUFFER, st.read);
    if (!st.bound) {
      gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, st.texture, 0);
      st.bound = true;
    }
    state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, draw);
    gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, handle, 0);
    gl.blitFramebuffer(0, 0, width, rows, 0, height - y, width, height - y - rows, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
    state.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    job.y += rows;
    if (job.y >= height) {
      state.bindTexture(gl.TEXTURE_2D, handle);
      gl.generateMipmap(gl.TEXTURE_2D);
      finish(job);
    }
  }
  if (queue.length) requestAnimationFrame(() => pump(renderer));
  else dropStages(gl);
}

// three.js sizes the storage (its own format, sRGB or not), and sends nothing
// itself: dataReady false. Then the bands follow, one a frame.
function send(renderer, texture, bitmap, colour) {
  texture.image = { width: bitmap.width, height: bitmap.height };
  texture.source.dataReady = false;
  texture.needsUpdate = true;
  renderer.initTexture(texture);
  return new Promise((done) => {
    queue.push({ texture, bitmap, kind: colour ? 'colour' : 'data', y: 0, rows: 0, done });
    if (queue.length === 1) requestAnimationFrame(() => pump(renderer));
  });
}

function watch(renderer) {
  if (watching === renderer) return;
  watching = renderer;
  renderer.domElement.addEventListener('webglcontextlost', () => {
    while (queue.length) finish(queue[0]); // the restore sends them again
    dropStages(renderer.getContext());
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    for (const [texture, { blob, colour, alpha }] of live) {
      decode(blob, colour, alpha).then((bitmap) => (live.has(texture) ? send(renderer, texture, bitmap, colour) : bitmap.close()), () => {});
    }
  });
}

export function loadPicture(renderer, url, { colour = true, alpha = false, setup } = {}) {
  watch(renderer);
  let file;
  return fetch(url)
    .then((answer) => {
      if (!answer.ok) throw new Error(`${url} ${answer.status}`);
      return answer.blob();
    })
    .then((blob) => {
      file = blob;
      return decode(blob, colour, alpha);
    })
    .then(async (bitmap) => {
      const texture = new THREE.Texture();
      if (colour) texture.colorSpace = THREE.SRGBColorSpace;
      if (setup) setup(texture);
      await send(renderer, texture, bitmap, colour);
      live.set(texture, { blob: file, colour, alpha });
      texture.addEventListener('dispose', () => live.delete(texture));
      return texture;
    })
    .catch(() => null);
}
