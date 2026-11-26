// Antigravity Plugin Hub Controller

const apiFetch = (url, opts = {}) => {
  if (window.sidecar && typeof window.sidecar.fetch === 'function') {
    return window.sidecar.fetch(url, opts);
  }
  return fetch(url, opts);
};

function formatK(num) {
  if (num === undefined || num === null || isNaN(num)) return '0';
  if (num >= 1000000) return (num / 1000000).toFixed(2) + 'M';
  if (num >= 1000) return (num / 1000).toFixed(1) + 'k';
  return String(num);
}

function formatLocalTime(isoStr) {
  if (!isoStr) return '';
  try {
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return String(isoStr).slice(11, 19);
    return d.toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch (_) {
    return String(isoStr).slice(11, 19);
  }
}

function formatLocalDateTime(isoStr) {
  if (!isoStr) return '';
  try {
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return String(isoStr);
    const M = String(d.getMonth() + 1).padStart(2, '0');
    const D = String(d.getDate()).padStart(2, '0');
    const t = d.toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    return `${M}-${D} ${t}`;
  } catch (_) {
    return String(isoStr);
  }
}

// ==================== 1. APP SWITCHING ====================
const appTabs = document.querySelectorAll('.app-tab');
const appViews = document.querySelectorAll('.app-view');

function switchApp(appName) {
  appTabs.forEach((t) => t.classList.toggle('active', t.dataset.app === appName));
  appViews.forEach((v) => v.classList.toggle('active', v.id === `view-${appName}`));
  localStorage.setItem('ag_hub_last_app', appName);

  if (appName === 'token') { fetchTokenStats(); fetchCapsuleSettings(); }
  else if (appName === 'zh') fetchZhState();
  else if (appName === 'wallpaper') fetchWpSettings();
  else if (appName === 'bili') checkBiliStatus();
}

appTabs.forEach((tab) => {
  tab.addEventListener('click', () => switchApp(tab.dataset.app));
});

document.getElementById('btn-reload')?.addEventListener('click', () => window.location.reload());

// ==================== 2. TOKEN MONITOR MODULE ====================
let currentModel = 'gemini-4-neon';
let tokenSubtab = 'overview';
let cachedTrends = null;

const subtabs = document.querySelectorAll('.token-subtab');
const subpanes = document.querySelectorAll('.token-pane');

subtabs.forEach((st) => {
  st.addEventListener('click', () => {
    tokenSubtab = st.dataset.sub;
    subtabs.forEach((t) => t.classList.toggle('active', t.dataset.sub === tokenSubtab));
    subpanes.forEach((p) => p.classList.toggle('active', p.id === `token-sub-${tokenSubtab}`));
    if (tokenSubtab === 'trends' && cachedTrends) {
      setTimeout(() => renderTrendChart(cachedTrends), 10);
    }
  });
});

window.addEventListener('resize', () => {
  if (tokenSubtab === 'trends' && cachedTrends) {
    renderTrendChart(cachedTrends);
  }
});

document.getElementById('model-select')?.addEventListener('change', (e) => {
  currentModel = e.target.value;
  fetchTokenStats();
  apiFetch('/api/capsule/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ modelKey: currentModel }),
  }).catch(() => {});
});

async function fetchCapsuleSettings() {
  try {
    const res = await apiFetch('/api/capsule/settings');
    const data = await res.json();
    const toggle = document.getElementById('capsule-toggle');
    if (toggle) toggle.checked = data.enabled !== false;
    if (data.modelKey && document.getElementById('model-select')) {
      currentModel = data.modelKey;
      document.getElementById('model-select').value = data.modelKey;
    }
  } catch (_) {}
}

document.getElementById('capsule-toggle')?.addEventListener('change', async (e) => {
  await apiFetch('/api/capsule/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled: e.target.checked }),
  });
});

document.getElementById('btn-capsule-reset')?.addEventListener('click', async () => {
  await apiFetch('/api/capsule/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ resetPos: true }),
  });
});

