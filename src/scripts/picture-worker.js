// Decodes one picture and hands it back a band of rows at a time, as plain
// bytes (picture.js asks for each band). Each band comes turned over, its
// last row first, as three.js lays a picture out in a texture; grey data
// comes as one byte a pixel (the red of each, or the channel asked for),
// colour as four.
//
// Why bytes: Safari's engine (WebKit, every iPhone browser) reads the whole
// decoded picture on every upload of one, however few rows are sent. A band
// of 8 rows of an 8192-wide map took about 30 ms, as long as all of it. Bytes
// cost only their own size to send. The cutting happens here, off the page's
// thread, in a small canvas a band tall.
let bitmap = null;
let grey = false;
let channel = 0;
let ctx = null;

self.onmessage = async ({ data }) => {
  if (data.blob) {
    try {
      bitmap = await createImageBitmap(data.blob); // as picture.js decodes it: no options
      grey = data.grey;
      channel = data.channel || 0;
      self.postMessage({ width: bitmap.width, height: bitmap.height });
    } catch (error) {
      self.postMessage({ error: String(error) });
    }
    return;
  }
  const { y, rows } = data;
  try {
    const { width } = bitmap;
    if (!ctx || ctx.canvas.height < rows) ctx = new OffscreenCanvas(width, rows).getContext('2d', { willReadFrequently: true });
    ctx.clearRect(0, 0, width, rows);
    ctx.drawImage(bitmap, 0, y, width, rows, 0, 0, width, rows);
    const px = ctx.getImageData(0, 0, width, rows).data;
    const size = grey ? 1 : 4;
    const bytes = new Uint8Array(width * rows * size);
    for (let r = 0; r < rows; r++) {
      const from = (rows - 1 - r) * width * 4;
      const to = r * width * size;
      if (grey) for (let x = 0; x < width; x++) bytes[to + x] = px[from + x * 4 + channel];
      else bytes.set(px.subarray(from, from + width * 4), to);
    }
    self.postMessage({ y, rows, bytes }, [bytes.buffer]);
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
