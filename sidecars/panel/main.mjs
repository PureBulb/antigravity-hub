import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Response, SidecarApp } from 'sidecar_sdk';

const HERE = dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = join(HERE, '..', '..');
const APP_DATA_DIR = process.env.ANTIGRAVITY_APP_DATA_DIR || join(os.homedir(), '.gemini', 'antigravity');
const BRAIN_DIR = join(APP_DATA_DIR, 'brain');

// Data Directories
const HUB_DATA_DIR = process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR
  || join(APP_DATA_DIR, 'sidecar_data', 'antigravity-hub', 'panel', 'data');
mkdirSync(HUB_DATA_DIR, { recursive: true });

// Pricing Profiles (Gemini 4 Generation & Gemini 3.8 Flash)
const PRICING_PROFILES = {
  'gemini-4-neon': {
    name: 'Gemini 4 Neon (主力编码)',
    inputPerM: 3.00,
    cachePerM: 0.15, // 95% discount on repeated context
    outputPerM: 15.00,
  },
  'gemini-4-carbon': {
    name: 'Gemini 4 Carbon (深度推理)',
    inputPerM: 2.00,
    cachePerM: 0.10,
    outputPerM: 10.00,
  },
  'gemini-4-argon': {
    name: 'Gemini 4 Argon (长程推理)',
    inputPerM: 2.00,
    cachePerM: 0.10,
    outputPerM: 10.00,
  },
  'gemini-4-hydrogen': {
    name: 'Gemini 4 Hydrogen (日常极速)',
    inputPerM: 1.50,
    cachePerM: 0.075,
    outputPerM: 7.50,
  },
  'gemini-3.8-flash': {
    name: 'Gemini 3.8 Flash (轻量极速)',
    inputPerM: 0.75,
    cachePerM: 0.075,
    outputPerM: 3.75,
  },
};
const USD_TO_CNY = 7.25;

// ==================== 1. UI ZH-CN SETTINGS & DICTIONARY ====================
const ZH_DICT_BUNDLED_FILE = join(PLUGIN_ROOT, 'dict.json');
const ZH_DICT_FALLBACK_FILE = join(os.homedir(), '.gemini', 'config', 'plugins', 'ui-zh-cn', 'dict.json');
const ZH_SETTINGS_FILE = join(APP_DATA_DIR, 'sidecar_data', 'ui-zh-cn', 'panel', 'data', 'settings.json');

function loadZhSettings() {
  const defaults = { enabled: true, debug: false, customDict: {} };
  try {
    if (existsSync(ZH_SETTINGS_FILE)) {
      return { ...defaults, ...JSON.parse(readFileSync(ZH_SETTINGS_FILE, 'utf8')) };
    }
  } catch (_) {}
  return defaults;
}

function saveZhSettings(next) {
  try {
    mkdirSync(dirname(ZH_SETTINGS_FILE), { recursive: true });
    writeFileSync(ZH_SETTINGS_FILE, JSON.stringify(next, null, 2), 'utf8');
  } catch (_) {}
  return next;
}

function loadZhDict() {
  for (const file of [ZH_DICT_BUNDLED_FILE, ZH_DICT_FALLBACK_FILE]) {
    try {
      if (existsSync(file)) {
        return JSON.parse(readFileSync(file, 'utf8'));
      }
    } catch (_) {}
  }
  return { exact: {}, patterns: [] };
}

// ==================== 2. BG-WALLPAPER SETTINGS ====================
const WP_DATA_DIR = join(APP_DATA_DIR, 'sidecar_data', 'bg-wallpaper', 'panel', 'data');
const WP_SETTINGS_FILE = join(WP_DATA_DIR, 'settings.json');

const WP_DEFAULTS = {
  enabled: true,
  mode: 'preset',
  presetId: 'aurora',
  imagePath: '',
  uploadedFile: '',
  opacity: 0.65,
  blur: 4,
  surfaceOpacity: 62,
  fit: 'cover',
};

const WP_PRESETS = {
  aurora: 'radial-gradient(ellipse at 18% 20%, rgba(56,189,248,0.68) 0%, transparent 50%), radial-gradient(ellipse at 82% 28%, rgba(168,85,247,0.68) 0%, transparent 52%), radial-gradient(ellipse at 50% 88%, rgba(16,185,129,0.52) 0%, transparent 55%), linear-gradient(135deg, #0b1020 0%, #17153b 50%, #0f172a 100%)',
  sunset: 'radial-gradient(circle at 75% 22%, rgba(251,146,60,0.7) 0%, transparent 45%), radial-gradient(ellipse at 25% 78%, rgba(236,72,153,0.58) 0%, transparent 52%), linear-gradient(145deg, #1b1124 0%, #2d1436 48%, #14121d 100%)',
  nebula: 'radial-gradient(circle at 25% 30%, rgba(99,102,241,0.68) 0%, transparent 48%), radial-gradient(circle at 78% 72%, rgba(14,165,233,0.55) 0%, transparent 48%), linear-gradient(160deg, #090d16 0%, #111827 60%, #0b1120 100%)',
  forest: 'radial-gradient(ellipse at 20% 25%, rgba(52,211,153,0.52) 0%, transparent 50%), radial-gradient(ellipse at 80% 80%, rgba(6,182,212,0.48) 0%, transparent 50%), linear-gradient(140deg, #071917 0%, #0f2922 50%, #0a1419 100%)',
};

const WP_MIME_MAP = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif',
};

function wpFileToDataUrl(filePath) {
  try {
    if (!filePath || !existsSync(filePath)) return null;
    const ext = extname(filePath).toLowerCase();
    const mime = WP_MIME_MAP[ext] || 'image/png';
    const buf = readFileSync(filePath);
    if (buf.length > 25 * 1024 * 1024) return null;
    return `data:${mime};base64,${buf.toString('base64')}`;
  } catch (_) {
    return null;
  }
}

function loadWpSettings() {
  try {
    if (existsSync(WP_SETTINGS_FILE)) {
      return { ...WP_DEFAULTS, ...JSON.parse(readFileSync(WP_SETTINGS_FILE, 'utf8')) };
    }
  } catch (_) {}
  return { ...WP_DEFAULTS };
}

function saveWpSettings(next) {
  try {
    mkdirSync(dirname(WP_SETTINGS_FILE), { recursive: true });
    writeFileSync(WP_SETTINGS_FILE, JSON.stringify(next, null, 2), 'utf8');
  } catch (_) {}
  return next;
}

// ==================== 2.5 TOKEN CAPSULE SETTINGS ====================
const CAPSULE_SETTINGS_FILE = join(HUB_DATA_DIR, 'capsule_settings.json');
const CAPSULE_DEFAULTS = {
  enabled: true,
  modelKey: 'gemini-4-neon',
  resetSeq: 0,
};

function loadCapsuleSettings() {
  try {
    if (existsSync(CAPSULE_SETTINGS_FILE)) {
      return { ...CAPSULE_DEFAULTS, ...JSON.parse(readFileSync(CAPSULE_SETTINGS_FILE, 'utf8')) };
    }
  } catch (_) {}
  return { ...CAPSULE_DEFAULTS };
}

function saveCapsuleSettings(next) {
  try {
    mkdirSync(dirname(CAPSULE_SETTINGS_FILE), { recursive: true });
    writeFileSync(CAPSULE_SETTINGS_FILE, JSON.stringify(next, null, 2), 'utf8');
  } catch (_) {}
  return next;
}

function formatK(num) {
  if (num === undefined || num === null || Number.isNaN(num)) return '0';
  if (num >= 1000000) return `${(num / 1000000).toFixed(2)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}k`;
  return String(num);
}

// ==================== 3. CDP INJECTION CONTROLLER ====================
function getDevToolsPort() {
  const candidates = [
    join(os.homedir(), '.config', 'Antigravity', 'DevToolsActivePort'),
    join(os.homedir(), 'Library', 'Application Support', 'Antigravity', 'DevToolsActivePort'),
    join(process.env.APPDATA || '', 'Antigravity', 'DevToolsActivePort'),
  ];
  const file = candidates.find((p) => p && existsSync(p));
  if (!file) return null;
  try {
    const port = Number(readFileSync(file, 'utf8').trim().split(/\r?\n/)[0].trim());
    return Number.isFinite(port) && port > 0 ? port : null;
  } catch (_) {
    return null;
  }
}

