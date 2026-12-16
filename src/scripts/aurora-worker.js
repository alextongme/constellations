import { AURORA_URL, auroraGrid } from './aurora-data.js';

// Fetches and reads NOAA's forecast off the main thread: the file is some
// 920 KB of text, 65,000 small arrays, too much to parse during a flight.
self.onmessage = async () => {
  try {
    const response = await fetch(AURORA_URL, { signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = auroraGrid(await response.json());
    if (!data) throw new Error('not the expected forecast');
    self.postMessage(data, [data.grid.buffer]);
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
