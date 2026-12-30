(() => {
  'use strict';

  const IMG = window.__CARD_IMAGES || {};
  const URLS = {}, LQIPS = {}, THUMBS = {};
  Object.keys(IMG).forEach(k => {
    URLS[k] = IMG[k].src;
    LQIPS[k] = IMG[k].lqip || '';
    THUMBS[k] = IMG[k].thumb || IMG[k].src;
  });

  const $ = id => document.getElementById(id);
  const isWeChat = /MicroMessenger/i.test(navigator.userAgent || '');
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 配件库：新增饰品时在此追加一项即可出现在槽位 1
  const ACCESSORIES = [
    { id: 'w', name: '瓜皮帽', sub: '西瓜皮头盔', asset: 'part_acc_w' },
    { id: 'c', name: '圣诞节帽子', sub: '红白绒帽 · 毛球', asset: 'part_acc_c' },
    { id: 'r', name: '红围巾', sub: '正红针织围巾', asset: 'part_acc_r' }
  ];

  // 角色库：后续上传新角色并完成 AI 拆件后，把新角色 push 到这里，槽位 2–5 会自动增加对应选项
  const CHARACTERS = [
    {
      id: 'x', name: '熊喵喵', feature: '无帽猫脸 · 圆黑耳',
      assets: { head: 'part_head_x', body: 'part_body_x', arm: 'part_arm_x', leg: 'part_leg_x' },
      sub: { head: '不带瓜皮帽的形态', body: '熊猫黑白圆肚皮', arm: '黑色圆粗前肢', leg: '黑色短粗腿脚' }
    },
    {
      id: 's', name: '鼠鼠', feature: '大门牙 · 灰棕毛色',
      assets: { head: 'part_head_s', body: 'part_body_s', arm: 'part_arm_s', leg: 'part_leg_s' },
      sub: { head: '圆眼大门牙笑嘴', body: '灰棕圆胖毛身', arm: '浅灰棕短前爪', leg: '浅灰棕短腿脚' }
    }
  ];

  const SLOT_DEFS = [
    { title: '饰品', options: ACCESSORIES },
    { title: '头部', options: CHARACTERS, field: 'head' },
    { title: '躯干', options: CHARACTERS, field: 'body' },
    { title: '前肢', options: CHARACTERS, field: 'arm' },
    { title: '腿脚', options: CHARACTERS, field: 'leg' }
  ];
  const DEFAULT_SEL = ['w', CHARACTERS[0].id, CHARACTERS[0].id, CHARACTERS[0].id, CHARACTERS[0].id];
  const state = { sel: DEFAULT_SEL.slice(), filter: 'all' };

  let resultSeq = 0;
  let galleryBuilt = false;
  let stageVisible = true;
  let slotsVisible = true;
  let miniReady = false;
  let toastTimer = 0;

  const SHEETS = ['saveSheet', 'copySheet'];

  /* ---------- 基础数据 ---------- */

  function findOption(slotIndex, id) {
    const slot = SLOT_DEFS[slotIndex];
    return slot.options.find(o => o.id === id) || slot.options[0];
  }

  function currentKey() { return state.sel.join(''); }

  function partAssetFor(slotIndex, opt) {
    return slotIndex === 0 ? opt.asset : opt.assets[SLOT_DEFS[slotIndex].field];
  }

  function comboName() {
    const [a, h, b, arm, l] = state.sel;
    const pre = { w: '瓜壳', c: '圣诞', r: '暖围' }[a] || '新';
    const head = h === 'x' ? '猫脸' : (CHARACTERS.find(c => c.id === h)?.name || '异头');
    const bodyChars = [b, arm, l];
    const xCount = bodyChars.filter(v => v === 'x').length;
    const tag = xCount === 3 ? '全熊体' : (xCount === 0 ? '全鼠体' : (xCount === 2 ? '偏熊混搭' : '偏鼠混搭'));
    return `${pre}${head}·${tag}`;
  }

  function recipeText() {
    return `${comboName()}｜${SLOT_DEFS.map((s, i) => s.title + '：' + findOption(i, state.sel[i]).name).join('，')}`;
  }

  /* ---------- 图片淡入 ---------- */

  function watchLoaded(img) {
    if (!img) return;
    const mark = () => {
      img.classList.add('loaded');
      const box = img.closest('.opt-thumb, .g-thumb');
      if (box) box.classList.add('has-loaded');
    };
    if (img.complete && img.naturalWidth > 0) {
      mark();
      return;
    }
    img.addEventListener('load', mark, { once: true });
  }

  /* ---------- 槽位 ---------- */

  function renderSlots() {
    const list = $('slotsList');
    list.innerHTML = '';
    SLOT_DEFS.forEach((slot, i) => {
      const chosen = findOption(i, state.sel[i]);
      const row = document.createElement('div');
      row.className = 'slot-row';
      row.dataset.slotIndex = String(i);
      const optsHtml = slot.options.map(o => {
        const checked = state.sel[i] === o.id;
        const sub = i === 0 ? o.sub : (slot.field === 'head' && o.id === 'x' ? '不带瓜皮帽的形态' : o.sub[slot.field]);
        const assetKey = partAssetFor(i, o);
        return `<label class="opt-card${checked ? ' checked' : ''}" data-option="${o.id}">
          <input type="radio" name="slot_${i}" value="${o.id}"${checked ? ' checked' : ''} aria-label="槽位${i + 1}${slot.title}：${o.name}">
          <span class="radio-dot"></span>
          <div class="opt-thumb"><span class="lqip" aria-hidden="true" style="background-image:url('${LQIPS[assetKey]}')"></span><img src="${URLS[assetKey]}" alt="${o.name}${slot.title}" loading="eager" decoding="async"></div>
          <div class="opt-title">${o.name}</div>
          <div class="opt-sub">${sub}</div>
        </label>`;
      }).join('');
      row.innerHTML = `<div class="slot-label-box"><div class="slot-num">槽位 ${i + 1}</div><div class="slot-name">${slot.title}</div><div class="slot-current">已选：${chosen.name}</div></div>
        <div class="slot-branch-wrap"><div class="slot-options">${optsHtml}</div></div>`;
      row.querySelectorAll('.opt-thumb img').forEach(watchLoaded);
      row.querySelectorAll('input[type="radio"]').forEach(inp => {
        inp.addEventListener('change', () => {
          if (inp.checked) selectSlot(i, inp.value);
        });
      });
      list.appendChild(row);
    });
  }

  function syncSlot(i) {
    const row = $('slotsList').querySelector(`.slot-row[data-slot-index="${i}"]`);
    if (!row) return;
    row.querySelectorAll('.opt-card').forEach(el => {
      const on = el.dataset.option === state.sel[i];
      el.classList.toggle('checked', on);
      const inp = el.querySelector('input');
      if (inp) inp.checked = on;
    });
    const cur = row.querySelector('.slot-current');
    if (cur) cur.textContent = '已选：' + findOption(i, state.sel[i]).name;
  }

  function selectSlot(i, value) {
    if (state.sel[i] === value) return;
    state.sel[i] = value;
    syncSlot(i);
    refresh();
  }

  function setSelection(sel) {
    state.sel = sel.slice();
    SLOT_DEFS.forEach((_, i) => syncSlot(i));
    refresh();
  }

  /* ---------- 成品与配方 ---------- */

  function renderPills() {
    const pills = $('recipePills');
    if (!pills.children.length) {
      SLOT_DEFS.forEach(s => {
        const d = document.createElement('div');
        d.className = 'rp';
        d.innerHTML = `<div class="rk">${s.title}</div><div class="rv"></div>`;
        pills.appendChild(d);
      });
    }
    [...pills.children].forEach((d, i) => {
      const rv = d.querySelector('.rv');
      if (rv) rv.textContent = findOption(i, state.sel[i]).name;
    });
  }

  function renderResult() {
    const key = currentKey();
    const fusionKey = 'fusion_' + key;
    const name = comboName();
    const src = URLS[fusionKey] || '';
    const lqip = LQIPS[fusionKey] || '';

    $('resultName').textContent = name;
    $('resultSub').textContent = SLOT_DEFS.map((s, i) => findOption(i, state.sel[i]).name).join(' · ');
    $('resultImage').alt = name + ' AI 融合成品';

    const preview = $('resultPreview');
    preview.style.backgroundImage = lqip ? `url("${lqip}")` : '';

    const full = $('resultImage');
    const token = ++resultSeq;
    full.classList.remove('loaded');
    full.onload = () => { if (token === resultSeq) full.classList.add('loaded'); };
    full.src = src;
    if (full.complete && full.naturalWidth > 0) {
      if (token === resultSeq) full.classList.add('loaded');
    }

    // 顶部迷你预览
    const miniLqip = $('miniLqip');
    if (miniLqip) miniLqip.style.backgroundImage = lqip ? `url("${lqip}")` : '';
    const miniImg = $('miniImg');
    if (miniImg) {
      const markMini = () => {
        miniImg.classList.add('loaded');
        if (miniImg.parentElement) miniImg.parentElement.classList.add('has-loaded');
      };
      miniImg.classList.remove('loaded');
      miniImg.onload = markMini;
      miniImg.src = src;
      if (miniImg.complete && miniImg.naturalWidth > 0) markMini();
    }
    const miniName = $('miniName');
    if (miniName) miniName.textContent = name;
  }

  function refresh() {
    renderResult();
    renderPills();
    renderGalleryCurrent();
    updateMiniVisibility();
  }

  /* ---------- 画廊（首次展开时才构建） ---------- */

  function buildGallery() {
    const filters = [{ id: 'all', name: '全部 48 种' }].concat(ACCESSORIES.map(a => ({ id: a.id, name: a.name })));
    const filterBox = $('galleryFilters');
    filterBox.innerHTML = '';
    filters.forEach(f => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = f.name;
      b.dataset.filter = f.id;
      b.addEventListener('click', () => setFilter(f.id));
      filterBox.appendChild(b);
    });

    const accOrder = new Map(ACCESSORIES.map((a, i) => [a.id, i]));
    const ordered = Object.keys(IMG).filter(k => k.startsWith('fusion_')).sort((a, b) => {
      const ao = accOrder.has(a[7]) ? accOrder.get(a[7]) : 99;
      const bo = accOrder.has(b[7]) ? accOrder.get(b[7]) : 99;
      return ao - bo || a.localeCompare(b);
    });

    const grid = $('galleryGrid');
    grid.innerHTML = '';
    const frag = document.createDocumentFragment();
    ordered.forEach(assetKey => {
      const key = assetKey.slice(7);
      const chars = key.split('');
      const label = SLOT_DEFS.map((s, i) => findOption(i, chars[i]).name).join('·');
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'g-card';
      card.dataset.key = key;
      card.setAttribute('aria-label', label);
      card.innerHTML = `<div class="g-thumb"><span class="lqip" aria-hidden="true" style="background-image:url('${LQIPS[assetKey]}')"></span><img src="${THUMBS[assetKey]}" alt="${label}" loading="lazy" decoding="async"></div><b>${key}</b><span>${label}</span>`;
      card.addEventListener('click', () => {
        setSelection(chars);
        window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
      });
      watchLoaded(card.querySelector('img'));
      frag.appendChild(card);
    });
    grid.appendChild(frag);

    setFilter(state.filter || 'all');
    renderGalleryCurrent();
  }

  function setFilter(id) {
    state.filter = id;
    document.querySelectorAll('#galleryFilters button').forEach(b => {
      const on = b.dataset.filter === id;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    document.querySelectorAll('.g-card').forEach(card => {
      card.hidden = !(id === 'all' || card.dataset.key[0] === id);
    });
    renderGalleryCurrent();
  }

  function renderGalleryCurrent() {
    const key = currentKey();
    document.querySelectorAll('.g-card').forEach(c => c.classList.toggle('current', c.dataset.key === key));
  }

  /* ---------- 手机顶部迷你预览 ---------- */

  function updateMiniVisibility() {
    if (!miniReady) return;
    const mini = $('miniPreview');
    if (!mini) return;
    const show = window.matchMedia('(max-width: 700px)').matches && window.scrollY > 120 && !stageVisible && slotsVisible;
    mini.classList.toggle('show', show);
    mini.setAttribute('aria-hidden', show ? 'false' : 'true');
    mini.tabIndex = show ? 0 : -1;
  }

  function setupMini() {
    const mini = $('miniPreview');
    const stage = $('stage');
    if (!mini || !stage) return;
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(entries => {
        stageVisible = entries[0].isIntersecting;
        updateMiniVisibility();
      }, { threshold: 0.01 });
      io.observe(stage);
      const slotsPanel = document.querySelector('.slots-panel');
      if (slotsPanel) {
        const io2 = new IntersectionObserver(entries => {
          slotsVisible = entries[0].isIntersecting;
          updateMiniVisibility();
        }, { threshold: 0.01 });
        io2.observe(slotsPanel);
      }
    }
    window.addEventListener('scroll', updateMiniVisibility, { passive: true });
    window.addEventListener('resize', updateMiniVisibility);
    mini.addEventListener('click', () => {
      stage.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    });
    miniReady = true;
    updateMiniVisibility();
  }

  /* ---------- 面板 ---------- */

  function openSheet(id) {
    const sheet = $(id);
    if (!sheet) return;
    sheet.hidden = false;
    document.body.classList.add('sheet-open');
    requestAnimationFrame(() => requestAnimationFrame(() => sheet.classList.add('open')));
    const closeBtn = sheet.querySelector('.sheet-close');
    if (closeBtn) closeBtn.focus({ preventScroll: true });
  }

  function closeSheet(id) {
    const sheet = $(id);
    if (!sheet || sheet.hidden) return;
    sheet.classList.remove('open');
    document.body.classList.toggle('sheet-open', SHEETS.some(sid => {
      const s = $(sid);
      return s && s !== sheet && !s.hidden;
    }));
    setTimeout(() => {
      if (!sheet.classList.contains('open')) sheet.hidden = true;
    }, reduceMotion ? 0 : 230);
  }

  function openSaveSheet() {
    const key = currentKey();
    const fusionKey = 'fusion_' + key;
    const src = URLS[fusionKey] || '';
    const name = comboName();
    const preview = $('savePreview');
    preview.src = src;
    preview.alt = name + ' AI 融合成品';
    $('saveImageWrap').style.backgroundImage = LQIPS[fusionKey] ? `url("${LQIPS[fusionKey]}")` : '';
    const dl = $('saveDownload');
    dl.href = src;
    dl.download = 'AI融合_' + key + '.jpg';
    dl.hidden = isWeChat;
    $('saveTip').textContent = isWeChat
      ? '长按上方图片，选择「保存图片」保存到相册。'
      : '点击下方按钮下载图片，或右键 / 长按保存。';
    openSheet('saveSheet');
  }

  async function copyRecipe() {
    const text = recipeText();
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch (e) { /* 继续走兼容复制 */ }
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, text.length);
        ok = document.execCommand('copy');
        ta.remove();
      } catch (e) { ok = false; }
    }
    if (ok) {
      closeSheet('copySheet');
      toast('当前配方已复制');
      return;
    }
    const copyText = $('copyText');
    copyText.value = text;
    openSheet('copySheet');
    setTimeout(() => {
      try {
        copyText.focus();
        copyText.select();
        copyText.setSelectionRange(0, copyText.value.length);
      } catch (e) { /* ignore */ }
    }, reduceMotion ? 0 : 280);
  }

  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2000);
  }

  /* ---------- 预加载：LQIP 即时预览 + 后台缓存原图 ---------- */

  function schedulePreload() {
    const start = () => preloadFusionImages();
    if ('requestIdleCallback' in window) {
      requestIdleCallback(start, { timeout: 1800 });
    } else {
      setTimeout(start, 900);
    }
  }

  function preloadFusionImages() {
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const et = (conn && conn.effectiveType) || '';
    if (conn && (conn.saveData || /(^|-)(slow-)?2g$/.test(et))) return;

    const concurrency = /3g/.test(et) ? 1 : 3;
    const cur = currentKey();
    const keys = Object.keys(IMG).filter(k => k.startsWith('fusion_'));
    const ordered = keys.filter(k => k !== 'fusion_' + cur).sort((a, b) => {
      const sa = a[7] === cur[0] ? 0 : 1;
      const sb = b[7] === cur[0] ? 0 : 1;
      return sa - sb;
    });

    let index = 0;
    let active = 0;
    const next = () => {
      while (active < concurrency && index < ordered.length) {
        const k = ordered[index++];
        active++;
        fetch(URLS[k], { cache: 'force-cache' })
          .then(r => (r.ok ? r.blob() : null))
          .catch(() => null)
          .then(() => { active--; next(); });
      }
    };
    next();
  }

  /* ---------- 初始化 ---------- */

  function bindControls() {
    $('btnRandom').addEventListener('click', () => {
      const next = SLOT_DEFS.map(s => s.options[Math.floor(Math.random() * s.options.length)].id);
      setSelection(next);
    });
    $('btnAllBear').addEventListener('click', () => {
      const sel = state.sel.slice();
      for (let i = 1; i < 5; i++) sel[i] = 'x';
      setSelection(sel);
    });
    $('btnAllRat').addEventListener('click', () => {
      const r = CHARACTERS.find(c => c.id === 's') ? 's' : CHARACTERS[CHARACTERS.length - 1].id;
      const sel = state.sel.slice();
      for (let i = 1; i < 5; i++) sel[i] = r;
      setSelection(sel);
    });
    $('btnReset').addEventListener('click', () => setSelection(DEFAULT_SEL));

    $('btnGallery').addEventListener('click', () => {
      const body = $('galleryBody');
      const open = body.classList.toggle('open');
      $('btnGallery').setAttribute('aria-expanded', String(open));
      $('galleryArrow').textContent = open ? '收起 ↑' : '展开 ↓';
      if (open && !galleryBuilt) {
        galleryBuilt = true;
        buildGallery();
      }
    });

    $('btnSave').addEventListener('click', openSaveSheet);
    $('btnCopy').addEventListener('click', copyRecipe);
    $('copyRetry').addEventListener('click', copyRecipe);

    document.addEventListener('click', e => {
      const closer = e.target.closest('[data-sheet-close]');
      if (closer) closeSheet(closer.getAttribute('data-sheet-close'));
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') SHEETS.forEach(closeSheet);
    });
  }

  function init() {
    $('accCountBadge').textContent = ACCESSORIES.length + ' 款饰品';
    $('charCountBadge').textContent = CHARACTERS.length + ' 个角色';
    renderSlots();
    renderPills();
    bindControls();
    setupMini();
    refresh();
    schedulePreload();
  }

  init();
})();
