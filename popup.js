// The popup shows what was picked and copies it. The picking itself happens in the service
// worker, because the popup closes the moment the overlay takes over the page.

const SITE = 'https://cleanor.app';

function siteUrl(path, medium) {
  const u = new URL(path, SITE);
  u.searchParams.set('utm_source', 'chrome_extension');
  u.searchParams.set('utm_medium', medium);
  u.searchParams.set('utm_campaign', 'cleanor_color_picker');
  u.searchParams.set('utm_content', chrome.runtime.getManifest().version);
  return u.href;
}

document.getElementById('site').href = siteUrl('/tools/color-contrast-checker', 'popup');

const els = {
  current: document.getElementById('current'),
  swatch: document.getElementById('swatch'),
  hex: document.getElementById('hex'),
  rgb: document.getElementById('rgb'),
  hsl: document.getElementById('hsl'),
  copied: document.getElementById('copied'),
  palette: document.getElementById('palette'),
  paletteWrap: document.getElementById('palette-wrap'),
  history: document.getElementById('history'),
  historyWrap: document.getElementById('history-wrap'),
};

const toRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** HSL, computed rather than approximated: a designer will paste this into a stylesheet. */
function toHsl(hex) {
  const [r, g, b] = toRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return [Math.round(h * 360), Math.round(s * 100), Math.round(l * 100)];
}

let current = null;

function show(hex) {
  current = hex;
  const [r, g, b] = toRgb(hex);
  const [h, s, l] = toHsl(hex);
  els.swatch.style.background = hex;
  els.hex.textContent = hex.toUpperCase();
  els.rgb.textContent = `rgb(${r}, ${g}, ${b})`;
  els.hsl.textContent = `hsl(${h}, ${s}%, ${l}%)`;
  els.current.hidden = false;
}

function chips(target, colours, wrap) {
  target.innerHTML = '';
  for (const c of colours) {
    const b = document.createElement('button');
    b.className = 'chip';
    b.style.background = c;
    b.title = c.toUpperCase();
    b.type = 'button';
    b.addEventListener('click', () => {
      show(c);
      void copy(c);
    });
    target.appendChild(b);
  }
  wrap.hidden = colours.length === 0;
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    els.copied.hidden = false;
    setTimeout(() => (els.copied.hidden = true), 1400);
  } catch {}
}

async function restore() {
  const o = await chrome.storage.local.get(['cleanor.colours', 'cleanor.palette']);
  const history = o['cleanor.colours'] || [];
  const palette = o['cleanor.palette'] || [];
  if (history[0]) show(history[0]);
  chips(els.history, history.slice(0, 16), els.historyWrap);
  chips(els.palette, palette, els.paletteWrap);
}
restore();

for (const button of document.querySelectorAll('[data-copy]')) {
  button.addEventListener('click', () => {
    if (!current) return;
    const kind = button.dataset.copy;
    const text =
      kind === 'hex' ? els.hex.textContent : kind === 'rgb' ? els.rgb.textContent : els.hsl.textContent;
    void copy(text);
  });
}

for (const button of document.querySelectorAll('[data-act]')) {
  button.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'cleanor-colour', action: button.dataset.act });
    // Close at once: the picker overlay needs the page, and the popup would be in the way of
    // the very thing the user is trying to point at.
    window.close();
  });
}