async function fetchTokenStats() {
  try {
    const urlParams = new URLSearchParams(window.location.search);
    const convId = urlParams.get('conversationId') || '';
    const query = new URLSearchParams({ model: currentModel });
    if (convId) query.set('conversationId', convId);
    const res = await apiFetch(`/api/stats?${query.toString()}`);
    const data = await res.json();
    if (!data.connected || !data.summary) return;

    const s = data.summary;
    // Costs
    if (s.cost) {
      document.getElementById('cost-usd').textContent = `$${s.cost.totalUSD.toFixed(2)}`;
      document.getElementById('cost-cny').textContent = `≈ ¥${s.cost.totalCNY.toFixed(2)}`;
      document.getElementById('cost-saved').textContent = `省 $${s.cost.cacheSavingsUSD.toFixed(2)}`;
    }

    // KPIs
    document.getElementById('val-total').textContent = formatK(s.grandTotal);
    document.getElementById('val-input').textContent = formatK(s.totalInput);
    document.getElementById('val-cache').textContent = formatK(s.totalCache);
    document.getElementById('val-output').textContent = formatK(s.totalOutput);
    document.getElementById('val-hitrate').textContent = `${s.overallHitRate}%`;
    document.getElementById('val-last-hitrate').textContent = `${((s.lastCache / (s.lastInput + s.lastCache || 1)) * 100).toFixed(1)}%`;
    document.getElementById('val-context').textContent = `${formatK(s.currentContext)} (${s.contextPct}%)`;

    // 6-Category Breakdown
    if (s.breakdown) {
      const b = s.breakdown;
      const bar = document.getElementById('context-bar');
      bar.children[0].style.width = `${b.toolsPct}%`;
      bar.children[1].style.width = `${b.systemPct}%`;
      bar.children[2].style.width = `${b.thinkingPct}%`;
      bar.children[3].style.width = `${b.assistantPct}%`;
      bar.children[4].style.width = `${b.userPct}%`;
      bar.children[5].style.width = `${b.summariesPct}%`;

      document.getElementById('bd-tools').textContent = `${b.toolsPct}%`;
      document.getElementById('bd-sys').textContent = `${b.systemPct}%`;
      document.getElementById('bd-think').textContent = `${b.thinkingPct}%`;
      document.getElementById('bd-asst').textContent = `${b.assistantPct}%`;
      document.getElementById('bd-user').textContent = `${b.userPct}%`;
      document.getElementById('bd-sum').textContent = `${b.summariesPct}%`;
    }

    // Trends Chart
    if (data.trends && data.trends.length > 0) {
      cachedTrends = data.trends;
      renderTrendChart(data.trends);
    }

    // Files List
    if (data.files) {
      document.getElementById('file-count').textContent = data.fileStats?.totalFiles || data.files.length;
      document.getElementById('file-add').textContent = `+${data.fileStats?.linesAdded || 0}`;
      document.getElementById('file-del').textContent = `-${data.fileStats?.linesDeleted || 0}`;

      const fContainer = document.getElementById('file-list');
      fContainer.innerHTML = data.files.slice(0, 15).map((f) => `
        <div class="p-2 rounded bg-slate-900 border border-slate-800 flex items-center justify-between text-xs">
          <div class="truncate max-w-[200px] text-slate-300 font-mono text-[11px]" title="${f.path}">${f.path.split('/').slice(-2).join('/')}</div>
          <div class="flex items-center gap-2 font-mono text-[10px]">
            <span class="text-slate-400">读 ${f.reads}</span>
            <span class="text-indigo-400">写 ${f.writes}</span>
            <span class="text-emerald-400">+${f.linesAdded}</span>
            <span class="text-rose-400">-${f.linesDeleted}</span>
          </div>
        </div>
      `).join('');
    }

    // Commands List
    if (data.commands) {
      document.getElementById('cmd-count').textContent = data.cmdStats?.totalCommands || data.commands.length;
      const rate = data.cmdStats?.totalCommands ? Math.round((data.cmdStats.successCount / data.cmdStats.totalCommands) * 100) : 100;
      document.getElementById('cmd-rate').textContent = `${rate}%`;

      const cContainer = document.getElementById('command-list');
      cContainer.innerHTML = data.commands.slice(0, 15).map((c) => `
        <div class="p-2 rounded bg-slate-900 border border-slate-800 flex items-center justify-between text-xs">
          <div class="truncate max-w-[220px] font-mono text-slate-300 text-[11px]" title="${c.cmd}">${c.cmd}</div>
          <span class="px-1.5 py-0.5 rounded text-[10px] font-mono ${c.status === 'SUCCESS' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'}">
            ${c.status === 'SUCCESS' ? 'OK' : `ERR(${c.exitCode})`}
          </span>
        </div>
      `).join('');
    }

    // Turns List
    if (data.turns && Array.isArray(data.turns)) {
      const countEl = document.getElementById('turn-count');
      if (countEl) countEl.textContent = `共 ${data.turns.length} 轮`;

      const tContainer = document.getElementById('turn-list');
      if (tContainer) {
        if (data.turns.length === 0) {
          tContainer.innerHTML = '<div class="text-center py-6 text-slate-500 text-xs font-mono">暂无轮次记录</div>';
        } else {
          tContainer.innerHTML = data.turns.slice(0, 50).map((t) => {
            const timeStr = formatLocalTime(t.time);
            return `
              <div class="p-2 rounded bg-slate-900 border border-slate-800 flex items-center justify-between text-xs font-mono">
                <div class="flex items-center gap-2">
                  <span class="text-indigo-400 font-bold">#${t.step}</span>
                  <span class="text-slate-500 text-[10px]">${timeStr}</span>
                </div>
                <div class="text-slate-300 text-[11px]">入: ${formatK(t.input)} · 缓: ${formatK(t.cache)} · 出: ${formatK(t.output)}</div>
                <span class="px-1.5 py-0.5 rounded text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">${t.hitRate}%</span>
              </div>
            `;
          }).join('');
        }
      }
    }
  } catch (_) {}
}

