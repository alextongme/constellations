import * as THREE from 'three';

// A picture as a texture, without stalling a frame.
//
// An <img> handed to WebGL is decoded on the main thread at the moment of
// upload, and all of it goes to the graphics card in one call: the station's
// five 8192-wide maps froze the screen for 1.7 s mid-flight. Here the picture
// is decoded off the main thread and sent up one band of rows a frame. The
// smaller copies (mipmaps) are made once, after the last band. Same pixels,
// same size, same storage format as three.js gives an <img>.
//
// Most pictures go through a worker (picture-worker.js), which decodes the
// picture and hands it back a band at a time as plain bytes, already turned
// over as three.js lays a picture out. Bytes cost only their own size to
// send. A decoded picture does not: Safari's engine (WebKit, every iPhone
// browser) reads all of one on every upload, however few rows are sent, so
// 8 rows of an 8192-wide map took some 30 ms, and a phone spent most of a
// flight sending maps.
//
// A picture with alpha (the rings), or any picture where there is no worker
// or it fails, goes the older way: decoded here (createImageBitmap, asked for
// nothing more: in Chrome any option, even the flip, adds a pass on the main
// thread of up to 50 ms an 8192-wide map), each band sent to a small staging
// texture (WebGL 2's UNPACK_SKIP_ROWS picks it out of the whole picture, so
// nothing is cut or copied) and then copied into place upside down by the
// graphics card (blitFramebuffer), which is the flip three.js would have
// done. The maps carry no colour profile and no alpha, so the decoder's
// defaults leave their pixels alone; a picture with alpha asks the decoder
// not to premultiply, as three.js would.
//
// The decoded copy is let go once the graphics card has it (five 8192-wide
// maps would hold some 600 MB). The file is kept, so if the browser drops the
// WebGL context the picture is decoded and sent up again when it comes back.
//
// colour: an sRGB picture (false for data such as relief or water masks).
// alpha: the picture has an alpha channel.
// channel: for a grey picture (format RedFormat), which of red, green and
// blue (0, 1, 2) to keep. Only the worker can pick one; without it a picture
// asking for green or blue does not load.
// setup(texture) sets anything else (wrapping, format) before the upload.
// Resolves with the texture once all of it is on the graphics card, or with
// null if it would not load. Its userData.modified is the file's
// Last-Modified header, if it had one.

// A band is sized to take about BAND_MS of the main thread to send. The cost
// a pixel differs by device and by kind: on a desktop (Chrome, Apple M1 Max)
// colour pictures, which go into sRGB storage, took some 7 ns a pixel and
// one-channel data some 1.2 ns; with the processor slowed four times, as a
// stand-in for a phone, data took 7 ns and colour under 1. So each band is
// timed, and the next one sized from what the last ones cost. Bands of bytes
// are timed apart from bands of a decoded picture.
const BAND_MS = 6;
const nsPerPixel = { colour: 7, data: 1.2, colourBytes: 1.5, dataBytes: 0.5 }; // a first guess, then learned
const live = new Map(); // texture -> { blob, colour, alpha, channel }
// Each job is a picture on its way up: { texture, kind, rows (the last
// band's), done }, and either bitmap and y (the next row to send), or worker,
// width, height, next (the next row to ask for), sent (rows sent so far) and
// bands (those come back from the worker, not yet sent).
const queue = [];
let watching = null;
const workers = typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined';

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
  if (job.worker) job.worker.terminate();
  else job.bitmap.close();
  const at = queue.indexOf(job);
  if (at >= 0) queue.splice(at, 1);
  job.done();
}

// How many rows the next band should be: about BAND_MS, at most double the
// last band (a cheap reading may be the graphics process still busy), and
// never more than the staging texture holds.
function bandRows(job, width, left) {
  const want = Math.max(8, Math.round((BAND_MS * 1e6) / nsPerPixel[job.kind] / width));
  return Math.min(left, want, STAGE_ROWS, job.rows * 2 || want);
}

// A call can return before the work is done (the graphics process queues
// it), so a reading near zero is not believed outright.
function learn(kind, start, pixels) {
  const took = ((performance.now() - start) * 1e6) / pixels;
  nsPerPixel[kind] = Math.max(0.3, 0.5 * nsPerPixel[kind] + 0.5 * took);
}

// One band a frame, from the first picture that has one ready. The decoded
// picture's first row is its top, which three.js puts at the texture's last
// row: the band of rows y.. goes to the rows that end at height - y, turned
// over.
function pump(renderer) {
  const gl = renderer.getContext();
  if (gl.isContextLost() || !queue.length) return;
  const handle = (job) => renderer.properties.get(job.texture).__webglTexture;
  for (const job of [...queue]) if (!handle(job)) finish(job); // disposed before it was all sent
  const job = queue.find((j) => !j.worker || j.bands.length);
  if (job) (job.worker ? sendBytes : sendRows)(renderer, gl, job, handle(job));
  if (queue.length) requestAnimationFrame(() => pump(renderer));
  else dropStages(gl);
}

// three.js leaves its own flip and premultiply switched on. Chrome ignores
// them for a decoded picture; WebKit (Safari, every iPhone browser) obeys
// them, so each band came from the far end of the picture, upside down.
function plainUnpack(gl) {
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
}

