'use strict';
(() => {
  const panel = document.getElementById('traffic-stats');
  if (!panel) return;
  const pv = document.getElementById('traffic-pv');
  const uv = document.getElementById('traffic-uv');
  const status = document.getElementById('traffic-status');
  const canonical = 'https://momozi1996.github.io/ai-games/';
  const endpoint = 'https://bsz.iirose.cn/api';
  const identityKey = 'bsz-id';
  function message(state, text) {
    panel.dataset.state = state;
    status.textContent = text;
  }
  const production = location.origin === 'https://momozi1996.github.io' &&
    ['/ai-games/', '/ai-games/index.html'].includes(location.pathname);
  if (!production) {
    message('preview', '本地预览不计数 · 上线后显示');
    return;
  }
  if (navigator.globalPrivacyControl === true || navigator.doNotTrack === '1') {
    message('disabled', '已遵循浏览器隐私设置 · 未统计');
    return;
  }
  async function load() {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      // Match the provider's documented SDK, but render only validated numbers.
      const headers = { 'x-bsz-referer': canonical };
      let identity = null;
      try { identity = localStorage.getItem(identityKey); } catch { /* Storage may be disabled. */ }
      if (identity && identity.length <= 4096) headers.Authorization = `Bearer ${identity}`;
      const response = await fetch(endpoint, {
        method: 'POST', mode: 'cors', credentials: 'omit', cache: 'no-store',
        referrerPolicy: 'no-referrer', headers, signal: controller.signal
      });
      if (!response.ok) throw new Error('Statistics unavailable');
      const result = await response.json();
      const visits = result?.data?.page_pv;
      const visitors = result?.data?.page_uv;
      if (result?.success !== true || !Number.isSafeInteger(visits) || !Number.isSafeInteger(visitors) ||
          visits < 0 || visitors < 0 || visitors > visits) throw new Error('Invalid statistics');
      const nextIdentity = response.headers.get('Set-Bsz-Identity');
      if (nextIdentity && nextIdentity.length <= 4096) {
        try { localStorage.setItem(identityKey, nextIdentity); } catch { /* Do not fabricate a replacement identity. */ }
      }
      const format = new Intl.NumberFormat('zh-CN');
      pv.textContent = format.format(visits);
      uv.textContent = format.format(visitors);
      message('ready', '不蒜子 · 接入后累计');
    } catch {
      // A failed request must never become a guessed count or a misleading zero.
      message('unavailable', '统计暂不可用');
    } finally {
      clearTimeout(timeout);
    }
  }
  if (document.prerendering) document.addEventListener('prerenderingchange', () => void load(), { once: true });
  else void load();
})();