function renderTrendChart(trends) {
  const container = document.getElementById('chart-container');
  if (!container) return;

  if (!trends || trends.length === 0) {
    container.innerHTML = '<div class="flex items-center justify-center h-full text-slate-500 text-xs font-mono">暂无趋势记录</div>';
    return;
  }

  const W = container.clientWidth || 320;
  const H = container.clientHeight || 192;

  const padLeft = 42;
  const padRight = 14;
  const padTop = 18;
  const padBottom = 26;
  const plotW = Math.max(10, W - padLeft - padRight);
  const plotH = Math.max(10, H - padTop - padBottom);

  const rawMax = Math.max(...trends.map((t) => t.context || 0), 1000);
  const maxVal = Math.ceil(rawMax * 1.05);

  // Y-axis grid lines and labels (0%, 25%, 50%, 75%, 100%)
  const yTicks = [0, 0.25, 0.5, 0.75, 1.0].map((r) => {
    const val = Math.round(maxVal * r);
    const y = padTop + plotH - r * plotH;
    return `
      <line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${(W - padRight).toFixed(1)}" y2="${y.toFixed(1)}" stroke="#1e293b" stroke-width="1" stroke-dasharray="${r === 0 ? 'none' : '3,3'}"/>
      <text x="${(padLeft - 6).toFixed(1)}" y="${(y + 3.5).toFixed(1)}" fill="#64748b" font-size="9" text-anchor="end" font-family="monospace">${formatK(val)}</text>
    `;
  }).join('');

  // X-axis step labels
  const N = trends.length;
  const xLabels = [];
  if (N === 1) {
    xLabels.push(`<text x="${(padLeft + plotW / 2).toFixed(1)}" y="${(padTop + plotH + 16).toFixed(1)}" fill="#64748b" font-size="9" text-anchor="middle" font-family="monospace">#${trends[0].step}</text>`);
  } else if (N > 1) {
    xLabels.push(`<text x="${padLeft.toFixed(1)}" y="${(padTop + plotH + 16).toFixed(1)}" fill="#64748b" font-size="9" text-anchor="start" font-family="monospace">#${trends[0].step}</text>`);
    const midIdx = Math.floor(N / 2);
    const midX = padLeft + (midIdx / (N - 1)) * plotW;
    xLabels.push(`<text x="${midX.toFixed(1)}" y="${(padTop + plotH + 16).toFixed(1)}" fill="#64748b" font-size="9" text-anchor="middle" font-family="monospace">#${trends[midIdx].step}</text>`);
    xLabels.push(`<text x="${(W - padRight).toFixed(1)}" y="${(padTop + plotH + 16).toFixed(1)}" fill="#64748b" font-size="9" text-anchor="end" font-family="monospace">#${trends[N - 1].step}</text>`);
  }

  // Coordinates
  const points = trends.map((t, i) => {
    const x = N === 1 ? padLeft + plotW / 2 : padLeft + (i / (N - 1)) * plotW;
    const y = padTop + plotH - ((t.context || 0) / maxVal) * plotH;
    return { x, y, t, i };
  });

  const pathD = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaD = `${pathD} L ${(W - padRight).toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${padLeft.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;

  // Compression indicators
  const compMarkers = points.filter((p) => p.t.hasCompression).map((p) => `
    <g>
      <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3" fill="#10b981" stroke="#0f172a" stroke-width="1.5"/>
      <text x="${p.x.toFixed(1)}" y="${Math.max(12, p.y - 5).toFixed(1)}" font-size="9" fill="#34d399" text-anchor="middle">📦</text>
    </g>
  `).join('');

  container.innerHTML = `
    <svg width="100%" height="100%" viewBox="0 0 ${W} ${H}" class="overflow-visible block">
      <defs>
        <linearGradient id="trend-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#818cf8" stop-opacity="0.32"/>
          <stop offset="95%" stop-color="#818cf8" stop-opacity="0.02"/>
        </linearGradient>
      </defs>
      ${yTicks}
      ${xLabels.join('')}
      <path d="${areaD}" fill="url(#trend-grad)"/>
      <path d="${pathD}" fill="none" stroke="#818cf8" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>
      ${compMarkers}
      <line id="chart-cursor-line" x1="0" y1="${padTop}" x2="0" y2="${padTop + plotH}" stroke="#38bdf8" stroke-width="1" stroke-dasharray="2,2" class="hidden"/>
      <circle id="chart-cursor-dot" cx="0" cy="0" r="4" fill="#38bdf8" stroke="#ffffff" stroke-width="1.5" class="hidden"/>
    </svg>
    <div id="chart-tooltip" class="pointer-events-none absolute hidden z-20 px-2.5 py-2 rounded-lg bg-slate-900/95 border border-indigo-500/30 shadow-xl backdrop-blur-md text-xs font-mono transition-opacity"></div>
  `;

  // Hover Interaction
  const hideTooltip = () => {
    const line = document.getElementById('chart-cursor-line');
    const dot = document.getElementById('chart-cursor-dot');
    const tip = document.getElementById('chart-tooltip');
    if (line) line.classList.add('hidden');
    if (dot) dot.classList.add('hidden');
    if (tip) tip.classList.add('hidden');
  };

  container.onmousemove = (e) => {
    const rect = container.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    if (mouseX < padLeft - 6 || mouseX > W - padRight + 6) {
      hideTooltip();
      return;
    }
    const ratio = Math.max(0, Math.min(1, (mouseX - padLeft) / plotW));
    const idx = Math.min(trends.length - 1, Math.max(0, Math.round(ratio * (trends.length - 1))));
    const p = points[idx];
    if (!p) return;

    const line = document.getElementById('chart-cursor-line');
    const dot = document.getElementById('chart-cursor-dot');
    const tip = document.getElementById('chart-tooltip');

    if (line) {
      line.setAttribute('x1', p.x.toFixed(1));
      line.setAttribute('x2', p.x.toFixed(1));
      line.classList.remove('hidden');
    }
    if (dot) {
      dot.setAttribute('cx', p.x.toFixed(1));
      dot.setAttribute('cy', p.y.toFixed(1));
      dot.classList.remove('hidden');
    }
    if (tip) {
      tip.classList.remove('hidden');
      const compHtml = p.t.hasCompression
        ? `<div class="text-emerald-400 font-semibold mt-1 flex items-center gap-1">📦 触发上下文压缩 ${p.t.dropAmount ? `(释放 -${formatK(p.t.dropAmount)})` : ''}</div>`
        : '';
      const timeStr = formatLocalDateTime(p.t.time);
      tip.innerHTML = `
        <div class="flex items-center justify-between gap-3 text-slate-400 border-b border-slate-800 pb-1 mb-1">
          <span class="text-indigo-400 font-bold">步数 #${p.t.step}</span>
          <span class="text-[10px] text-slate-500">${timeStr}</span>
        </div>
        <div class="text-sm font-bold text-white flex items-center gap-1.5">
          <span class="w-2 h-2 rounded-full bg-indigo-400"></span>${formatK(p.t.context)} <span class="text-[11px] font-normal text-slate-400">Tokens</span>
        </div>
        <div class="text-[10px] text-slate-300 mt-1 flex gap-2">
          <span>入: <b class="text-slate-200">${formatK(p.t.input)}</b></span>
          <span>缓: <b class="text-emerald-400">${formatK(p.t.cache)}</b></span>
          <span>出: <b class="text-indigo-300">${formatK(p.t.output)}</b></span>
        </div>
        ${compHtml}
      `;

      const tipW = 170;
      let left = p.x + 12;
      if (left + tipW > W) {
        left = p.x - tipW - 12;
      }
      left = Math.max(6, left);
      let top = Math.max(6, Math.min(H - 85, p.y - 30));
      tip.style.left = `${left}px`;
      tip.style.top = `${top}px`;
    }
  };

  container.onmouseleave = hideTooltip;
}

// ==================== 3. BILLION CONTEXT MODULE ====================
async function checkBiliStatus() {
  try {
    const res = await apiFetch('/api/bili/status');
    const data = await res.json();
    const dot = document.getElementById('bili-dot');
    const txt = document.getElementById('bili-status-text');
    if (data.running) {
      dot.className = 'w-2 h-2 rounded-full bg-emerald-500 animate-pulse';
      txt.textContent = 'Billion-Context (8787) 正常监听中';
    } else {
      dot.className = 'w-2 h-2 rounded-full bg-rose-500';
      txt.textContent = 'Billion-Context 未运行';
    }
  } catch (_) {}
}

document.getElementById('btn-restart-bili')?.addEventListener('click', async () => {
  const btn = document.getElementById('btn-restart-bili');
  btn.textContent = '重启中...';
  await apiFetch('/api/bili/restart', { method: 'POST' });
  setTimeout(() => {
    btn.textContent = '重启后台';
    const iframe = document.getElementById('bili-iframe');
    iframe.src = iframe.src;
    checkBiliStatus();
  }, 1200);
});

// ==================== 4. UI ZH-CN MODULE ====================
async function fetchZhState() {
  try {
    const res = await apiFetch('/api/zh/state');
    const data = await res.json();
    document.getElementById('zh-toggle').checked = !!data.enabled;
    document.getElementById('zh-built-in').textContent = data.builtInWordCount ? `${data.builtInWordCount}+` : '3000+';
    document.getElementById('zh-custom-count').textContent = data.customWordCount || 0;

    const list = document.getElementById('zh-dict-list');
    const custom = data.customDict || {};
    const entries = Object.entries(custom);
    if (entries.length === 0) {
      list.innerHTML = '<div class="text-[11px] text-slate-500 py-2 text-center">暂无自定义词条</div>';
    } else {
      list.innerHTML = entries.map(([en, zh]) => `
        <div class="p-2 rounded bg-slate-900 border border-slate-800 flex items-center justify-between text-xs font-mono">
          <div><span class="text-slate-300">${en}</span> → <span class="text-indigo-400 font-sans">${zh}</span></div>
          <button class="text-slate-500 hover:text-rose-400 px-1 text-xs" onclick="deleteZhWord('${en}')">✕</button>
        </div>
      `).join('');
    }
  } catch (_) {}
}

document.getElementById('zh-toggle')?.addEventListener('change', async (e) => {
  await apiFetch('/api/zh/toggle', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled: e.target.checked }),
  });
});

document.getElementById('zh-btn-add')?.addEventListener('click', async () => {
  const enInput = document.getElementById('zh-input-en');
  const zhInput = document.getElementById('zh-input-zh');
  const en = enInput.value.trim();
  const zh = zhInput.value.trim();
  if (!en || !zh) return;

  await apiFetch('/api/zh/custom-dict/set', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ en, zh }),
  });
  enInput.value = '';
  zhInput.value = '';
  fetchZhState();
});

window.deleteZhWord = async (en) => {
  await apiFetch('/api/zh/custom-dict/delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ en }),
  });
  fetchZhState();
};

// ==================== 5. BG-WALLPAPER MODULE ====================
let wpSliderTimer = null;
function saveWpSlider(patch) {
  clearTimeout(wpSliderTimer);
  wpSliderTimer = setTimeout(() => {
    apiFetch('/api/wallpaper/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
  }, 100);
}

async function fetchWpSettings() {
  try {
    const res = await apiFetch('/api/wallpaper/settings');
    const s = await res.json();
    document.getElementById('wp-toggle').checked = !!s.enabled;
    document.getElementById('wp-range-opacity').value = Math.round(s.opacity * 100);
    document.getElementById('wp-val-opacity').textContent = `${Math.round(s.opacity * 100)}%`;
    document.getElementById('wp-range-blur').value = s.blur;
    document.getElementById('wp-val-blur').textContent = `${s.blur}px`;
    document.getElementById('wp-range-surface').value = s.surfaceOpacity;
    document.getElementById('wp-val-surface').textContent = `${s.surfaceOpacity}%`;

    document.querySelectorAll('.wp-preset-btn').forEach((btn) => {
      btn.classList.toggle('active', s.mode === 'preset' && btn.dataset.preset === s.presetId);
    });

    const statusEl = document.getElementById('wp-uploaded-status');
    const useUploadedBtn = document.getElementById('wp-btn-use-uploaded');
    if (s.hasUploaded) {
      if (useUploadedBtn) {
        useUploadedBtn.classList.remove('hidden');
        useUploadedBtn.classList.toggle('bg-indigo-600', s.mode === 'uploaded');
        useUploadedBtn.classList.toggle('text-white', s.mode === 'uploaded');
      }
      if (statusEl) {
        statusEl.textContent = s.mode === 'uploaded' ? `✓ 当前正在使用已上传壁纸 (${s.uploadedFile})` : `已保存本地壁纸: ${s.uploadedFile}`;
        statusEl.className = s.mode === 'uploaded' ? 'text-[11px] text-emerald-400 font-medium' : 'text-[11px] text-slate-400';
      }
    } else {
      if (useUploadedBtn) useUploadedBtn.classList.add('hidden');
      if (statusEl) {
        statusEl.textContent = '支持 PNG / JPG / WEBP / GIF（最大 25MB）';
        statusEl.className = 'text-[11px] text-slate-400';
      }
    }
  } catch (_) {}
}

document.getElementById('wp-toggle')?.addEventListener('change', async (e) => {
  await apiFetch('/api/wallpaper/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled: e.target.checked }),
  });
});

document.querySelectorAll('.wp-preset-btn').forEach((btn) => {
  btn.addEventListener('click', async () => {
    document.querySelectorAll('.wp-preset-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    await apiFetch('/api/wallpaper/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'preset', presetId: btn.dataset.preset }),
    });
    fetchWpSettings();
  });
});

document.getElementById('wp-btn-use-uploaded')?.addEventListener('click', async () => {
  document.querySelectorAll('.wp-preset-btn').forEach((b) => b.classList.remove('active'));
  await apiFetch('/api/wallpaper/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'uploaded' }),
  });
  fetchWpSettings();
});

document.getElementById('wp-range-opacity')?.addEventListener('input', (e) => {
  document.getElementById('wp-val-opacity').textContent = `${e.target.value}%`;
  saveWpSlider({ opacity: Number(e.target.value) / 100 });
});

document.getElementById('wp-range-blur')?.addEventListener('input', (e) => {
  document.getElementById('wp-val-blur').textContent = `${e.target.value}px`;
  saveWpSlider({ blur: Number(e.target.value) });
});

document.getElementById('wp-range-surface')?.addEventListener('input', (e) => {
  document.getElementById('wp-val-surface').textContent = `${e.target.value}%`;
  saveWpSlider({ surfaceOpacity: Number(e.target.value) });
});

document.getElementById('wp-file-input')?.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  const statusEl = document.getElementById('wp-uploaded-status');
  if (statusEl) statusEl.textContent = '正在上传并应用壁纸...';
  reader.onload = async () => {
    await apiFetch('/api/wallpaper/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: file.name, dataUrl: reader.result }),
    });
    fetchWpSettings();
  };
  reader.readAsDataURL(file);
});

// ==================== 6. INITIALIZATION & POLLING ====================
const initialApp = localStorage.getItem('ag_hub_last_app') || 'token';
switchApp(initialApp);

// Visibility-aware polling
setInterval(() => {
  if (document.hidden) return;
  const activeApp = localStorage.getItem('ag_hub_last_app') || 'token';
  if (activeApp === 'token') fetchTokenStats();
}, 2500);