function cdpEval(wsUrl, expression, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const ws = new WebSocket(wsUrl);
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try { ws.close(); } catch (_) {}
        reject(new Error('CDP eval timeout'));
      }
    }, timeoutMs);

    ws.onopen = () => {
      ws.send(JSON.stringify({
        id: 1,
        method: 'Runtime.evaluate',
        params: { expression, returnByValue: true },
      }));
    };
    ws.onmessage = (event) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        const msg = JSON.parse(event.data);
        ws.close();
        if (msg.error) reject(new Error(msg.error.message || 'CDP error'));
        else resolve(msg.result?.result?.value);
      } catch (err) {
        reject(err);
      }
    };
    ws.onerror = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    };
  });
}

function buildZhScript(payload) {
  return `
(function applyAgyZhCn(cfg) {
  try {
    const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'CODE', 'PRE', 'TEXTAREA', 'INPUT', 'SVG', 'CANVAS', 'IFRAME']);
    const SKIP_SELECTOR = 'pre, code, textarea, input, [contenteditable="true"], .monaco-editor, .cm-editor, .katex, .markdown-body, .prose';

    if (!window.__AGY_ZH_CN__) {
      window.__AGY_ZH_CN__ = {
        origText: new WeakMap(),
        origAttrs: new WeakMap(),
        observer: null,
        rafId: null,
        cfg: null,
        compiledPatterns: [],
        version: 0,
      };
    }

    const state = window.__AGY_ZH_CN__;
    state.cfg = cfg;
    state.version = Date.now();
    state.compiledPatterns = (cfg.patterns || []).map((p) => {
      try { return { re: new RegExp(p.regex), rep: p.replace }; } catch (_) { return null; }
    }).filter(Boolean);

    function shouldSkipElement(el) {
      if (!el || el.nodeType !== 1) return false;
      if (SKIP_TAGS.has(el.tagName)) return true;
      if (el.closest && el.closest(SKIP_SELECTOR)) return true;
      return false;
    }

    function translateString(str) {
      if (!str || typeof str !== 'string') return null;
      const trimmed = str.trim();
      if (!trimmed || trimmed.length > 800) return null;
      const normalized = trimmed.replace(/\\s+/g, ' ');
      if (state.cfg.exact) {
        const mapped = Object.prototype.hasOwnProperty.call(state.cfg.exact, trimmed)
          ? state.cfg.exact[trimmed]
          : (Object.prototype.hasOwnProperty.call(state.cfg.exact, normalized) ? state.cfg.exact[normalized] : null);
        if (mapped && mapped !== trimmed) return str.replace(trimmed, mapped);
      }
      for (const pat of state.compiledPatterns) {
        if (pat.re.test(str)) return str.replace(pat.re, pat.rep);
      }
      return null;
    }

    function translateTextNode(node) {
      if (!node || node.nodeType !== 3) return;
      const parent = node.parentElement;
      if (shouldSkipElement(parent)) return;
      const val = node.nodeValue;
      if (!val || !val.trim()) return;

      const trans = translateString(val);
      if (trans && trans !== val) {
        if (!state.origText.has(node)) state.origText.set(node, val);
        node.nodeValue = trans;
      }
    }

    function translateAttributes(el) {
      if (shouldSkipElement(el)) return;
      for (const attr of ['placeholder', 'title', 'aria-label', 'alt']) {
        const val = el.getAttribute(attr);
        if (val) {
          const trans = translateString(val);
          if (trans && trans !== val) {
            let m = state.origAttrs.get(el);
            if (!m) { m = {}; state.origAttrs.set(el, m); }
            if (!(attr in m)) m[attr] = val;
            el.setAttribute(attr, trans);
          }
        }
      }
    }

    function walk(root) {
      if (!root) return;
      if (root.nodeType === 1 && shouldSkipElement(root)) return;
      if (root.nodeType === 1) translateAttributes(root);
      let child = root.firstChild;
      while (child) {
        if (child.nodeType === 3) translateTextNode(child);
        else if (child.nodeType === 1) walk(child);
        child = child.nextSibling;
      }
    }

    walk(document.body);

    if (!state.observer) {
      state.observer = new MutationObserver((mutations) => {
        if (state.rafId) cancelAnimationFrame(state.rafId);
        state.rafId = requestAnimationFrame(() => {
          for (const mut of mutations) {
            if (mut.type === 'childList') {
              for (const n of mut.addedNodes) {
                if (n.nodeType === 3) translateTextNode(n);
                else if (n.nodeType === 1) walk(n);
              }
            } else if (mut.type === 'characterData') {
              translateTextNode(mut.target);
            }
          }
        });
      });
      state.observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
    return { ok: true, version: state.version };
  } catch (e) {
    return { ok: false, error: e.message };
  }
})(${JSON.stringify(payload)});
`;
}

function buildWpPayload(forceDisable = false) {
  const s = loadWpSettings();
  const active = !forceDisable && s.enabled !== false;
  let bgCssValue = WP_PRESETS[s.presetId] || WP_PRESETS.aurora;

  if ((s.mode === 'uploaded' || s.mode === 'custom') && s.uploadedFile) {
    const dataUrl = wpFileToDataUrl(join(WP_DATA_DIR, s.uploadedFile));
    if (dataUrl) bgCssValue = `url("${dataUrl}")`;
  } else if (s.mode === 'file' && s.imagePath) {
    const resolved = s.imagePath.startsWith('~')
      ? join(os.homedir(), s.imagePath.slice(1))
      : s.imagePath;
    const dataUrl = wpFileToDataUrl(resolved);
    if (dataUrl) bgCssValue = `url("${dataUrl}")`;
  }

  return {
    active,
    bgCssValue,
    opacity: Math.min(Math.max(Number(s.opacity) || 0.65, 0.05), 1),
    blur: Math.min(Math.max(Number(s.blur) || 0, 0), 40),
    surfaceOpacity: Math.min(Math.max(Number(s.surfaceOpacity) || 62, 15), 95),
    fit: s.fit === 'contain' ? 'contain' : 'cover',
  };
}

