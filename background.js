// Service worker. Two jobs: pick a colour from the page, and read the page's palette.
//
// WHY NOT THE EyeDropper API
//
// Chrome ships `new EyeDropper().open()`, and it looks like the obvious answer. It is not.
// Called from a popup, Chrome closes the popup to show the eyedropper, which aborts the very
// promise you were awaiting. Injected into the page, it needs transient user activation that a
// programmatic injection does not carry. And it gives no magnifier, so on a photo or a gradient
// you are picking a pixel you cannot actually see.
//
// So: capture the visible tab, hand the bitmap to an overlay in the page, and let the user pick
// a pixel from a magnified view. Same permissions as a screenshot (activeTab + scripting, and
// NOT <all_urls>), it works on every page, and the same capture gives us the whole page's
// palette for free, which is the thing the native API cannot do at all.

const PICK = 'cleanor-pick-colour';
const PALETTE = 'cleanor-page-palette';
const SITE = 'https://cleanor.app';

function siteUrl(path, medium) {
  const u = new URL(path, SITE);
  u.searchParams.set('utm_source', 'chrome_extension');
  u.searchParams.set('utm_medium', medium);
  u.searchParams.set('utm_campaign', 'cleanor_color_picker');
  u.searchParams.set('utm_content', chrome.runtime.getManifest().version);
  return u.href;
}

function buildMenu() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: PICK, title: 'Pick a colour from this page', contexts: ['page'] });
    chrome.contextMenus.create({ id: PALETTE, title: "Get this page's palette", contexts: ['page'] });
  });
}

chrome.runtime.onInstalled.addListener((details) => {
  buildMenu();
  if (details.reason === 'install') {
    chrome.tabs.create({ url: siteUrl('/chrome/color-picker', 'onboarding') });
  }
});
chrome.runtime.onStartup.addListener(buildMenu);
chrome.runtime.setUninstallURL(
  siteUrl(`/uninstall?ext=color-picker&v=${chrome.runtime.getManifest().version}`, 'uninstall'),
);

const exec = (tabId, func, args) =>
  chrome.scripting.executeScript(args ? { target: { tabId }, func, args } : { target: { tabId }, func });

async function captureTab(windowId) {
  // captureVisibleTab is rate-limited, and a user who clicks the toolbar twice will hit it.
  for (let i = 0; i < 6; i++) {
    try {
      return await chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
    } catch (e) {
      if (/MAX_CAPTURE/i.test(e.message || '')) {
        await new Promise((r) => setTimeout(r, 500));
        continue;
      }
      throw e;
    }
  }
  throw new Error('capture failed');
}

// ---- the picker overlay (runs in the page, must be self-contained) -----------

function pickerInPage(dataUrl, dpr) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);

      const ov = document.createElement('div');
      ov.style.cssText =
        'position:fixed;inset:0;z-index:2147483647;cursor:none;background:rgba(10,15,30,.04)';

      // The magnifier. A colour picker without one is a colour guesser: on a photo or a
      // gradient you cannot see the pixel you are about to take.
      const LOUPE = 132;
      const ZOOM = 8;
      const loupe = document.createElement('canvas');
      loupe.width = LOUPE;
      loupe.height = LOUPE;
      loupe.style.cssText =
        'position:fixed;width:132px;height:132px;border-radius:50%;pointer-events:none;' +
        'box-shadow:0 10px 34px rgba(10,20,50,.35),0 0 0 3px #fff,0 0 0 4px rgba(20,30,70,.18);' +
        'image-rendering:pixelated;';
      const chip = document.createElement('div');
      chip.style.cssText =
        'position:fixed;pointer-events:none;padding:7px 11px;border-radius:9px;' +
        'font:700 13px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;color:#fff;' +
        'background:#141a2b;box-shadow:0 6px 20px rgba(10,20,50,.3);letter-spacing:.04em;';

      ov.appendChild(loupe);
      ov.appendChild(chip);
      document.documentElement.appendChild(ov);

      const lctx = loupe.getContext('2d');
      lctx.imageSmoothingEnabled = false;

      let hex = '#000000';

      const at = (cx, cy) => {
        const x = Math.max(0, Math.min(canvas.width - 1, Math.round(cx * dpr)));
        const y = Math.max(0, Math.min(canvas.height - 1, Math.round(cy * dpr)));
        const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
        return { r, g, b, x, y };
      };

      const draw = (e) => {
        const { r, g, b, x, y } = at(e.clientX, e.clientY);
        hex = '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');

        const src = LOUPE / ZOOM;
        lctx.clearRect(0, 0, LOUPE, LOUPE);
        lctx.drawImage(canvas, x - src / 2, y - src / 2, src, src, 0, 0, LOUPE, LOUPE);
        // Crosshair on the exact pixel being taken.
        lctx.strokeStyle = 'rgba(255,255,255,.9)';
        lctx.lineWidth = 1;
        lctx.strokeRect(LOUPE / 2 - ZOOM / 2, LOUPE / 2 - ZOOM / 2, ZOOM, ZOOM);
        lctx.strokeStyle = 'rgba(0,0,0,.55)';
        lctx.strokeRect(LOUPE / 2 - ZOOM / 2 - 1, LOUPE / 2 - ZOOM / 2 - 1, ZOOM + 2, ZOOM + 2);

        loupe.style.left = e.clientX - LOUPE / 2 + 'px';
        loupe.style.top = e.clientY - LOUPE / 2 - 18 + 'px';
        chip.textContent = hex.toUpperCase();
        chip.style.background = hex;
        // Black text on a light colour, white on a dark one. Relative luminance, not a guess.
        const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        chip.style.color = lum > 0.55 ? '#141a2b' : '#fff';
        chip.style.left = e.clientX + 22 + 'px';
        chip.style.top = e.clientY + 20 + 'px';
      };

      const done = (value) => {
        ov.remove();
        window.removeEventListener('keydown', onKey, true);
        resolve(value);
      };
      const onKey = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          done(null);
        }
      };

      ov.addEventListener('mousemove', draw);
      ov.addEventListener('click', (e) => {
        draw(e);
        done(hex);
      });
      window.addEventListener('keydown', onKey, true);
    };
    img.src = dataUrl;
  });
}

