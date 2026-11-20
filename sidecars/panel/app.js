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

// ==================== 1. APP SWITCHING ====================
const appTabs = document.querySelectorAll('.app-tab');
const appViews = document.querySelectorAll('.app-view');

function switchApp(appName) {
  appTabs.forEach((t) => t.classList.toggle('active', t.dataset.app === appName));
  appViews.forEach((v) => v.classList.toggle('active', v.id === `view-${appName}`));
  localStorage.setItem('ag_hub_last_app', appName);

  if (appName === 'token') fetchTokenStats();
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

const subtabs = document.querySelectorAll('.token-subtab');
const subpanes = document.querySelectorAll('.token-pane');

subtabs.forEach((st) => {
  st.addEventListener('click', () => {
    tokenSubtab = st.dataset.sub;
    subtabs.forEach((t) => t.classList.toggle('active', t.dataset.sub === tokenSubtab));
    subpanes.forEach((p) => p.classList.toggle('active', p.id === `token-sub-${tokenSubtab}`));
  });
});

document.getElementById('model-select')?.addEventListener('change', (e) => {
  currentModel = e.target.value;
  fetchTokenStats();
});

async function fetchTokenStats() {
  try {
    const res = await apiFetch(`/api/stats?model=${currentModel}`);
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
            const timeStr = t.time ? t.time.slice(11, 19) : '';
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
  const maxVal = Math.max(...trends.map((t) => t.context), 1);
  const w = container.clientWidth || 300;
  const h = container.clientHeight || 160;

  const stepW = Math.max(4, Math.floor((w - 20) / trends.length));
  let svg = `<svg width="100%" height="100%" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">`;

  // Draw bars
  trends.forEach((t, i) => {
    const barH = Math.round((t.context / maxVal) * (h - 25));
    const x = 10 + i * stepW;
    const y = h - barH - 5;
    const color = t.hasCompression ? '#10b981' : '#6366f1';
    svg += `<rect x="${x}" y="${y}" width="${Math.max(2, stepW - 2)}" height="${barH}" fill="${color}" opacity="0.85" rx="1" />`;
    if (t.hasCompression) {
      svg += `<text x="${x + stepW / 2}" y="${Math.max(12, y - 4)}" font-size="9" fill="#10b981" text-anchor="middle">📦</text>`;
    }
  });

  svg += '</svg>';
  container.innerHTML = svg;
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
