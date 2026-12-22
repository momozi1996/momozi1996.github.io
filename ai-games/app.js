'use strict';
(() => {
  const $ = selector => document.querySelector(selector);
  const data = window.ARCADE_DATA;
  if (!data || !Array.isArray(data.games) || !Array.isArray(data.prompts)) {
    $('#empty-state').hidden = false;
    $('#empty-state h3').textContent = '游戏数据未能加载';
    $('#empty-state p').textContent = '请刷新页面，或通过页脚的 GitHub 数据来源查看目录。';
    $('#load-more').hidden = true;
    return;
  }
  const { games, prompts, meta } = data;
  const gameMap = new Map(games.map(game => [game.id, game]));
  const promptMap = new Map(prompts.map(prompt => [prompt.id, prompt]));
  const curated = ['c1-002', 'c1-007', 'c6-003', 'c2-007', 'c1-003', 'c1-009', 'c2-003', 'c3-018', 'c3-017', 'c3-006', 'c4-014', 'c3-001', 'c3-020'];
  const featured = curated.slice(0, 10);
  const storageKey = 'momozi-ai-arcade-favorites-v1';
  let saved = [];
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) || '[]');
    if (Array.isArray(stored)) saved = stored.filter(id => typeof id === 'string' && gameMap.has(id));
  } catch { /* Favorites remain usable in memory when storage is unavailable. */ }
  const modelNames = ['GPT-6.3 Astra', 'GPT-Ada', 'Claude Opus 5.6'];
  const modelLabel = value => value === 'Claude Opus 5.6' ? 'Opus 5.6' : value;
  const modelOf = item => item.modelFamily || item.model;
  const entryLabel = game => ({ download: '查看下载入口', store: '查看商店', source: '查看源码', portal: '查看项目' }[game.entryType] || (game.available ? '前往游戏' : '查看入口'));
  const entryBadge = game => ({ download: '下载入口 · 非即时游戏', store: '商店入口 · 非浏览器试玩', source: '源码入口 · 非即时游戏', portal: '项目 / 合集 · 未逐项试玩' }[game.entryType] || '访问受限 / 待确认');
  const state = { view: 'games', category: 'all', model: 'all', collection: 'all', sort: 'curated', query: '',
    onlyAvailable: false, savedOnly: false, limit: 24, saved: new Set(saved), hero: 0, selectedGame: null };
  let currentResults = [];
  let toastTimer;
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const carousel = { interval: 6000, paused: motionQuery.matches, hovered: false, focused: false, visible: true, allowReducedMotion: false };
  const copyStates = new WeakMap();
  let heroTimer;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const url = value => {
    try { const parsed = new URL(value); return ['http:', 'https:'].includes(parsed.protocol) ? esc(parsed.href) : ''; }
    catch { return ''; }
  };
  const imagePath = game => /^\.\/assets\/screenshots\/c\d+-\d+\.webp$/.test(game.image || '') ? esc(game.image) : '';
  const icon = name => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const external = (href, label, className = '') => url(href) ? `<a class="${className}" href="${url(href)}" target="_blank" rel="noopener noreferrer">${label}</a>` : '';
  const titleParts = game => { const match = game.title.match(/^(.*?)（(.*?)）$/); return match ? [match[1], match[2]] : [game.title, game.tags.join(' / ')]; };
  const missing = (label = '源仓库暂无实机截图', game = null) => `<div class="image-missing${game ? ' designed-cover' : ''}">${game ? `<span class="cover-index">${esc(game.id.toUpperCase())} / COMMUNITY FILE</span>${icon('pad')}<b>${esc(game.tags[0] || '探索')}</b><span class="cover-model">${esc(modelLabel(game.model))}</span>` : '<b>NO PREVIEW</b>'}<span class="cover-disclaimer">${esc(label)}</span></div>`;
  const snapshot = game => game.available ? '收录时可访问' : game.status;
  const tags = game => game.tags.map(tag => `<span>${esc(tag)}</span>`).join('');
  const featuredRank = id => curated.includes(id) ? curated.indexOf(id) : 999;
  function notify(message) {
    clearTimeout(toastTimer); $('#toast').textContent = message; $('#toast').classList.add('visible');
    toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 2600);
  }
  function updateSaved() {
    $('#saved-count').textContent = state.saved.size;
    try { localStorage.setItem(storageKey, JSON.stringify([...state.saved])); }
    catch { notify('已收藏（当前浏览器不允许保存，刷新后可能丢失）'); }
  }
  function heroTile(game, main = false) {
    const [title, subtitle] = titleParts(game);
    return `<button class="hero-tile" data-game="${game.id}" aria-label="查看 ${esc(game.title)} 的详情">
      ${imagePath(game) ? `<img src="${imagePath(game)}" alt="${esc(game.title)} 实机截图" ${main ? 'fetchpriority="high"' : ''}>` : missing()}
      <span class="hero-label">${main ? 'FEATURED WORLD' : game.tags.includes('竞速') ? 'RACING CLUB' : 'EXPLORE MORE'}</span>
      <div class="hero-caption"><div class="hero-kicker">${esc(game.tags.slice(0, 3).join(' / '))} · ${esc(modelLabel(game.model))}</div><h2>${esc(title)}</h2><p>${esc(subtitle)}${main ? ' · ' + esc(game.author || '社区收录') : ''}</p><span class="hero-play">${main ? '进入这个世界' : '探索'} ${icon('arrow')}</span></div></button>`;
  }
  function replaceHeroTile(container, html, animate) {
    container.querySelectorAll('.hero-exiting').forEach(tile => tile.remove());
    const previous = container.firstElementChild;
    container.insertAdjacentHTML('beforeend', html);
    if (previous) {
      if (animate && !motionQuery.matches) {
        previous.classList.add('hero-exiting'); previous.inert = true; previous.setAttribute('aria-hidden', 'true');
        setTimeout(() => previous.remove(), 280);
      } else previous.remove();
    }
  }
  function renderHero(animate = true) {
    replaceHeroTile($('#hero-main'), heroTile(gameMap.get(featured[state.hero]), true), animate);
    replaceHeroTile($('#hero-side-1'), heroTile(gameMap.get(featured[(state.hero + 1) % featured.length])), animate);
    replaceHeroTile($('#hero-side-2'), heroTile(gameMap.get(featured[(state.hero + 2) % featured.length])), animate);
    if (!$('#hero-tabs').children.length) {
      $('#hero-tabs').innerHTML = featured.map((id, i) => `<button data-hero="${i}" aria-label="精选 ${i + 1}：${esc(gameMap.get(id).title)}" aria-pressed="false">${i + 1}</button>`).join('');
    }
    $('#hero-tabs').querySelectorAll('button').forEach((button, i) => button.setAttribute('aria-pressed', i === state.hero));
    $('.showcase').dataset.currentSlide = state.hero + 1;
    syncCarouselControls();
  }
  function syncCarouselControls() {
    const button = $('#carousel-toggle');
    button.setAttribute('aria-pressed', carousel.paused);
    button.setAttribute('aria-label', carousel.paused ? '恢复自动轮播' : '暂停自动轮播');
    button.textContent = carousel.paused ? '▶ 播放' : 'Ⅱ 暂停';
    const reason = carousel.paused ? '已暂停' : carousel.hovered || carousel.focused ? '阅读暂停' : `${carousel.interval / 1000}s`;
    $('#carousel-status').textContent = `${String(state.hero + 1).padStart(2, '0')} / ${featured.length} · ${reason}`;
  }
  function startCarousel() {
    clearInterval(heroTimer);
    heroTimer = setInterval(() => {
      if (motionQuery.matches && !carousel.allowReducedMotion) { carousel.paused = true; syncCarouselControls(); return; }
      if (carousel.paused || carousel.hovered || carousel.focused || !carousel.visible || document.hidden || $('#detail-dialog').open) return;
      state.hero = (state.hero + 1) % featured.length; renderHero();
    }, carousel.interval);
  }
  function emitBurst(target, event, count = 9) {
    if (motionQuery.matches) return;
    const rect = target.getBoundingClientRect();
    const x = event?.detail ? event.clientX : rect.left + rect.width / 2;
    const y = event?.detail ? event.clientY : rect.top + rect.height / 2;
    const layer = $('#fx-layer');
    while (layer.children.length > 60) layer.firstElementChild.remove();
    for (let i = 0; i < count; i++) {
      const particle = document.createElement('span'); particle.className = i % 3 === 0 ? 'fx-particle fx-star' : 'fx-particle';
      const angle = i * Math.PI * 2 / count;
      particle.style.cssText = `left:${x}px;top:${y}px;--dx:${Math.cos(angle) * (38 + i % 4 * 10)}px;--dy:${Math.sin(angle) * 46 - 20}px;--spin:${i % 2 ? 180 : -180}deg;--particle-color:${['#2157ff', '#ffcb38', '#ef789c', '#63cda1'][i % 4]};`;
      layer.append(particle); setTimeout(() => particle.remove(), 700);
    }
  }
  function renderCategories() {
    const isGame = state.view === 'games';
    const options = isGame ? ['3D', '竞速', '探索', '模拟', '射击', '休闲', 'RPG', '艺术实验'] : ['en', 'zh', 'ja', '游戏制作', '游戏视频处理'];
    const count = value => isGame ? games.filter(g => g.tags.includes(value)).length : prompts.filter(p => p.language === value || p.tags.includes(value)).length;
    const label = value => ({ en: 'EN / 英文', zh: 'ZH / 中文', ja: 'JA / 日文' }[value] || value);
    $('#category-filters').innerHTML = [['all', '全部', isGame ? games.length : prompts.length], ...options.map(x => [x, label(x), count(x)])]
      .filter(([, , n]) => n).map(([value, title, n]) => `<button data-category="${esc(value)}" aria-pressed="${state.category === value}">${esc(title)}<span>${n}</span></button>`).join('');
    if (isGame) {
      const extra = document.createElement('select'); extra.className = 'extra-category'; extra.id = 'extra-category'; extra.setAttribute('aria-label', '选择更多游戏标签');
      const allTags = [...new Set(games.flatMap(g => g.tags))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
      extra.innerHTML = '<option value="all">更多标签 ▾</option>' + allTags.filter(t => !options.includes(t)).map(t => `<option value="${esc(t)}">${esc(t)} (${count(t)})</option>`).join('');
      extra.value = options.includes(state.category) ? 'all' : state.category; $('#category-filters').append(extra);
    }
  }
  function populateCollections() {
    const items = state.view === 'games' ? games : prompts;
    const values = [...new Set(items.map(item => item.collection))].sort((a, b) => a - b);
    const promptCollections = { 1: 'X 与官方公开文本', 2: '公开 PDF', 3: '社区原文 · III', 4: '社区原文 · IV', 5: '社区原文 · V', 6: '社区原文 · VI' };
    $('#collection').innerHTML = '<option value="all">全部' + (state.view === 'games' ? '合集' : '来源分组') + '</option>' + values.map(value => `<option value="${value}">${state.view === 'games' ? `合集 ${String(value).padStart(2, '0')}` : promptCollections[value] || `原文分组 ${value}`}</option>`).join('');
    $('#collection').value = state.collection;
  }
  function renderModels() {
    const items = state.view === 'games' ? games : prompts;
    $('#model-filters').innerHTML = ['all', ...modelNames].map(value => `<button data-model="${esc(value)}" aria-pressed="${state.model === value}">${esc(value === 'all' ? '全部模型' : modelLabel(value))}<span>${value === 'all' ? items.length : items.filter(item => modelOf(item) === value).length}</span></button>`).join('');
  }
  function filteredResults() {
    const query = state.query.trim().toLocaleLowerCase();
    return (state.view === 'games' ? games : prompts).filter(item => {
      if (state.model !== 'all' && modelOf(item) !== state.model) return false;
      if (state.collection !== 'all' && String(item.collection) !== state.collection) return false;
      if (state.category !== 'all' && !item.tags.includes(state.category) && item.language !== state.category) return false;
      if (state.view === 'games' && (state.onlyAvailable && !item.available || state.savedOnly && !state.saved.has(item.id))) return false;
      const searchable = [item.title, item.author, item.model, item.note, item.tags.join(' '), item.prompt_text || '', item.id,
        ...(state.view === 'games' ? item.promptIds.map(id => promptMap.get(id).prompt_text) : [])].join(' ').toLocaleLowerCase();
      return !query || searchable.includes(query);
    }).sort((a, b) => state.sort === 'title' ? a.title.localeCompare(b.title, 'zh-CN') : state.sort === 'newest' ? b.added.localeCompare(a.added) || a.id.localeCompare(b.id) : state.view === 'games' ? featuredRank(a.id) - featuredRank(b.id) || a.id.localeCompare(b.id) : a.id.localeCompare(b.id));
  }
  function gameCard(game) {
    const n = games.indexOf(game) + 1;
    const saveLabel = state.saved.has(game.id) ? '取消收藏' : '收藏';
    return `<article class="game-card${game.image ? '' : ' card-without-image'}" data-model-family="${esc(game.model)}" data-tone="${Number(game.collection) % 4}" data-card="${game.id}" data-selected="${state.selectedGame === game.id}"><div class="card-image-wrap"><button class="card-image" data-game="${game.id}" aria-label="查看 ${esc(game.title)} 详情">
      ${imagePath(game) ? `<img loading="lazy" decoding="async" src="${imagePath(game)}" alt="${esc(game.title)} 实机截图">` : missing('源仓库暂无实机截图', game)}
      <span class="card-number">${String(n).padStart(3, '0')} / VOL.${String(game.collection).padStart(2, '0')}</span>
      ${!game.available ? `<span class="card-ribbon warn">${esc(entryBadge(game))}</span>` : game.promptIds.length ? `<span class="card-ribbon">${icon('code')} 有原始 PROMPT</span>` : ''}</button>
      <button class="save-button" data-save="${game.id}" aria-label="${saveLabel} ${esc(game.title)}" aria-pressed="${state.saved.has(game.id)}">${icon('star')}</button></div>
      <div class="card-content"><div class="card-meta"><span class="status-dot ${game.available ? '' : 'warn'}"></span>${esc(modelLabel(game.model))}<span>${esc(game.author || '作者未提供')}</span></div>
      <h3 class="card-title"><button data-game="${game.id}">${esc(game.title)}</button></h3><p class="card-note">${esc(game.note)}</p><div class="card-tags">${tags(game)}</div>
      <div class="card-actions">${external(game.url, entryLabel(game) + ' ' + icon('external'), 'play-link')}
      ${game.promptIds.length ? `<button class="prompt-button" data-game-prompts="${game.id}">${icon('code')} Prompt ${game.promptIds.length}</button>` : `<button class="prompt-button" data-game="${game.id}">详情 ${icon('arrow')}</button>`}</div></div></article>`;
  }
  function promptCard(prompt) {
    return `<article class="prompt-card" data-prompt-card="${prompt.id}"><div class="prompt-card-top"><span>${esc(prompt.id.toUpperCase())}</span><span>${esc(modelLabel(modelOf(prompt)))} · ${esc(prompt.language.toUpperCase())} · ${esc(prompt.prompt_completeness)}</span></div>
      <h3><button class="prompt-title-button" data-prompt="${prompt.id}">${esc(prompt.title)}</button></h3><p>${esc(prompt.author || '作者未提供')} · ${esc(prompt.tags.join(' / '))}</p><pre class="prompt-preview">${esc(prompt.prompt_text)}</pre>
      <div class="prompt-card-actions"><button class="button blue" data-prompt="${prompt.id}">查看全文 ${icon('arrow')}</button><button class="prompt-button" data-copy-prompt="${prompt.id}">${icon('copy')} 复制</button>${external(prompt.source, '原帖 ↗')}</div></article>`;
  }
  function render() {
    const isGame = state.view === 'games'; currentResults = filteredResults();
    $('#game-grid').innerHTML = isGame ? currentResults.slice(0, state.limit).map(gameCard).join('') : '';
    $('#prompt-grid').innerHTML = isGame ? '' : currentResults.slice(0, state.limit).map(promptCard).join('');
    document.querySelectorAll('.game-card, .prompt-card').forEach((card, i) => {
      card.style.setProperty('--deal-delay', `${i % 6 * 24}ms`); card.classList.add('card-deal');
    });
    $('#games-panel').hidden = !isGame; $('#prompts-panel').hidden = isGame;
    $('#games-tab').setAttribute('aria-selected', isGame); $('#prompts-tab').setAttribute('aria-selected', !isGame);
    $('#games-tab').tabIndex = isGame ? 0 : -1; $('#prompts-tab').tabIndex = isGame ? -1 : 0;
    $('#available-filter').hidden = !isGame; $('#saved-filter').hidden = !isGame;
    $('#available-filter').setAttribute('aria-pressed', state.onlyAvailable);
    $('#saved-filter').setAttribute('aria-pressed', state.savedOnly);
    $('#search').placeholder = isGame ? '搜索游戏、作者、标签…' : '搜索提示词原文、主题、作者…';
    $('#sort option[value="curated"]').textContent = isGame ? '编辑排序' : '原文顺序';
    $('#catalog-title').innerHTML = `<span>//</span> ${isGame ? state.savedOnly ? '我的收藏' : state.category === 'all' ? '所有游戏' : esc(state.category) + ' 游戏' : '公开提示词'} <small id="result-count" aria-live="polite">${currentResults.length} ${isGame ? '条入口' : '个指令单元'}</small>`;
    $('#result-note').textContent = isGame ? `LINK SNAPSHOT / ${meta.updated.replaceAll('-', '.')}` : 'ORIGINAL PROMPTS / ' + meta.sourceCount + ' SOURCES';
    $('#empty-state').hidden = currentResults.length > 0;
    $('#load-more').hidden = state.limit >= currentResults.length;
    $('#load-progress').textContent = currentResults.length ? `${Math.min(state.limit, currentResults.length)} / ${currentResults.length} ${isGame ? 'GAMES' : 'PROMPTS'}` : '';
    $('#random-game').hidden = !isGame;
    $('#random-game').disabled = !currentResults.some(g => g.available && g.entryType !== 'download');
    document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === state.view));
    $('#saved-count').textContent = state.saved.size;
    renderModels(); renderCategories();
  }
  function setView(view, writeHash = true) {
    state.view = view; state.category = 'all'; state.collection = 'all'; state.limit = 24;
    populateCollections(); render();
    if (writeHash) history.replaceState(null, '', view === 'prompts' ? '#prompts' : '#catalog');
  }
  function showDialog(eyebrow, content, kind = 'detail') {
    $('#detail-dialog').classList.toggle('channel-dialog', kind === 'channel');
    $('#detail-eyebrow').textContent = eyebrow; $('#detail-content').innerHTML = content;
    if (!$('#detail-dialog').open) $('#detail-dialog').showModal();
    document.body.classList.add('dialog-open');
    $('#detail-title').focus({ preventScroll: true });
  }
  function openGame(id, scrollToPrompts = false) {
    const game = gameMap.get(id); if (!game) return;
    state.selectedGame = id;
    document.querySelectorAll('[data-card]').forEach(card => card.setAttribute('data-selected', card.dataset.card === id));
    const promptsHTML = game.promptIds.map(id => { const p = promptMap.get(id); return `<button class="detail-prompt-link" data-prompt="${id}">${esc(p.title)}<span>${esc(p.language.toUpperCase())} · ${esc(p.prompt_completeness)} →</span></button>`; }).join('');
    showDialog(`GAME FILE / ${id.toUpperCase()}`, `<div class="dialog-grid"><div class="dialog-image">${imagePath(game) ? `<img src="${imagePath(game)}" alt="${esc(game.title)} 实机截图">` : missing()}</div><div class="dialog-info"><h2 id="detail-title" tabindex="-1">${esc(game.title)}</h2><div class="detail-tags">${tags(game)}</div><p>${esc(game.note)}</p>
      <dl class="detail-facts"><div><dt>创作模型</dt><dd>${esc(game.model)}</dd></div><div><dt>原作者</dt><dd>${esc(game.author || '源仓库未提供')}</dd></div><div><dt>收录日期</dt><dd>${esc(game.added)}</dd></div><div><dt>原始状态</dt><dd>${esc(game.status)}</dd></div><div><dt>游戏地址</dt><dd>${external(game.url, esc(game.url))}</dd></div></dl>
      <div class="detail-warning">${game.entryType === 'download' ? '此项为第三方文件下载入口，不是浏览器即时游戏；本网站未下载或执行该文件。' : '游戏在第三方网站打开，可能需要登录、桌面键鼠或等待加载。'} 访问状态为 ${esc(meta.updated)} 的仓库记录，不保证当前可用。截图可能是启动、加载或登录画面。</div>
      <div class="detail-actions">${external(game.url, entryLabel(game) + icon('external'), 'button blue')}<button class="button" data-copy-game="${id}">${icon('copy')} 复制链接</button>${external(game.source, '原作者 / 核验 ↗')}</div></div></div>
      <section class="detail-prompts"><h3>${game.promptIds.length ? `${game.promptIds.length} 个公开制作指令` : '这款游戏暂未收录公开提示词'}</h3>${promptsHTML || '<p>不从画面反推未公开的指令。可以去原作者帖子寻找，或在 Prompt 弹药库看看其他作品的制作过程。</p><button class="button" data-open-prompts>浏览 Prompt 弹药库 →</button>'}</section>`);
    if (scrollToPrompts) $('.detail-prompts').scrollIntoView({ block: 'start', behavior: 'instant' });
    else $('#detail-dialog').scrollTop = 0;
  }
  function openPrompt(id) {
    const prompt = promptMap.get(id); if (!prompt) return;
    const gameId = prompt.gameIds[0];
    showDialog(`PROMPT FILE / ${id.toUpperCase()}`, `<div class="prompt-detail"><h2 id="detail-title" tabindex="-1">${esc(prompt.title)}</h2><div class="prompt-meta"><span>${esc(prompt.language.toUpperCase())}</span><span>${esc(prompt.prompt_completeness)}</span><span>作者：${esc(prompt.author || '未提供')}</span><span>${esc(prompt.tags.join(' / '))}</span></div><p class="prompt-provenance">${esc(prompt.note || '')} 指令中的品质与性能描述是制作目标，不代表实际验收结果。此处保留完整原文，不将节选包装成原始全文。</p>
      <pre class="prompt-full" tabindex="0">${esc(prompt.prompt_text)}</pre><div class="detail-actions"><button class="button blue" data-copy-prompt="${id}">${icon('copy')} 复制完整指令</button>${external(prompt.source, '查看公开来源 ↗')}${external(prompt.readmeUrl, '仓库原文 ↗')}${gameId ? `<button class="button" data-game="${gameId}">对应游戏 ${icon('arrow')}</button>` : prompt.game_url ? external(prompt.game_url, '作者给出的游戏入口 ↗') : '<span class="prompt-provenance">未找到对应游戏部署</span>'}</div></div>`);
    $('#detail-dialog').scrollTop = 0;
  }
  function openWechat() {
    showDialog('MOMOZI / WECHAT CHANNEL', `<div class="wechat-card"><div class="wechat-emblem">${icon('chat')}<span class="wechat-spark">✦</span></div><p class="channel-eyebrow">一起探索 AI 的新世界</p><h2 id="detail-title" tabindex="-1">momo子讲AI</h2><span class="channel-tag">微信公众号</span><p class="channel-description">打开微信「搜一搜」，搜索公众号名称。<br>AI 游戏、3D 世界和新灵感，在这里继续。</p><button class="button blue" data-copy-wechat>${icon('copy')} 复制公众号名称</button><p class="channel-footnote">搜索名称即可找到 · 不会跳转或自动关注</p></div>`, 'channel');
    $('#detail-dialog').scrollTop = 0;
  }
  async function copyText(text, button) {
    if (button?.disabled) return false;
    let record;
    if (button) {
      record = copyStates.get(button) || { html: button.innerHTML };
      clearTimeout(record.timer); copyStates.set(button, record);
      button.disabled = true; button.dataset.copyState = 'pending'; button.textContent = '复制中…';
    }
    let copied = false;
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(text); copied = true;
    } catch {
      const active = document.activeElement;
      const box = document.createElement('textarea'); box.value = text; box.style.position = 'fixed'; box.style.opacity = '0';
      ($('#detail-dialog').open ? $('#detail-content') : document.body).append(box); box.focus(); box.select();
      try { copied = document.execCommand('copy'); } catch { /* Manual selection is offered below. */ }
      box.remove(); if (active?.isConnected) active.focus({ preventScroll: true });
    }
    notify(copied ? '已复制到剪贴板，灵感装弹完成！' : '浏览器禁止复制，请打开全文后手动选择复制。');
    if (button?.isConnected) {
      button.disabled = false; button.dataset.copyState = copied ? 'done' : 'failed';
      button.innerHTML = copied ? `${icon('check')} 已复制` : '复制失败';
      if (copied) emitBurst(button, null, 7);
      record.timer = setTimeout(() => { button.innerHTML = record.html; delete button.dataset.copyState; }, 1800);
    }
    return copied;
  }
  function refreshResults() { state.limit = 24; render(); }
  function resetFilters() {
    Object.assign(state, { category: 'all', model: 'all', collection: 'all', query: '', onlyAvailable: false, savedOnly: false, sort: 'curated' });
    $('#search').value = ''; $('#collection').value = 'all'; $('#sort').value = 'curated'; refreshResults();
  }
  document.addEventListener('click', event => {
    const target = event.target.closest('button, a');
    if (!target) {
      const card = event.target.closest('[data-prompt-card]');
      if (card && window.getSelection()?.isCollapsed !== false) { emitBurst(card, event); openPrompt(card.dataset.promptCard); }
      return;
    }
    if (target.dataset.nav) {
      emitBurst(target, event); event.preventDefault(); setView(target.dataset.nav); $('#catalog').scrollIntoView({ block: 'start' }); return;
    }
    if (target.dataset.hero !== undefined) { emitBurst(target, event); state.hero = Number(target.dataset.hero); renderHero(); startCarousel(); return; }
    if (target.hasAttribute('data-newest')) { resetFilters(); state.sort = 'newest'; $('#sort').value = 'newest'; setView('games'); $('#catalog').scrollIntoView({ block: 'start' }); return; }
    if (target.dataset.model) { state.model = target.dataset.model; refreshResults(); return; }
    if (target.dataset.category) { emitBurst(target, event); state.category = target.dataset.category; refreshResults(); return; }
    if (target.dataset.save) {
      emitBurst(target, event, 12);
      const id = target.dataset.save; state.saved.has(id) ? state.saved.delete(id) : state.saved.add(id);
      updateSaved(); render(); document.querySelector(`[data-save="${id}"]`)?.focus({ preventScroll: true }); return;
    }
    if (target.dataset.game) { emitBurst(target, event); openGame(target.dataset.game); return; }
    if (target.dataset.gamePrompts) { emitBurst(target, event); openGame(target.dataset.gamePrompts, true); return; }
    if (target.dataset.prompt) { emitBurst(target, event); openPrompt(target.dataset.prompt); return; }
    if (target.dataset.copyPrompt) { void copyText(promptMap.get(target.dataset.copyPrompt).prompt_text, target); return; }
    if (target.dataset.copyGame) { void copyText(gameMap.get(target.dataset.copyGame).url, target); return; }
    if (target.hasAttribute('data-copy-wechat')) { void copyText('momo子讲AI', target); return; }
    if (target.hasAttribute('data-open-prompts')) { $('#detail-dialog').close(); setView('prompts'); $('#catalog').scrollIntoView(); }
  });
  document.addEventListener('change', event => {
    if (event.target.id === 'extra-category') { state.category = event.target.value; refreshResults(); }
  });
  $('#search').addEventListener('input', event => { state.query = event.target.value; refreshResults(); });
  $('#collection').addEventListener('change', event => { state.collection = event.target.value; refreshResults(); });
  $('#sort').addEventListener('change', event => { state.sort = event.target.value; refreshResults(); });
  $('#games-tab').addEventListener('click', () => setView('games'));
  $('#prompts-tab').addEventListener('click', () => setView('prompts'));
  $('.section-tabs').addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault(); const view = event.key === 'Home' ? 'games' : event.key === 'End' ? 'prompts' : state.view === 'games' ? 'prompts' : 'games';
    setView(view); $(view === 'games' ? '#games-tab' : '#prompts-tab').focus();
  });
  $('#available-filter').addEventListener('click', () => { state.onlyAvailable = !state.onlyAvailable; refreshResults(); });
  $('#saved-filter').addEventListener('click', () => { state.savedOnly = !state.savedOnly; refreshResults(); });
  $('#reset-filters').addEventListener('click', resetFilters);
  $('#load-more').addEventListener('click', () => { state.limit += 24; render(); });
  $('#random-game').addEventListener('click', () => {
    const pool = currentResults.filter(game => game.available && game.entryType !== 'download');
    if (!pool.length) { notify('当前筛选下没有收录时可访问的游戏'); return; }
    const game = pool[Math.floor(Math.random() * pool.length)];
    window.open(game.url, '_blank', 'noopener,noreferrer'); notify(`出发！${titleParts(game)[0]}`);
  });
  $('#close-dialog').addEventListener('click', () => $('#detail-dialog').close());
  $('#detail-dialog').addEventListener('close', () => document.body.classList.remove('dialog-open'));
  $('#detail-dialog').addEventListener('click', event => {
    if (event.target !== $('#detail-dialog')) return;
    const rect = $('#detail-dialog').getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) $('#detail-dialog').close();
  });
  document.addEventListener('keydown', event => {
    if (event.key === '/' && !$('#detail-dialog').open && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
      event.preventDefault(); $('#search').focus(); $('#catalog').scrollIntoView({ block: 'start' });
    }
  });
  document.addEventListener('error', event => {
    if (event.target.tagName !== 'IMG') return;
    const img = event.target; img.hidden = true;
    if (!img.parentElement.querySelector('.image-missing')) img.insertAdjacentHTML('afterend', missing('截图加载失败，仍可查看游戏入口'));
  }, true);
  window.addEventListener('hashchange', () => {
    if (location.hash === '#prompts') setView('prompts', false);
    else if (location.hash === '#catalog') setView('games', false);
  });
  $('#wechat-button').addEventListener('click', openWechat);
  $('#carousel-speed').addEventListener('change', event => { carousel.interval = Number(event.target.value); syncCarouselControls(); startCarousel(); });
  $('#carousel-toggle').addEventListener('click', () => { carousel.paused = !carousel.paused; carousel.allowReducedMotion = motionQuery.matches && !carousel.paused; syncCarouselControls(); startCarousel(); });
  $('.showcase-grid').addEventListener('pointerenter', () => { carousel.hovered = true; syncCarouselControls(); });
  $('.showcase-grid').addEventListener('pointerleave', () => { carousel.hovered = false; syncCarouselControls(); });
  $('.showcase').addEventListener('focusin', event => { carousel.focused = Boolean(event.target.closest('.hero-tile, [data-hero]')); syncCarouselControls(); });
  $('.showcase').addEventListener('focusout', event => { carousel.focused = Boolean(event.relatedTarget?.closest('.hero-tile, [data-hero]')); syncCarouselControls(); });
  motionQuery.addEventListener('change', event => { if (event.matches) carousel.paused = true; syncCarouselControls(); });
  if ('IntersectionObserver' in window) new IntersectionObserver(entries => { carousel.visible = entries[0].isIntersecting; }, { threshold: 0.05 }).observe($('.showcase'));
  document.addEventListener('visibilitychange', syncCarouselControls);
  featured.forEach(id => { const image = new Image(); image.src = gameMap.get(id).image; });
  $('#game-stat').textContent = meta.gameCount; $('#prompt-stat').textContent = meta.promptCount;
  $('#model-stat').textContent = String(meta.models.length).padStart(2, '0');
  $('#collection-stat').textContent = meta.collectionCount;
  $('#edition-date').textContent = meta.updated.replaceAll('-', '.');
  $('#games-tab span').textContent = meta.gameCount; $('#prompts-tab span').textContent = meta.promptCount;
  $('.tiny-badge').textContent = meta.promptCount;
  $('#prompt-summary').textContent = `原作者公开的制作指令，不是反推提示词。${meta.promptCount} 个指令单元来自 ${meta.sourceCount} 个来源，同一游戏可能包含多轮。完整性与实际使用工具均以原文为准。`;
  $('#snapshot-date').textContent = meta.updated;
  renderHero(false); setView(location.hash === '#prompts' ? 'prompts' : 'games', false); startCarousel();
})();