// ---- the page palette (also runs in the page) --------------------------------

function paletteInPage(dataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const W = 160;
      const H = Math.max(1, Math.round((img.height / img.width) * W));
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, W, H);
      const { data } = ctx.getImageData(0, 0, W, H);

      // Bucket into a coarse cube and count. A full k-means would be prettier and would also
      // take a second on a big page; the eye cannot tell the difference between the two here.
      const bins = new Map();
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
        const e = bins.get(key) || { n: 0, r: 0, g: 0, b: 0 };
        e.n++;
        e.r += r;
        e.g += g;
        e.b += b;
        bins.set(key, e);
      }
      const top = [...bins.values()]
        .sort((a, b) => b.n - a.n)
        .slice(0, 8)
        .map((e) => {
          const r = Math.round(e.r / e.n);
          const g = Math.round(e.g / e.n);
          const b = Math.round(e.b / e.n);
          return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
        });
      resolve(top);
    };
    img.src = dataUrl;
  });
}

// ---- history ------------------------------------------------------------------

async function remember(hex) {
  const o = await chrome.storage.local.get('cleanor.colours');
  const list = (o['cleanor.colours'] || []).filter((c) => c !== hex);
  list.unshift(hex);
  await chrome.storage.local.set({ 'cleanor.colours': list.slice(0, 24) });
}

async function flash(text) {
  try {
    chrome.action.setBadgeBackgroundColor({ color: '#4576fd' });
    chrome.action.setBadgeText({ text });
    setTimeout(() => chrome.action.setBadgeText({ text: '' }), 3000);
  } catch {}
}

// ---- the two jobs ---------------------------------------------------------------

async function pickColour(tab) {
  const dataUrl = await captureTab(tab.windowId);
  const [{ result: dpr }] = await exec(tab.id, () => window.devicePixelRatio || 1);
  const [{ result: hex }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: pickerInPage,
    args: [dataUrl, dpr],
  });
  if (!hex) return null;
  await remember(hex);
  flash('✓');
  return hex;
}

async function pagePalette(tab) {
  const dataUrl = await captureTab(tab.windowId);
  const [{ result: colours }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: paletteInPage,
    args: [dataUrl],
  });
  if (colours?.length) {
    await chrome.storage.local.set({ 'cleanor.palette': colours });
    flash(String(colours.length));
  }
  return colours;
}

// ---- dispatch ---------------------------------------------------------------------

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab?.id) return;
  try {
    if (String(info.menuItemId) === PICK) await pickColour(tab);
    else if (String(info.menuItemId) === PALETTE) await pagePalette(tab);
  } catch {}
});

chrome.commands.onCommand.addListener(async (cmd) => {
  if (cmd !== 'pick-color') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) {
    try {
      await pickColour(tab);
    } catch {}
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type !== 'cleanor-colour') return;
  (async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return sendResponse(null);
    try {
      sendResponse(msg.action === 'palette' ? await pagePalette(tab) : await pickColour(tab));
    } catch {
      sendResponse(null);
    }
  })();
  return true; // keep the message channel open for the async reply
});
