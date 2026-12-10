import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Link previews (iMessage, Slack, LinkedIn) only load an og:image that is a
// full address. Vite rewrites the tag to a path under the site's base, such as
// /constellations/assets/constellations-abc123.png, so this puts the site's
// origin in front of it once the build has named the file.
export function absoluteOgImage(html, origin) {
  return html.replace(
    /(<meta property="og:image" content=")(\/[^"]+)(")/,
    (_, before, path, after) => before + origin + path + after,
  );
}

export function absoluteOgImagePlugin(origin) {
  return {
    name: 'absolute-og-image',
    apply: 'build',
    // The image's final path is only in the page once Vite has written it to
    // disk, so the page is corrected there.
    writeBundle(options) {
      const page = join(options.dir, 'index.html');
      writeFileSync(page, absoluteOgImage(readFileSync(page, 'utf8'), origin));
    },
  };
}