function buildWpRendererScript(payload) {
  const jsonPayload = JSON.stringify(payload);
  return `
(function applyAgyBgWallpaper(cfg) {
  try {
    const STYLE_ID = 'agy-bg-wallpaper-style';
    const LAYER_ID = 'agy-bg-wallpaper-layer';
    const SCRIM_ID = 'agy-bg-wallpaper-scrim';
    const ROOT_ATTR = 'data-agy-bgwp-active';

    function removeWallpaper() {
      document.documentElement.removeAttribute(ROOT_ATTR);
      for (const id of [STYLE_ID, LAYER_ID, SCRIM_ID]) {
        const el = document.getElementById(id);
        if (el) el.remove();
      }
    }

    if (!cfg || !cfg.active) {
      removeWallpaper();
      return 'removed';
    }

    function captureOriginalTokens() {
      const wasActive = document.documentElement.hasAttribute(ROOT_ATTR);
      if (wasActive) document.documentElement.removeAttribute(ROOT_ATTR);
      const cs = getComputedStyle(document.documentElement);
      const tokens = ['background', 'content', 'sidebar', 'card', 'secondary', 'muted', 'sidebar-secondary', 'sidebar-muted'];
      for (const t of tokens) {
        const val = cs.getPropertyValue('--' + t).trim();
        if (val && !val.includes('transparent')) {
          document.documentElement.style.setProperty('--bgwp-orig-' + t, val);
        }
      }
      if (wasActive) document.documentElement.setAttribute(ROOT_ATTR, 'true');
    }

    if (!window.__AGY_BGWP_THEME_WATCHER__) {
      captureOriginalTokens();
      let timer = null;
      const obs = new MutationObserver(() => {
        clearTimeout(timer);
        timer = setTimeout(captureOriginalTokens, 80);
      });
      obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });
      window.__AGY_BGWP_THEME_WATCHER__ = obs;
    } else if (!document.documentElement.style.getPropertyValue('--bgwp-orig-background')) {
      captureOriginalTokens();
    }

    let layer = document.getElementById(LAYER_ID);
    if (!layer) {
      layer = document.createElement('div');
      layer.id = LAYER_ID;
      document.documentElement.prepend(layer);
    }

    let scrim = document.getElementById(SCRIM_ID);
    if (!scrim) {
      scrim = document.createElement('div');
      scrim.id = SCRIM_ID;
      layer.insertAdjacentElement('afterend', scrim);
    }

    const scrimPct = Math.max(cfg.surfaceOpacity - 22, 0);
    const sidebarTintPct = Math.min(Math.max(Math.round(cfg.surfaceOpacity * 0.28), 8), 42);
    const cardTintPct = Math.min(Math.max(Math.round(cfg.surfaceOpacity * 0.62), 25), 76);
    const popoverTintPct = Math.min(Math.max(cfg.surfaceOpacity + 18, 78), 94);
    const blurPx = cfg.blur;
    const scale = blurPx > 0 ? (1 + blurPx * 0.004).toFixed(3) : '1';

    const css = \`
      #\${LAYER_ID} {
        position: fixed !important;
        inset: 0 !important;
        z-index: 0 !important;
        pointer-events: none !important;
        background-image: \${cfg.bgCssValue} !important;
        background-size: \${cfg.fit} !important;
        background-position: center center !important;
        background-repeat: no-repeat !important;
        opacity: \${cfg.opacity} !important;
        filter: blur(\${blurPx}px) !important;
        transform: scale(\${scale}) !important;
        transition: opacity 0.25s ease, filter 0.25s ease !important;
      }

      #\${SCRIM_ID} {
        position: fixed !important;
        inset: 0 !important;
        z-index: 0 !important;
        pointer-events: none !important;
        background-color: color-mix(in srgb, var(--bgwp-orig-background, #101010) \${scrimPct}%, transparent) !important;
        transition: background-color 0.2s ease !important;
      }

      html[\${ROOT_ATTR}="true"] {
        background-color: var(--bgwp-orig-background, #101010) !important;
        --background: color-mix(in srgb, var(--bgwp-orig-background, #101010) 14%, transparent) !important;
        --content: color-mix(in srgb, var(--bgwp-orig-content, var(--bgwp-orig-background, #101010)) 12%, transparent) !important;
        --sidebar: color-mix(in srgb, var(--bgwp-orig-sidebar, #161616) \${sidebarTintPct}%, transparent) !important;
        --sidebar-secondary: color-mix(in srgb, var(--bgwp-orig-sidebar-secondary, #222222) \${Math.min(sidebarTintPct + 14, 55)}%, transparent) !important;
        --sidebar-muted: color-mix(in srgb, var(--bgwp-orig-sidebar-muted, #1a1a1a) \${sidebarTintPct}%, transparent) !important;
        --card: color-mix(in srgb, var(--bgwp-orig-card, #181818) \${cardTintPct}%, transparent) !important;
        --shell: transparent !important;
        --shell-canvas: transparent !important;
      }

      html[\${ROOT_ATTR}="true"] body,
      html[\${ROOT_ATTR}="true"] #root,
      html[\${ROOT_ATTR}="true"] #root > div,
      html[\${ROOT_ATTR}="true"] .agy-shell,
      html[\${ROOT_ATTR}="true"] .agy-inset-shell,
      html[\${ROOT_ATTR}="true"] body[data-agy-theme] .agy-shell,
      html[\${ROOT_ATTR}="true"] body[data-agy-theme] .agy-inset-shell {
        position: relative !important;
        z-index: 1 !important;
        background-color: transparent !important;
        --shell: transparent !important;
        --shell-canvas: transparent !important;
      }

      /* Prevent nested .bg-sidebar elements (project headers/buttons) from stacking dark blocks */
      html[\${ROOT_ATTR}="true"] .bg-sidebar .bg-sidebar {
        background-color: transparent !important;
      }

      html[\${ROOT_ATTR}="true"] iframe {
        background-color: transparent !important;
      }

      /* Keep popups, menus & dialogs crisp and easy to read */
      html[\${ROOT_ATTR}="true"] [role="menu"],
      html[\${ROOT_ATTR}="true"] [role="dialog"],
      html[\${ROOT_ATTR}="true"] [role="listbox"],
      html[\${ROOT_ATTR}="true"] [data-radix-popper-content-wrapper] > div {
        background-color: color-mix(in srgb, var(--bgwp-orig-card, #1c1c22) \${popoverTintPct}%, transparent) !important;
        backdrop-filter: blur(16px) !important;
      }
    \`;

    let styleEl = document.getElementById(STYLE_ID);
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = STYLE_ID;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = css;
    document.documentElement.setAttribute(ROOT_ATTR, 'true');
    return 'applied';
  } catch (e) {
    return 'error:' + (e && e.message ? e.message : String(e));
  }
})(${jsonPayload});
`;
}

function buildWpIframeGlassScript(payload) {
  const jsonPayload = JSON.stringify({
    active: payload.active,
    surfaceOpacity: payload.surfaceOpacity,
    colorScheme: payload.colorScheme || 'dark',
  });
  return `
(function applyAgyBgWallpaperIframe(cfg) {
  try {
    const STYLE_ID = 'agy-bg-wallpaper-iframe-style';
    const existing = document.getElementById(STYLE_ID);
    if (!cfg || !cfg.active) {
      if (existing) existing.remove();
      return 'removed';
    }
    const panelTint = Math.min(Math.max(Math.round(cfg.surfaceOpacity * 0.28), 8), 42);
    const cardTint = Math.min(Math.max(Math.round(cfg.surfaceOpacity * 0.72), 38), 82);
    const baseColor = cfg.colorScheme === 'light' ? '#ffffff' : '#101016';
    const cardColor = cfg.colorScheme === 'light' ? '#f8fafc' : '#181822';
    const css = \`
      :root, html {
        color-scheme: \${cfg.colorScheme} !important;
        background: transparent !important;
        min-height: 100% !important;
      }
      body {
        background: color-mix(in srgb, \${baseColor} \${panelTint}%, transparent) !important;
        min-height: 100vh !important;
      }
      .card {
        background: color-mix(in srgb, \${cardColor} \${cardTint}%, transparent) !important;
        backdrop-filter: blur(12px) !important;
        border-color: color-mix(in srgb, var(--border, #3c3c4e) 65%, transparent) !important;
      }
      .dropzone, .preset-btn, .preview-box, .dict-item, input[type="text"], .select-box {
        background: color-mix(in srgb, \${baseColor} \${Math.min(cardTint + 10, 88)}%, transparent) !important;
      }
    \`;
    let styleEl = existing;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = STYLE_ID;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = css;
    return 'applied-iframe:' + cfg.colorScheme;
  } catch (_) {
    return 'err';
  }
})(${jsonPayload});
`;
}

