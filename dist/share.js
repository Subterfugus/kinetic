// Shareable images (the workout card and the year in review), drawn entirely on this device: an SVG with system fonts,
// turned into a PNG on a canvas, then shared through the phone's share sheet, downloaded, or saved through Android's "Save as".
import {isNative, saveFile} from './native.js';
import {toast} from './ui.js';

export const CARD = {
  ACCENT: '#4c9aff',
  INK: '#0b111c',
  PAPER: '#f3f5f9',
  MUTED: '#9ba4b5',
  FAINT: '#8793aa',
  TILE: '#242936',
  NONE: '#485369',
  SKIN: '#333c50',
  TINT: '#b5d3ff',
  STROKE: '#141925',
  FONT: "Inter,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
};
export const cardBackdrop = `<defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#0b4aa3"/><stop offset=".4" stop-color="${CARD.INK}"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#sky)"/>`;
const hex = h => {
  h = h.replace('#', '');
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
};
export const mix = (a, b, p) => {
  const x = hex(a),
    y = hex(b);
  return (
    '#' +
    x
      .map((v, i) =>
        Math.round(v * p + y[i] * (1 - p))
          .toString(16)
          .padStart(2, '0')
      )
      .join('')
  );
};
export const xml = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'})[c]);
// Shrinks long labels (exercise names) so they fit their space.
export const fit = (text, size, width) => Math.min(size, Math.floor(width / (String(text).length * 0.56)));

// Front and back muscle figures for a card, coloured like the in-app map. '' when the anatomy artwork is not loaded.
export function figureMarkup(load, {width = 200, gap = 10} = {}) {
  if (typeof document === 'undefined') return '';
  const {ACCENT, NONE, SKIN, TINT, STROKE} = CARD,
    max = Math.max(1, ...Object.values(load)),
    vars = Object.entries(load)
      .filter(([, v]) => v > 0)
      .map(([g, v]) => `--g-${g}:${mix(ACCENT, TINT, (28 + 72 * Math.min(1, v / max)) / 100)}`)
      .join(';');
  const height = Math.round((width * 1137) / 587),
    part = (view, x) => {
      const g = document.querySelector('#kfig-' + view);
      if (!g) return '';
      return `<svg x="${x}" y="0" width="${width}" height="${height}" viewBox="0 0 587 1137" style="--fig-none:${NONE};--fig-base:${NONE};--fig-skin:${SKIN};--fig-stroke:${STROKE};${vars}">${g.outerHTML.replace(/ id="kfig-[a-z]+"/, '')}</svg>`;
    };
  const front = part('front', 0),
    back = part('back', width + gap);
  return front && back ? front + back : '';
}

async function svgToPng(svg, width = 1080, height = 1350) {
  const url = URL.createObjectURL(new Blob([svg], {type: 'image/svg+xml'}));
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise((ok, fail) => {
      img.onload = ok;
      img.onerror = () => fail(Error('The image could not be drawn.'));
      img.src = url;
    });
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    c.getContext('2d').drawImage(img, 0, 0);
    return await new Promise((ok, fail) => {
      c.toBlob(b => (b ? ok(b) : fail(Error('The image could not be encoded.'))), 'image/png');
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

const base64 = blob =>
  new Promise((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1]);
    r.onerror = () => fail(r.error);
    r.readAsDataURL(blob);
  });

// Shares or saves an SVG card as `name`.png. Android's app saves through its "Save as" picker; browsers offer the share sheet
// where it takes files (phones), else download the file.
export async function shareImage(svg, name, title, {width = 1080, height = 1350} = {}) {
  const png = await svgToPng(svg, width, height);
  if (isNative) {
    if (await saveFile(name + '.png', await base64(png), 'image/png', {base64: true})) toast('Image saved');
    return;
  }
  const file = new File([png], name + '.png', {type: 'image/png'});
  if (navigator.canShare?.({files: [file]})) {
    try {
      await navigator.share({files: [file], title});
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(png),
    a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  toast('Image downloaded');
}
