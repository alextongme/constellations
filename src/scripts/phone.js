// A phone or tablet: no mouse or trackpad, only a finger. Phones get lighter
// maps and no NASA tiles, so flying stays smooth: smaller files, half the
// relief and horizons (scripts/phone-maps.py), and no sharper brightness map
// for the Moon. The site is at its best on a computer.
export const PHONE = typeof window !== 'undefined' && !window.matchMedia('(pointer: fine)').matches;

// The phone's copy of a shipped map, if it has one: earth.webp -> earth-phone.webp.
export const phoneFile = (file) => (PHONE ? file.replace(/\.webp$/, '-phone.webp') : file);