function buildTokenCapsuleScript(payload) {
  const jsonPayload = JSON.stringify(payload);
  return `
(function applyAgyHubTokenCapsule(cfg) {
  try {
    const HOST_ID = 'agy-hub-token-capsule-host';
    const POS_KEY = 'agy_hub_capsule_pos_v1';
    const MIN_KEY = 'agy_hub_capsule_min_v1';
    const VER = '1';

    let host = document.getElementById(HOST_ID);
    if (!cfg || !cfg.enabled) {
      if (host) host.remove();
      return 'capsule-disabled';
    }

    if (host && host.dataset.ver !== VER) {
      host.remove();
      host = null;
    }

    const buildHtml = () => \`
      <style>
        :host {
          all: initial;
          position: fixed;
          z-index: 2147483000;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
          user-select: none;
          -webkit-user-select: none;
          pointer-events: none;
        }
        .wrap {
          position: relative;
          display: inline-flex;
          flex-direction: column;
          align-items: center;
          pointer-events: auto;
        }
        .pill {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          padding: 4px 10px 4px 8px;
          border-radius: 999px;
          font-size: 11.5px;
          line-height: 1.2;
          letter-spacing: 0.01em;
          cursor: grab;
          backdrop-filter: blur(16px) saturate(160%);
          -webkit-backdrop-filter: blur(16px) saturate(160%);
          transition: box-shadow 0.2s ease, border-color 0.2s ease, transform 0.15s ease, opacity 0.2s ease;
          white-space: nowrap;
        }
        .pill:active { cursor: grabbing; }
        .wrap.dark .pill {
          background: rgba(15, 18, 28, 0.78);
          border: 1px solid rgba(148, 163, 184, 0.24);
          color: #e2e8f0;
          box-shadow: 0 6px 20px rgba(0, 0, 0, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.06);
        }
        .wrap.dark .pill:hover {
          border-color: rgba(129, 140, 248, 0.55);
          box-shadow: 0 8px 26px rgba(0, 0, 0, 0.45), 0 0 0 1px rgba(99, 102, 241, 0.25);
        }
        .wrap.light .pill {
          background: rgba(255, 255, 255, 0.84);
          border: 1px solid rgba(100, 116, 139, 0.26);
          color: #1e293b;
          box-shadow: 0 6px 18px rgba(15, 23, 42, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.9);
        }
        .wrap.light .pill:hover {
          border-color: rgba(99, 102, 241, 0.5);
        }
        .grip {
          display: inline-flex;
          align-items: center;
          opacity: 0.45;
          font-size: 11px;
          margin-right: -2px;
        }
        .pill:hover .grip { opacity: 0.85; }
        .dot-live {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: #10b981;
          box-shadow: 0 0 6px rgba(16, 185, 129, 0.75);
          flex-shrink: 0;
        }
        .dot-live.off { background: #64748b; box-shadow: none; }
        .sep {
          width: 1px;
          height: 11px;
          opacity: 0.22;
          background: currentColor;
          flex-shrink: 0;
        }
        .metric {
          display: inline-flex;
          align-items: center;
          gap: 3px;
        }
        .lbl { opacity: 0.62; font-size: 10.5px; }
        .val {
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-weight: 600;
          font-variant-numeric: tabular-nums;
        }
        .c-good { color: #34d399; }
        .c-mid  { color: #fbbf24; }
        .c-low  { color: #fb7185; }
        .c-cost { color: #a5b4fc; }
        .wrap.light .c-good { color: #059669; }
        .wrap.light .c-mid  { color: #d97706; }
        .wrap.light .c-low  { color: #e11d48; }
        .wrap.light .c-cost { color: #4f46e5; }
        .bar-mini {
          width: 34px;
          height: 5px;
          border-radius: 99px;
          overflow: hidden;
          background: rgba(148, 163, 184, 0.22);
          display: inline-block;
        }
        .bar-mini > i {
          display: block;
          height: 100%;
          border-radius: 99px;
          transition: width 0.35s ease;
        }
        .btn-mini {
          all: unset;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 17px;
          height: 17px;
          border-radius: 50%;
          font-size: 10px;
          cursor: pointer;
          opacity: 0.6;
          transition: opacity 0.15s, background 0.15s;
        }
        .btn-mini:hover {
          opacity: 1;
          background: rgba(148, 163, 184, 0.2);
        }
        .full-only { display: inline-flex; align-items: center; gap: 7px; }
        .wrap.minimized .full-only { display: none; }
        .mini-only { display: none; align-items: center; gap: 5px; }
        .wrap.minimized .mini-only { display: inline-flex; }

        /* Popover */
        .popover {
          position: absolute;
          left: 50%;
          transform: translateX(-50%);
          width: 340px;
          border-radius: 12px;
          padding: 12px 14px;
          backdrop-filter: blur(20px) saturate(170%);
          -webkit-backdrop-filter: blur(20px) saturate(170%);
          display: none;
          flex-direction: column;
          gap: 10px;
          font-size: 11.5px;
          z-index: 2;
        }
        .wrap.open .popover { display: flex; }
        .wrap.pop-up .popover { bottom: calc(100% + 8px); top: auto; }
        .wrap.pop-down .popover { top: calc(100% + 8px); bottom: auto; }
        .wrap.dark .popover {
          background: rgba(13, 16, 26, 0.92);
          border: 1px solid rgba(148, 163, 184, 0.25);
          color: #e2e8f0;
          box-shadow: 0 14px 36px rgba(0, 0, 0, 0.55);
        }
        .wrap.light .popover {
          background: rgba(255, 255, 255, 0.95);
          border: 1px solid rgba(100, 116, 139, 0.25);
          color: #1e293b;
          box-shadow: 0 14px 32px rgba(15, 23, 42, 0.16);
        }
        .pop-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .pop-title { font-weight: 600; font-size: 12px; display: flex; align-items: center; gap: 6px; }
        .pop-sub { font-size: 10px; opacity: 0.6; font-family: ui-monospace, monospace; }
        .pop-actions { display: flex; align-items: center; gap: 4px; }
        .pop-btn {
          all: unset;
          padding: 2px 7px;
          border-radius: 6px;
          font-size: 10px;
          cursor: pointer;
          opacity: 0.75;
          border: 1px solid rgba(148, 163, 184, 0.25);
          transition: opacity 0.15s, background 0.15s;
        }
        .pop-btn:hover { opacity: 1; background: rgba(129, 140, 248, 0.18); }
        .grid4 {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 6px;
        }
        .tile {
          padding: 6px 7px;
          border-radius: 8px;
          background: rgba(148, 163, 184, 0.08);
          border: 1px solid rgba(148, 163, 184, 0.14);
        }
        .tile-k { font-size: 9.5px; opacity: 0.62; }
        .tile-v { font-size: 12px; font-weight: 700; font-family: ui-monospace, monospace; margin-top: 2px; }
        .stack-bar {
          width: 100%;
          height: 7px;
          border-radius: 99px;
          overflow: hidden;
          display: flex;
          background: rgba(148, 163, 184, 0.18);
        }
        .legend {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 4px 6px;
          font-size: 10px;
          font-family: ui-monospace, monospace;
        }
        .leg-item { display: flex; align-items: center; gap: 4px; opacity: 0.85; }
        .sw { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
        .cost-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding-top: 8px;
          border-top: 1px solid rgba(148, 163, 184, 0.16);
          font-family: ui-monospace, monospace;
          font-size: 11px;
        }
        .save-badge {
          padding: 2px 7px;
          border-radius: 99px;
          font-size: 10px;
          font-weight: 600;
          background: rgba(16, 185, 129, 0.15);
          color: #34d399;
        }
        .wrap.light .save-badge { color: #059669; }
      </style>
      <div class="wrap dark pop-up" id="wrap">
        <div class="popover" id="popover">
          <div class="pop-head">
            <div>
              <div class="pop-title">⚡ Token 实时监控 <span class="pop-sub" id="p-conv"></span></div>
              <div class="pop-sub" id="p-model"></div>
            </div>
            <div class="pop-actions">
              <button class="pop-btn" id="btn-reset" title="恢复默认位置">↺ 重置</button>
              <button class="pop-btn" id="btn-close" title="收起详情">✕</button>
            </div>
          </div>
          <div class="grid4">
            <div class="tile"><div class="tile-k">当轮输入</div><div class="tile-v" id="p-in">0</div></div>
            <div class="tile"><div class="tile-k">当轮缓存</div><div class="tile-v c-good" id="p-cache">0</div></div>
            <div class="tile"><div class="tile-k">当轮输出</div><div class="tile-v c-cost" id="p-out">0</div></div>
            <div class="tile"><div class="tile-k">均命中率</div><div class="tile-v c-good" id="p-ovhit">0%</div></div>
          </div>
          <div>
            <div style="display:flex;justify-content:space-between;font-size:10px;opacity:0.75;margin-bottom:4px;">
              <span>上下文构成 (6 分类)</span>
              <span id="p-ctx-detail" style="font-family:ui-monospace,monospace;">0 / 1M</span>
            </div>
            <div class="stack-bar" id="p-stack">
              <i id="sb-tools" style="background:#fbbf24;width:42%"></i>
              <i id="sb-sys" style="background:#3b82f6;width:22%"></i>
              <i id="sb-think" style="background:#a855f7;width:15%"></i>
              <i id="sb-asst" style="background:#10b981;width:11%"></i>
              <i id="sb-user" style="background:#38bdf8;width:6%"></i>
              <i id="sb-sum" style="background:#94a3b8;width:4%"></i>
            </div>
            <div class="legend" style="margin-top:6px;">
              <div class="leg-item"><span class="sw" style="background:#fbbf24"></span>工具 <b id="lg-tools">0%</b></div>
              <div class="leg-item"><span class="sw" style="background:#3b82f6"></span>系统 <b id="lg-sys">0%</b></div>
              <div class="leg-item"><span class="sw" style="background:#a855f7"></span>思考 <b id="lg-think">0%</b></div>
              <div class="leg-item"><span class="sw" style="background:#10b981"></span>回复 <b id="lg-asst">0%</b></div>
              <div class="leg-item"><span class="sw" style="background:#38bdf8"></span>用户 <b id="lg-user">0%</b></div>
              <div class="leg-item"><span class="sw" style="background:#94a3b8"></span>摘要 <b id="lg-sum">0%</b></div>
            </div>
          </div>
          <div class="cost-row">
            <div><b id="p-usd">$0.00</b> <span style="opacity:0.65" id="p-cny">≈ ¥0.00</span></div>
            <span class="save-badge" id="p-save">缓存省 $0.00</span>
          </div>
        </div>

        <div class="pill" id="pill" title="点击展开详情 · 按住拖拽位置">
          <span class="grip">⋮⋮</span>
          <span class="dot-live" id="dot-live"></span>
          <span class="mini-only">
            <span class="val" id="m-total">0</span>
            <span class="sep"></span>
            <span class="val" id="m-ctx">0%</span>
          </span>
          <span class="full-only">
            <span class="metric"><span class="lbl">消耗</span><span class="val" id="v-total">0</span></span>
            <span class="sep"></span>
            <span class="metric"><span class="lbl">速度</span><span class="val" id="v-speed">~0 t/s</span></span>
            <span class="sep"></span>
            <span class="metric"><span class="lbl">缓存</span><span class="val c-good" id="v-hit">0%</span></span>
            <span class="sep"></span>
            <span class="metric">
              <span class="lbl">上下文</span>
              <span class="val" id="v-ctx">0 (0%)</span>
              <span class="bar-mini"><i id="v-ctx-bar" style="width:0%;background:#34d399;"></i></span>
            </span>
            <span class="sep"></span>
            <span class="metric"><span class="val c-cost" id="v-cost">$0.00</span></span>
          </span>
          <button class="btn-mini" id="btn-min" title="折叠 / 展开胶囊">—</button>
        </div>
      </div>
    \`;

    if (!host) {
      host = document.createElement('div');
      host.id = HOST_ID;
      host.dataset.ver = VER;
      const shadow = host.attachShadow({ mode: 'open' });
      shadow.innerHTML = buildHtml();
      document.body.appendChild(host);

      const wrap = shadow.getElementById('wrap');
      const pill = shadow.getElementById('pill');
      const btnMin = shadow.getElementById('btn-min');
      const btnClose = shadow.getElementById('btn-close');
      const btnReset = shadow.getElementById('btn-reset');

      const state = {
        customPos: null,
        minimized: localStorage.getItem(MIN_KEY) === '1',
        open: false,
        lastResetSeq: 0,
      };
      try {
        const saved = JSON.parse(localStorage.getItem(POS_KEY) || 'null');
        if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
          state.customPos = saved;
        }
      } catch (_) {}

      const applyMinUI = () => {
        wrap.classList.toggle('minimized', state.minimized);
        btnMin.textContent = state.minimized ? '+' : '—';
        btnMin.title = state.minimized ? '展开胶囊' : '折叠为极简模式';
        if (state.minimized) {
          state.open = false;
          wrap.classList.remove('open');
        }
      };

      const placeHost = () => {
        const rect = host.getBoundingClientRect();
        const w = rect.width || 360;
        const h = rect.height || 30;
        let x, y;
        if (state.customPos) {
          x = state.customPos.x;
          y = state.customPos.y;
        } else {
          const cb = document.querySelector('[role="combobox"]');
          let card = cb;
          for (let i = 0; i < 6 && card && card.parentElement; i++) {
            const pr = card.parentElement.getBoundingClientRect();
            if (pr.height > 200) break;
            card = card.parentElement;
          }
          const cr = card ? card.getBoundingClientRect() : null;
          if (cr && cr.width > 160 && cr.top > 80) {
            x = Math.round(cr.left + (cr.width - w) / 2);
            y = Math.round(cr.top - h - 8);
          } else {
            x = Math.round((window.innerWidth - w) / 2);
            y = Math.round(window.innerHeight - h - 118);
          }
        }
        x = Math.max(8, Math.min(window.innerWidth - w - 8, x));
        y = Math.max(8, Math.min(window.innerHeight - h - 8, y));
        host.style.left = x + 'px';
        host.style.top = y + 'px';
        const popDown = y < window.innerHeight * 0.42;
        wrap.classList.toggle('pop-down', popDown);
        wrap.classList.toggle('pop-up', !popDown);
      };

      // Drag vs Click
      let dragging = false, moved = false, startX = 0, startY = 0, origX = 0, origY = 0;
      pill.addEventListener('pointerdown', (e) => {
        if (e.target === btnMin) return;
        dragging = true;
        moved = false;
        startX = e.clientX;
        startY = e.clientY;
        const r = host.getBoundingClientRect();
        origX = r.left;
        origY = r.top;
        pill.setPointerCapture(e.pointerId);
      });
      pill.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved = true;
        if (!moved) return;
        state.customPos = { x: Math.round(origX + dx), y: Math.round(origY + dy) };
        placeHost();
      });
      pill.addEventListener('pointerup', (e) => {
        if (!dragging) return;
        dragging = false;
        try { pill.releasePointerCapture(e.pointerId); } catch (_) {}
        if (moved && state.customPos) {
          localStorage.setItem(POS_KEY, JSON.stringify(state.customPos));
        } else {
          if (state.minimized) {
            state.minimized = false;
            localStorage.setItem(MIN_KEY, '0');
            applyMinUI();
            requestAnimationFrame(placeHost);
          } else {
            state.open = !state.open;
            wrap.classList.toggle('open', state.open);
            placeHost();
          }
        }
      });

      btnMin.addEventListener('click', (e) => {
        e.stopPropagation();
        state.minimized = !state.minimized;
        localStorage.setItem(MIN_KEY, state.minimized ? '1' : '0');
        applyMinUI();
        requestAnimationFrame(placeHost);
      });
      btnClose.addEventListener('click', (e) => {
        e.stopPropagation();
        state.open = false;
        wrap.classList.remove('open');
      });
      btnReset.addEventListener('click', (e) => {
        e.stopPropagation();
        state.customPos = null;
        localStorage.removeItem(POS_KEY);
        placeHost();
      });

      document.addEventListener('pointerdown', (e) => {
        if (!state.open) return;
        if (e.target === host || (e.composedPath && e.composedPath().includes(host))) return;
        state.open = false;
        wrap.classList.remove('open');
      });
      window.addEventListener('resize', () => requestAnimationFrame(placeHost));

      applyMinUI();
      host.__hubCapsule = { shadow, wrap, state, placeHost };
      requestAnimationFrame(placeHost);
    }

    const { shadow, wrap, state, placeHost } = host.__hubCapsule;
    const isLight = cfg.colorScheme === 'light';
    wrap.classList.toggle('light', isLight);
    wrap.classList.toggle('dark', !isLight);

    if (cfg.resetSeq && cfg.resetSeq !== state.lastResetSeq) {
      state.lastResetSeq = cfg.resetSeq;
      if (cfg.resetSeq > 0 && localStorage.getItem(POS_KEY)) {
        state.customPos = null;
        localStorage.removeItem(POS_KEY);
      }
    }

    const dot = shadow.getElementById('dot-live');
    dot.classList.toggle('off', !cfg.connected);

    if (cfg.connected && cfg.stats) {
      const st = cfg.stats;
      const setT = (id, txt) => { const el = shadow.getElementById(id); if (el) el.textContent = txt; };
      setT('v-total', st.totalFormatted);
      setT('m-total', st.totalFormatted);
      setT('v-speed', st.speedStr);
      setT('v-hit', st.lastHitRate + '%');
      setT('v-ctx', st.ctxFormatted + ' (' + st.ctxPct + '%)');
      setT('m-ctx', st.ctxPct + '%');
      setT('v-cost', '$' + st.costUsd);

      const hitEl = shadow.getElementById('v-hit');
      const hitNum = parseFloat(st.lastHitRate) || 0;
      hitEl.className = 'val ' + (hitNum >= 80 ? 'c-good' : (hitNum >= 40 ? 'c-mid' : 'c-low'));

      const ctxNum = Math.min(100, Math.max(0, parseFloat(st.ctxPct) || 0));
      const bar = shadow.getElementById('v-ctx-bar');
      if (bar) {
        bar.style.width = ctxNum + '%';
        bar.style.background = ctxNum >= 85 ? '#fb7185' : (ctxNum >= 60 ? '#fbbf24' : '#34d399');
      }

      setT('p-conv', cfg.convId ? ('#' + cfg.convId.slice(0, 8) + ' · ' + st.turnsCount + '轮') : (st.turnsCount + '轮'));
      setT('p-model', st.modelName || '');
      setT('p-in', st.lastInFormatted);
      setT('p-cache', st.lastCacheFormatted);
      setT('p-out', st.lastOutFormatted);
      setT('p-ovhit', st.overallHitRate + '%');
      setT('p-ctx-detail', st.ctxFormatted + ' (' + st.ctxPct + '%)');
      setT('p-usd', '$' + st.costUsd);
      setT('p-cny', '≈ ¥' + st.costCny);
      setT('p-save', '缓存省 $' + st.savedUsd);

      if (st.bd) {
        const setW = (id, pct) => { const el = shadow.getElementById(id); if (el) el.style.width = pct + '%'; };
        setW('sb-tools', st.bd.toolsPct);
        setW('sb-sys', st.bd.systemPct);
        setW('sb-think', st.bd.thinkingPct);
        setW('sb-asst', st.bd.assistantPct);
        setW('sb-user', st.bd.userPct);
        setW('sb-sum', st.bd.summariesPct);
        setT('lg-tools', st.bd.toolsPct + '%');
        setT('lg-sys', st.bd.systemPct + '%');
        setT('lg-think', st.bd.thinkingPct + '%');
        setT('lg-asst', st.bd.assistantPct + '%');
        setT('lg-user', st.bd.userPct + '%');
        setT('lg-sum', st.bd.summariesPct + '%');
      }
    }

    if (!state.customPos) requestAnimationFrame(placeHost);
    return 'capsule-ok';
  } catch (e) {
    return 'capsule-err:' + (e && e.message);
  }
})(${jsonPayload});
`;
}

