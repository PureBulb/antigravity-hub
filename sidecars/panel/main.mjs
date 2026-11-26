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

    let detectedColorScheme = 'dark';
    for (const page of pages) {
      if (!page.webSocketDebuggerUrl) continue;
      try {
        const cs = await cdpEval(page.webSocketDebuggerUrl, 'getComputedStyle(document.documentElement).colorScheme', 1500).catch(() => null);
        if (cs === 'light' || cs === 'dark') detectedColorScheme = cs;
        if (zhScript) await cdpEval(page.webSocketDebuggerUrl, zhScript, 2000).catch(() => {});
        await cdpEval(page.webSocketDebuggerUrl, wpPageScript, 2000).catch(() => {});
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
  const overallHitRate = (totalInput + totalCache) > 0
    ? ((totalCache / (totalInput + totalCache)) * 100).toFixed(1)
    : '0.0';

  // 6-Category Breakdown estimation
  const bdTools = Math.round(currentContext * 0.42);
  const bdSystem = Math.round(currentContext * 0.22);
  const bdThinking = Math.round(currentContext * 0.15);
  const bdAssistant = Math.round(currentContext * 0.11);
  const bdUser = Math.round(currentContext * 0.06);
  const bdSummaries = Math.max(0, currentContext - (bdTools + bdSystem + bdThinking + bdAssistant + bdUser));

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
      contextPct: ((currentContext / 1000000) * 100).toFixed(1),
      overallHitRate,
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
      result: result,
    });
    return result;
  } catch (err) {
    return { connected: false, error: err.message };
  }
}, 'GET');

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