// A band of bytes from the worker, already turned over: straight into place.
function sendBytes(renderer, gl, job, handle) {
  const { width, height } = job;
  const { y, rows, bytes } = job.bands.shift();
  const [, format] = storage(gl, job.texture);
  renderer.state.bindTexture(gl.TEXTURE_2D, handle);
  plainUnpack(gl);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); // grey rows are any number of bytes long
  gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
  gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
  gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
  const start = performance.now();
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, height - y - rows, width, rows, format, gl.UNSIGNED_BYTE, bytes);
  learn(job.kind, start, width * rows);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  job.sent += rows;
  if (job.sent >= height) {
    gl.generateMipmap(gl.TEXTURE_2D);
    finish(job);
  } else ask(job);
}

// A band of a decoded picture: to the staging texture, then copied into place.
function sendRows(renderer, gl, job, handle) {
  const { bitmap, y, kind } = job;
  const { width, height } = bitmap;
  const rows = bandRows(job, width, height - y);
  job.rows = rows;
  const [internal, format] = storage(gl, job.texture);
  const st = stage(gl, internal, width);
  const { state } = renderer;
  state.bindTexture(gl.TEXTURE_2D, st.texture);
  const start = performance.now();
  plainUnpack(gl);
  gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, rows, format, gl.UNSIGNED_BYTE, bitmap);
  gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
  learn(kind, start, width * rows);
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

// Asks the worker for the next band, sized from what the last ones cost, so
// it is cut while the frame before sends. At most two bands wait.
function ask(job) {
  if (job.asking || job.next >= job.height || job.bands.length > 1) return;
  const rows = bandRows(job, job.width, job.height - job.next);
  job.rows = rows;
  job.asking = true;
  job.worker.postMessage({ y: job.next, rows });
  job.next += rows;
}

function prepare(renderer, texture, width, height) {
  texture.image = { width, height };
  texture.source.dataReady = false;
  texture.needsUpdate = true;
  renderer.initTexture(texture);
}

function enqueue(renderer, job) {
  queue.push(job);
  if (queue.length === 1) requestAnimationFrame(() => pump(renderer));
}

// three.js sizes the storage (its own format, sRGB or not), and sends nothing
// itself: dataReady false. Then the bands follow, one a frame.
function send(renderer, texture, bitmap, colour) {
  prepare(renderer, texture, bitmap.width, bitmap.height);
  return new Promise((done) => enqueue(renderer, { texture, bitmap, kind: colour ? 'colour' : 'data', y: 0, rows: 0, done }));
}

// The same through the worker. Rejects if the worker fails, at any point:
// the picture is then sent the older way, from the start.
function sendThroughWorker(renderer, texture, blob, colour, channel, still) {
  return new Promise((done, fail) => {
    const worker = new Worker(new URL('./picture-worker.js', import.meta.url), { type: 'module' });
    const job = { texture, worker, kind: colour ? 'colourBytes' : 'dataBytes', rows: 0, done, width: 0, height: 0, next: 0, sent: 0, bands: [], asking: false };
    const failed = () => {
      worker.terminate();
      const at = queue.indexOf(job);
      if (at >= 0) queue.splice(at, 1);
      fail();
    };
    worker.onerror = failed;
    worker.onmessage = ({ data }) => {
      if (data.error) return failed();
      if (data.bytes) {
        job.asking = false;
        job.bands.push(data);
        return ask(job);
      }
      if (!still()) return finish(job); // dropped while it was decoded
      job.width = data.width;
      job.height = data.height;
      prepare(renderer, texture, data.width, data.height);
      enqueue(renderer, job);
      ask(job);
    };
    worker.postMessage({ blob, grey: texture.format === THREE.RedFormat, channel });
  });
}

// Sends a picture's file up to its texture, through the worker if it can.
// still() says whether the texture is still wanted once it is decoded.
function upload(renderer, texture, blob, colour, alpha, channel, still = () => true) {
  const decoded = () => decode(blob, colour, alpha).then((bitmap) => (still() ? send(renderer, texture, bitmap, colour) : bitmap.close()));
  if (channel) return workers ? sendThroughWorker(renderer, texture, blob, colour, channel, still) : Promise.reject(new Error('no worker'));
  if (alpha || !workers) return decoded();
  return sendThroughWorker(renderer, texture, blob, colour, 0, still).catch(decoded);
}

function watch(renderer) {
  if (watching === renderer) return;
  watching = renderer;
  renderer.domElement.addEventListener('webglcontextlost', () => {
    while (queue.length) finish(queue[0]); // the restore sends them again
    dropStages(renderer.getContext());
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    for (const [texture, { blob, colour, alpha, channel }] of live) {
      upload(renderer, texture, blob, colour, alpha, channel, () => live.has(texture)).catch(() => {});
    }
  });
}

export function loadPicture(renderer, url, { colour = true, alpha = false, channel = 0, setup } = {}) {
  watch(renderer);
  let modified = null;
  return fetch(url)
    .then((answer) => {
      if (!answer.ok) throw new Error(`${url} ${answer.status}`);
      modified = answer.headers.get('last-modified');
      return answer.blob();
    })
    .then(async (blob) => {
      const texture = new THREE.Texture();
      texture.userData.modified = modified;
      if (colour) texture.colorSpace = THREE.SRGBColorSpace;
      if (setup) setup(texture);
      await upload(renderer, texture, blob, colour, alpha, channel);
      live.set(texture, { blob, colour, alpha, channel });
      texture.addEventListener('dispose', () => live.delete(texture));
      return texture;
    })
    .catch(() => null);
}