async function runCdpInjectionLoop() {
  const port = getDevToolsPort();
  if (!port) return;
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json`);
    const targets = await res.json();
    const pages = targets.filter((p) => p.type === 'page' && p.webSocketDebuggerUrl && !String(p.url || '').startsWith('devtools://'));
    const pluginIframes = targets.filter((p) => p.type === 'iframe' && p.webSocketDebuggerUrl && String(p.url || '').startsWith('plugin://'));

    const zhSettings = loadZhSettings();
    const zhDict = loadZhDict();
    const zhPayload = {
      exact: { ...zhDict.exact, ...(zhSettings.customDict || {}) },
      patterns: zhDict.patterns || [],
    };
    const zhScript = zhSettings.enabled ? buildZhScript(zhPayload) : null;

    const wpPayload = buildWpPayload();
    const wpPageScript = buildWpRendererScript(wpPayload);
    const capsuleSettings = loadCapsuleSettings();

    let detectedColorScheme = 'dark';
    for (const page of pages) {
      if (!page.webSocketDebuggerUrl) continue;
      const pageUrl = String(page.url || '');
      const isSplash = pageUrl.startsWith('data:');
      try {
        const cs = await cdpEval(page.webSocketDebuggerUrl, 'getComputedStyle(document.documentElement).colorScheme', 1500).catch(() => null);
        if (cs === 'light' || cs === 'dark') detectedColorScheme = cs;
        if (zhScript) await cdpEval(page.webSocketDebuggerUrl, zhScript, 2000).catch(() => {});
        await cdpEval(page.webSocketDebuggerUrl, wpPageScript, 2000).catch(() => {});

        if (!isSplash) {
          const convMatch = pageUrl.match(/\/c\/([0-9a-f-]{36})/i);
          const convId = convMatch ? convMatch[1] : '';
          let capsulePayload = {
            enabled: capsuleSettings.enabled,
            colorScheme: detectedColorScheme,
            resetSeq: capsuleSettings.resetSeq || 0,
            convId,
            connected: false,
            stats: null,
          };
          if (capsuleSettings.enabled) {
            const data = getStatsForConversation(convId, capsuleSettings.modelKey || 'gemini-4-neon');
            if (data && data.connected && data.summary) {
              const s = data.summary;
              capsulePayload.connected = true;
              capsulePayload.stats = {
                totalFormatted: formatK(s.grandTotal),
                speedStr: s.speedStr || '~48.0 t/s',
                lastHitRate: s.lastHitRate || s.overallHitRate || '0.0',
                overallHitRate: s.overallHitRate || '0.0',
                ctxFormatted: formatK(s.currentContext),
                ctxPct: s.contextPct || '0.0',
                turnsCount: s.turnsCount || 0,
                lastInFormatted: formatK(s.lastInput),
                lastCacheFormatted: formatK(s.lastCache),
                lastOutFormatted: formatK(s.lastOutput),
                modelName: s.cost?.modelName || '',
                costUsd: s.cost ? s.cost.totalUSD.toFixed(2) : '0.00',
                costCny: s.cost ? s.cost.totalCNY.toFixed(2) : '0.00',
                savedUsd: s.cost ? s.cost.cacheSavingsUSD.toFixed(2) : '0.00',
                bd: s.breakdown || null,
              };
            }
          }
          const capsuleScript = buildTokenCapsuleScript(capsulePayload);
          await cdpEval(page.webSocketDebuggerUrl, capsuleScript, 2000).catch(() => {});
        }
      } catch (_) {}
    }

    const wpIframeScript = buildWpIframeGlassScript({ ...wpPayload, colorScheme: detectedColorScheme });
    for (const ifr of pluginIframes) {
      if (!ifr.webSocketDebuggerUrl) continue;
      try {
        await cdpEval(ifr.webSocketDebuggerUrl, wpIframeScript, 1500).catch(() => {});
      } catch (_) {}
    }
  } catch (_) {}
}

// Run CDP injection loop every 3 seconds
setInterval(runCdpInjectionLoop, 3000);
setTimeout(runCdpInjectionLoop, 800);

// ==================== 4. TOKEN MONITOR ENGINE ====================
const fileStatCache = new Map();

function findTranscriptFile(convId) {
  if (convId) {
    const p = join(BRAIN_DIR, convId, '.system_generated', 'logs', 'transcript.jsonl');
    if (existsSync(p)) return p;
  }
  if (existsSync(BRAIN_DIR)) {
    try {
      const entries = readdirSync(BRAIN_DIR);
      let bestFile = null;
      let latestMtime = 0;
      for (const entry of entries) {
        const candidate = join(BRAIN_DIR, entry, '.system_generated', 'logs', 'transcript.jsonl');
        if (existsSync(candidate)) {
          const stat = statSync(candidate);
          if (stat.mtimeMs > latestMtime) {
            latestMtime = stat.mtimeMs;
            bestFile = candidate;
          }
        }
      }
      return bestFile;
    } catch (_) {}
  }
  return null;
}

function calculateCost(totalInput, totalCache, totalOutput, profileKey = 'gemini-4-neon') {
  const profile = PRICING_PROFILES[profileKey] || PRICING_PROFILES['gemini-4-neon'];
  const inCost = (totalInput / 1000000) * profile.inputPerM;
  const cacheCost = (totalCache / 1000000) * profile.cachePerM;
  const outCost = (totalOutput / 1000000) * profile.outputPerM;
  const totalUSD = inCost + cacheCost + outCost;
  const totalCNY = totalUSD * USD_TO_CNY;
  const cacheSavingsUSD = (totalCache / 1000000) * (profile.inputPerM - profile.cachePerM);
  const cacheSavingsCNY = cacheSavingsUSD * USD_TO_CNY;

  return {
    modelKey: profileKey,
    modelName: profile.name,
    totalUSD: Number(totalUSD.toFixed(4)),
    totalCNY: Number(totalCNY.toFixed(2)),
    cacheSavingsUSD: Number(cacheSavingsUSD.toFixed(4)),
    cacheSavingsCNY: Number(cacheSavingsCNY.toFixed(2)),
    rates: profile,
  };
}

function parseTranscriptData(raw, modelKey = 'gemini-4-neon') {
  const lines = raw.split('\n').filter(Boolean);
  const steps = [];
  for (const line of lines) {
    try {
      steps.push(JSON.parse(line));
    } catch (_) {}
  }

  let grandTotal = 0;
  let totalInput = 0;
  let totalCache = 0;
  let totalOutput = 0;
  let lastInput = 0;
  let lastCache = 0;
  let lastOutput = 0;

  const turns = [];
  const trends = [];
  const fileActivity = new Map();
  const commands = [];
  const progCounts = new Map();
  const toolUsage = new Map();

  let prevContext = 0;

  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    const stepIdx = s.step_index !== undefined ? s.step_index : i;
    const time = s.created_at || '';

    // File activities
    if (s.tool_calls && Array.isArray(s.tool_calls)) {
      for (const tc of s.tool_calls) {
        const name = tc.name || '';
        toolUsage.set(name, (toolUsage.get(name) || 0) + 1);

        if (name === 'view_file' && tc.args?.AbsolutePath) {
          const p = tc.args.AbsolutePath;
          const cur = fileActivity.get(p) || { path: p, reads: 0, writes: 0, linesAdded: 0, linesDeleted: 0, lastStep: stepIdx };
          cur.reads += 1;
          cur.lastStep = stepIdx;
          fileActivity.set(p, cur);
        } else if (name === 'write_to_file' && tc.args?.TargetFile) {
          const p = tc.args.TargetFile;
          const cur = fileActivity.get(p) || { path: p, reads: 0, writes: 0, linesAdded: 0, linesDeleted: 0, lastStep: stepIdx };
          cur.writes += 1;
          cur.lastStep = stepIdx;
          const code = tc.args.CodeContent || '';
          cur.linesAdded += code.split('\n').length;
          fileActivity.set(p, cur);
        } else if (name === 'replace_file_content' && tc.args?.TargetFile) {
          const p = tc.args.TargetFile;
          const cur = fileActivity.get(p) || { path: p, reads: 0, writes: 0, linesAdded: 0, linesDeleted: 0, lastStep: stepIdx };
          cur.writes += 1;
          cur.lastStep = stepIdx;
          const rep = tc.args.ReplacementContent || '';
          const target = tc.args.TargetContent || '';
          cur.linesAdded += rep.split('\n').length;
          cur.linesDeleted += target.split('\n').length;
          fileActivity.set(p, cur);
        } else if (name === 'run_command' && tc.args?.CommandLine) {
          const cmd = tc.args.CommandLine;
          const prog = cmd.trim().split(/\s+/)[0].replace(/^.*\//, '');
          progCounts.set(prog, (progCounts.get(prog) || 0) + 1);

          let durationMs = null;
          let status = 'SUCCESS';
          let exitCode = 0;
          if (s.content && typeof s.content === 'string') {
            const m = s.content.match(/exited with code\s+(\d+)/i);
            if (m) {
              exitCode = Number(m[1]);
              status = exitCode === 0 ? 'SUCCESS' : 'ERROR';
            }
          }
          commands.push({
            step: stepIdx,
            cmd: cmd.length > 120 ? cmd.slice(0, 117) + '...' : cmd,
            program: prog,
            exitCode,
            status,
            durationMs,
            time,
          });
        }
      }
    }

    // Token metrics
    const inp = Number(s.input_tokens) || 0;
    const out = Number(s.output_tokens) || 0;
    const cache = Number(s.cache_read_tokens) || 0;
    const turnTotal = inp + out + cache;

    if (turnTotal > 0) {
      grandTotal += turnTotal;
      totalInput += inp;
      totalOutput += out;
      totalCache += cache;
      lastInput = inp;
      lastOutput = out;
      lastCache = cache;

      const currentContext = inp + cache;
      const drop = prevContext > 0 && currentContext < prevContext * 0.85;
      const isCompression = drop || (s.content && /\[ACP\] Compressed/i.test(s.content));

      trends.push({
        step: stepIdx,
        context: currentContext,
        input: inp,
        cache,
        output: out,
        hasCompression: isCompression,
        dropAmount: drop ? prevContext - currentContext : 0,
        time,
      });
      prevContext = currentContext;

      turns.push({
        step: stepIdx,
        type: s.type || 'STEP',
        input: inp,
        cache,
        output: out,
        total: turnTotal,
        hitRate: (inp + cache) > 0 ? ((cache / (inp + cache)) * 100).toFixed(1) : '0.0',
        time,
      });
    }
  }

  const currentContext = lastInput + lastCache;
  const lastHitRate = currentContext > 0 ? ((lastCache / currentContext) * 100).toFixed(1) : '0.0';
  const overallHitRate = (totalInput + totalCache) > 0
    ? ((totalCache / (totalInput + totalCache)) * 100).toFixed(1)
    : '0.0';

  // Measured generation speed (TPS)
  const stepMap = new Map();
  for (const s of steps) {
    if (s.step_index !== undefined) stepMap.set(s.step_index, s);
  }
  const measuredSpeeds = [];
  for (const s of steps) {
    const outT = Number(s.output_tokens) || 0;
    if (outT <= 0 || !s.created_at || s.step_index === undefined) continue;
    const next = stepMap.get(s.step_index + 1);
    if (next && next.created_at && (next.type === 'GENERIC' || next.type === 'TOOL_RESULT')) {
      const sec = (new Date(next.created_at).getTime() - new Date(s.created_at).getTime()) / 1000;
      if (sec >= 1.0) {
        const sp = outT / sec;
        if (sp >= 10 && sp <= 180) measuredSpeeds.push(sp);
      }
    }
  }
  let speedValue = 48.0;
  if (measuredSpeeds.length > 0) {
    const recent = measuredSpeeds.slice(-5);
    speedValue = recent.reduce((a, b) => a + b, 0) / recent.length;
  }
  const speedStr = `~${speedValue.toFixed(1)} t/s`;

  // 6-Category Breakdown estimation (character-weighted)
  let toolChars = 0, userChars = 0, thinkingChars = 0, assistantChars = 0, systemChars = 0, summaryChars = 0;
  for (const s of steps) {
    const stype = s.type;
    const content = typeof s.content === 'string' ? s.content : '';
    const tcalls = Array.isArray(s.tool_calls) ? s.tool_calls : [];
    if (s.thinking) thinkingChars += String(s.thinking).length;
    if (tcalls.length > 0) {
      for (const tc of tcalls) toolChars += tc.args ? JSON.stringify(tc.args).length : 0;
    }
    if (stype === 'USER_INPUT') userChars += content.length;
    else if (stype === 'PLANNER_RESPONSE') assistantChars += content.length;
    else if (stype === 'GENERIC' || stype === 'TOOL_RESULT') toolChars += content.length;
    else if (stype === 'CONVERSATION_SUMMARY' || stype === 'SUMMARY') summaryChars += content.length;
    else systemChars += content.length;
  }
  const totalMeasuredChars = toolChars + userChars + thinkingChars + assistantChars + systemChars + summaryChars;
  let bdTools, bdSystem, bdThinking, bdAssistant, bdUser, bdSummaries;
  if (totalMeasuredChars > 0 && currentContext > 0) {
    const baselineSys = Math.min(Math.round(currentContext * 0.25), 14000);
    const rem = Math.max(0, currentContext - baselineSys);
    bdTools = Math.round(rem * (toolChars / totalMeasuredChars));
    bdThinking = Math.round(rem * (thinkingChars / totalMeasuredChars));
    bdAssistant = Math.round(rem * (assistantChars / totalMeasuredChars));
    bdUser = Math.round(rem * (userChars / totalMeasuredChars));
    bdSummaries = Math.round(rem * (summaryChars / totalMeasuredChars));
    bdSystem = Math.max(0, currentContext - (bdTools + bdThinking + bdAssistant + bdUser + bdSummaries));
  } else {
    bdTools = Math.round(currentContext * 0.42);
    bdSystem = Math.round(currentContext * 0.22);
    bdThinking = Math.round(currentContext * 0.15);
    bdAssistant = Math.round(currentContext * 0.11);
    bdUser = Math.round(currentContext * 0.06);
    bdSummaries = Math.max(0, currentContext - (bdTools + bdSystem + bdThinking + bdAssistant + bdUser));
  }

  const breakdown = {
    tools: bdTools,
    system: bdSystem,
    thinking: bdThinking,
    assistant: bdAssistant,
    user: bdUser,
    summaries: bdSummaries,
    toolsPct: currentContext > 0 ? ((bdTools / currentContext) * 100).toFixed(1) : '42.0',
    systemPct: currentContext > 0 ? ((bdSystem / currentContext) * 100).toFixed(1) : '22.0',
    thinkingPct: currentContext > 0 ? ((bdThinking / currentContext) * 100).toFixed(1) : '15.0',
    assistantPct: currentContext > 0 ? ((bdAssistant / currentContext) * 100).toFixed(1) : '11.0',
    userPct: currentContext > 0 ? ((bdUser / currentContext) * 100).toFixed(1) : '6.0',
    summariesPct: currentContext > 0 ? ((bdSummaries / currentContext) * 100).toFixed(1) : '4.0',
  };

  const cost = calculateCost(totalInput, totalCache, totalOutput, modelKey);

  // File aggregation
  const files = Array.from(fileActivity.values()).sort((a, b) => (b.reads + b.writes) - (a.reads + a.writes));
  const fileStats = {
    totalFiles: files.length,
    totalReads: files.reduce((acc, f) => acc + f.reads, 0),
    totalWrites: files.reduce((acc, f) => acc + f.writes, 0),
    linesAdded: files.reduce((acc, f) => acc + f.linesAdded, 0),
    linesDeleted: files.reduce((acc, f) => acc + f.linesDeleted, 0),
  };

  // Command aggregation
  const sortedProgs = Array.from(progCounts.entries()).sort((a, b) => b[1] - a[1]);
  const cmdStats = {
    totalCommands: commands.length,
    successCount: commands.filter((c) => c.status === 'SUCCESS').length,
    errorCount: commands.filter((c) => c.status === 'ERROR').length,
    topPrograms: sortedProgs.slice(0, 6).map(([prog, count]) => ({ prog, count })),
  };

  return {
    connected: true,
    summary: {
      grandTotal,
      totalInput,
      totalCache,
      totalOutput,
      lastInput,
      lastCache,
      lastOutput,
      currentContext,
      contextPct: ((currentContext / 1048576) * 100).toFixed(1),
      lastHitRate,
      overallHitRate,
      speedStr,
      turnsCount: turns.length,
      breakdown,
      cost,
    },
    trends,
    files,
    fileStats,
    commands: commands.reverse(),
    cmdStats,
    turns: turns.reverse(),
    availableModels: Object.entries(PRICING_PROFILES).map(([k, v]) => ({ key: k, name: v.name })),
  };
}

function getStatsForConversation(convId, modelKey = 'gemini-4-neon') {
  const transcriptPath = findTranscriptFile(convId);
  if (!transcriptPath || !existsSync(transcriptPath)) {
    return {
      connected: false,
      message: '未找到会话日志数据',
      summary: null,
      trends: [],
      files: [],
      commands: [],
      turns: [],
    };
  }
  try {
    const stat = statSync(transcriptPath);
    const cached = fileStatCache.get(transcriptPath);
    if (cached && cached.mtimeMs === stat.mtimeMs && cached.result) {
      if (cached.result.summary?.cost?.modelKey !== modelKey) {
        const sum = cached.result.summary;
        sum.cost = calculateCost(sum.totalInput, sum.totalCache, sum.totalOutput, modelKey);
      }
      return cached.result;
    }

    const raw = readFileSync(transcriptPath, 'utf8');
    const result = parseTranscriptData(raw, modelKey);
    fileStatCache.set(transcriptPath, {
      mtimeMs: stat.mtimeMs,
      result,
    });
    return result;
  } catch (err) {
    return { connected: false, error: err.message };
  }
}

// ==================== 5. SIDECAR APP & ROUTES ====================
const app = new SidecarApp();
const readLocal = (name) => readFileSync(join(HERE, name), 'utf8');

app.page('/', () => readLocal('index.html'));
app.api('/app.js', () => new Response(readLocal('app.js'), {
  contentType: 'application/javascript',
  headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate' },
}), 'GET');
app.api('/styles.css', () => new Response(readLocal('styles.css'), { contentType: 'text/css' }), 'GET');

// --- Token APIs ---
app.api('/api/stats', (query) => {
  const convId = query?.conversationId;
  const modelKey = query?.model || 'gemini-4-neon';
  return getStatsForConversation(convId, modelKey);
}, 'GET');

// --- Floating Token Capsule APIs ---
app.api('/api/capsule/settings', () => {
  return { ...loadCapsuleSettings(), cdpConnected: !!getDevToolsPort() };
}, 'GET');

app.api('/api/capsule/save', async (body) => {
  const cur = loadCapsuleSettings();
  const next = {
    enabled: body?.enabled !== undefined ? !!body.enabled : cur.enabled,
    modelKey: typeof body?.modelKey === 'string' && PRICING_PROFILES[body.modelKey] ? body.modelKey : cur.modelKey,
    resetSeq: body?.resetPos ? (cur.resetSeq || 0) + 1 : (cur.resetSeq || 0),
  };
  saveCapsuleSettings(next);
  await runCdpInjectionLoop();
  return { ok: true, settings: next };
}, 'POST');

// --- UI zh-CN APIs ---
app.api('/api/zh/state', () => {
  const settings = loadZhSettings();
  const dict = loadZhDict();
  const port = getDevToolsPort();
  return {
    enabled: settings.enabled,
    customDict: settings.customDict || {},
    customWordCount: Object.keys(settings.customDict || {}).length,
    builtInWordCount: Object.keys(dict.exact || {}).length,
    cdpConnected: !!port,
  };
}, 'GET');

app.api('/api/zh/toggle', (body) => {
  const settings = loadZhSettings();
  settings.enabled = body?.enabled !== undefined ? !!body.enabled : !settings.enabled;
  saveZhSettings(settings);
  runCdpInjectionLoop();
  return { ok: true, enabled: settings.enabled };
}, 'POST');

app.api('/api/zh/custom-dict/set', (body) => {
  if (!body || !body.en || !body.zh) return { ok: false, error: '缺少词条参数' };
  const settings = loadZhSettings();
  if (!settings.customDict) settings.customDict = {};
  settings.customDict[body.en.trim()] = body.zh.trim();
  saveZhSettings(settings);
  runCdpInjectionLoop();
  return { ok: true, customDict: settings.customDict };
}, 'POST');

app.api('/api/zh/custom-dict/delete', (body) => {
  if (!body || !body.en) return { ok: false, error: '缺少 en 参数' };
  const settings = loadZhSettings();
  if (settings.customDict) delete settings.customDict[body.en.trim()];
  saveZhSettings(settings);
  runCdpInjectionLoop();
  return { ok: true, customDict: settings.customDict };
}, 'POST');

// --- Background Wallpaper APIs ---
app.api('/api/wallpaper/settings', () => {
  const s = loadWpSettings();
  const hasUploaded = !!(s.uploadedFile && existsSync(join(WP_DATA_DIR, s.uploadedFile)));
  return { ...s, hasUploaded, presets: WP_PRESETS };
}, 'GET');

app.api('/api/wallpaper/save', async (body) => {
  if (!body) return { ok: false };
  const cur = loadWpSettings();
  const next = { ...cur, ...body };
  saveWpSettings(next);
  await runCdpInjectionLoop();
  return { ok: true, settings: next };
}, 'POST');

app.api('/api/wallpaper/upload', async (body) => {
  const dataUrl = String(body?.dataUrl || body?.data || '');
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return { ok: false, error: '无效的图片格式' };
  try {
    const mime = match[1].toLowerCase();
    const buf = Buffer.from(match[2], 'base64');
    if (buf.length > 25 * 1024 * 1024) return { ok: false, error: '图片体积不能超过 25MB' };

    const extMap = {
      'image/png': '.png',
      'image/jpeg': '.jpg',
      'image/webp': '.webp',
      'image/gif': '.gif',
      'image/svg+xml': '.svg',
      'image/avif': '.avif',
    };
    const ext = extMap[mime] || extname(String(body.filename || '')) || '.png';
    const targetName = `wallpaper${ext}`;
    const targetPath = join(WP_DATA_DIR, targetName);

    mkdirSync(WP_DATA_DIR, { recursive: true });
    writeFileSync(targetPath, buf);

    const s = loadWpSettings();
    s.enabled = true;
    s.mode = 'uploaded';
    s.uploadedFile = targetName;
    saveWpSettings(s);
    await runCdpInjectionLoop();
    return { ok: true, filename: targetName, settings: s };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}, 'POST');

// --- Billion-Context APIs ---
app.api('/api/bili/status', async () => {
  try {
    const res = await fetch('http://127.0.0.1:8787/__bili/', { method: 'HEAD', signal: AbortSignal.timeout(1500) });
    return { running: res.ok || res.status < 500, url: 'http://127.0.0.1:8787/__bili/' };
  } catch (_) {
    return { running: false, url: 'http://127.0.0.1:8787/__bili/' };
  }
}, 'GET');

app.api('/api/bili/restart', () => {
  try {
    execSync('systemctl --user restart bili', { stdio: 'ignore' });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}, 'POST');

app.run();
