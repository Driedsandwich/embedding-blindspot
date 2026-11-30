import assert from 'node:assert/strict';

export async function inspectTargetContrast(page) {
  const target = page.locator('.target-label span');
  const foreground = await target.evaluate((node) =>
    getComputedStyle(node).color.match(/\d+/g).map(Number));
  const bounds = await page.locator('.target-label').boundingBox();
  assert(bounds, 'Expected a visible target label');
  const x = Math.floor(bounds.x);
  const y = Math.floor(bounds.y);
  const clip = {
    x, y,
    width: Math.ceil(bounds.x + bounds.width) - x,
    height: Math.ceil(bounds.y + bounds.height) - y,
  };

  async function layer(css) {
    const style = await page.addStyleTag({ content: css });
    try {
      return (await page.screenshot({ clip })).toString('base64');
    } finally {
      await style.evaluate((tag) => tag.remove());
    }
  }

  // Capture the backing with the text hidden, then remove it for the glyph mask.
  const underlay = await layer('.target-label { color: transparent !important }');
  const mask = await layer(`
    #map-drawing, .map-item:not(.target-label) { visibility: hidden }
    #map-stage { background: white }
    .target-label { color: black !important; outline: none !important }
    .target-label span { background: transparent !important }
  `);
  const sample = await page.evaluate(async ({ foreground, width, height, mask, underlay }) => {
    async function pixels(encoded) {
      const image = new Image();
      image.src = 'data:image/png;base64,' + encoded;
      await image.decode();
      const ctx = new OffscreenCanvas(width, height).getContext('2d');
      ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, width, height).data;
    }

    function luminance(rgb) {
      const [r, g, b] = Array.from(rgb, (n) => n / 255)
        .map((n) => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }

    const [glyph, background] = await Promise.all([pixels(mask), pixels(underlay)]);
    const text = luminance(foreground);
    let count = 0;
    let belowAA = 0;
    let minimum = 21;
    for (let i = 0; i < glyph.length; i += 4) {
      // Ignore light antialiasing at glyph edges.
      if (Math.max(glyph[i], glyph[i + 1], glyph[i + 2]) > 90) continue;
      count++;
      const bg = luminance(background.slice(i, i + 3));
      const ratio = (Math.max(bg, text) + 0.05) / (Math.min(bg, text) + 0.05);
      if (ratio < 4.5) belowAA++;
      minimum = Math.min(minimum, ratio);
    }
    return { count, belowAA, minimum };
  }, { foreground, width: clip.width, height: clip.height, mask, underlay });
  assert(sample.count > 0, 'No target glyph pixels found');
  return sample;
}
