// The last step of every lit shader: light in, a screen's colour out.
//
// Light is worked out on true amounts (linear light), where twice the light is
// twice the number. A screen's colours are not: they are bunched toward the
// dark, the way an eye sees (sRGB). So each shader turns its colours into
// light first (toLinear), lights them, and hands the result to finish().
//
// finish() does three things:
// - A shoulder: light past KNEE rolls off toward white instead of stopping
//   dead at it, the way film and camera sensors do. A bright highlight (a
//   star's core, the Sun's glint on the sea) turns white smoothly, and a
//   coloured one keeps its colour round its edge.
// - The sRGB curve, back to a screen's colours.
// - A fine dither: noise of under one step of the screen's 256, fixed to the
//   screen, so a faint smooth glow (the Milky Way, a night side, the air)
//   fades evenly instead of in bands. Black stays black.

// A screen's colour (sRGB) to light.
export const toLinear = /* glsl */ `
  vec3 toLinear(vec3 c) {
    c = max(c, 0.0);
    return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
  }
`;

export const finish = /* glsl */ `
  vec3 finish(vec3 c) {
    const float KNEE = 0.8;
    c = max(c, 0.0);
    c = mix(c, KNEE + (1.0 - KNEE) * (1.0 - exp((KNEE - c) / (1.0 - KNEE))), step(KNEE, c));
    c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
    // Interleaved gradient noise (Jimenez, 2014): the finest even pattern.
    float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    return c + (n - 0.5) / 255.0 * step(0.5 / 255.0, max(c.r, max(c.g, c.b)));
  }
`;
