// How far into a close-up the view is, 0 to 1: the sky's lines and labels
// fade out as it grows. Shared by the body close-up and the space station.
// phase: 'off', 'in', 'on' or 'out'. move: the flight under way, { start, ms }.
// from: where the fade stood when the flight out began. It is 1 from a landed
// close-up and less when a dive was turned round part-way, so the fade out
// carries on from there instead of jumping to 1.
export function closeFade(phase, move, now, from = 1) {
  if (phase === 'off') return 0;
  if (!move) return 1;
  const t = move.ms === 0 ? 1 : Math.min(1, Math.max(0, (now - move.start) / move.ms));
  return phase === 'in' ? t : from * (1 - t);
}
