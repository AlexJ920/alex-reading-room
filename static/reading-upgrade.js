(() => {
  document.querySelectorAll('[data-series-order-form]').forEach(form => {
    const list = form.querySelector('.series-order-list');
    const original = [...list.children];
    const status = form.querySelector('[data-series-order-status]');
    const refresh = () => {
      const rows = [...list.children];
      rows.forEach((row, index) => {
        row.querySelector('[name=position]').value = index + 1;
        row.querySelector('[data-series-move=top]').disabled = index === 0;
        row.querySelector('[data-series-move=up]').disabled = index === 0;
        row.querySelector('[data-series-move=down]').disabled = index === rows.length - 1;
      });
      status.textContent = rows.some((row, index) => row !== original[index])
        ? '顺序已调整，点击“保存系列顺序”后同步到主页。' : '当前为已保存的展示顺序。';
    };
    form.querySelectorAll('.series-order-actions').forEach(actions => { actions.hidden = false; });
    list.addEventListener('click', event => {
      const button = event.target.closest('[data-series-move]');
      if (!button) return;
      const row = button.closest('.series-order-row');
      const direction = button.dataset.seriesMove;
      if (direction === 'top') list.prepend(row);
      if (direction === 'up' && row.previousElementSibling) row.previousElementSibling.before(row);
      if (direction === 'down' && row.nextElementSibling) row.nextElementSibling.after(row);
      refresh();
      row.querySelector('[name=position]').focus();
    });
    const moveToPosition = event => {
      const input = event.target.closest('[name=position]');
      if (!input) return;
      if (!input.checkValidity()) { input.reportValidity(); return; }
      const row = input.closest('.series-order-row');
      const remaining = [...list.children].filter(item => item !== row);
      list.insertBefore(row, remaining[Number(input.value) - 1] || null);
      refresh();
    };
    list.addEventListener('change', moveToPosition);
    list.addEventListener('focusout', moveToPosition);
    form.addEventListener('submit', () => {
      if (document.activeElement?.matches('[name=position]')) {
        moveToPosition({target: document.activeElement});
      }
    });
    form.addEventListener('reset', event => {
      event.preventDefault();
      original.forEach(row => list.append(row));
      refresh();
    });
    refresh();
  });
  document.querySelectorAll('.sidebar-editor').forEach(form => {
    const picker = form.querySelector('[data-sidebar-picker]');
    const list = picker.querySelector('.sidebar-choices');
    const mode = form.querySelector('[name=mode]');
    const refresh = () => {
      picker.hidden = mode.value !== 'manual';
      const rows = [...list.children].filter(row => row.classList.contains('sidebar-choice'));
      const selected = rows.filter(row => row.querySelector('input').checked);
      picker.querySelector('.sidebar-selection-count').textContent = `已选择 ${selected.length} 本 · 按下方从上到下的顺序展示`;
      rows.forEach((row,index) => {
        row.classList.toggle('is-selected', row.querySelector('input').checked);
        row.querySelector('[data-sidebar-move=up]').disabled = index === 0;
        row.querySelector('[data-sidebar-move=down]').disabled = index === rows.length-1;
      });
    };
    mode.addEventListener('change',refresh);
    list.addEventListener('change',refresh);
    list.addEventListener('click', event => {
      const button = event.target.closest('[data-sidebar-move]'); if (!button) return;
      const row = button.closest('.sidebar-choice');
      if (button.dataset.sidebarMove === 'up' && row.previousElementSibling) list.insertBefore(row,row.previousElementSibling);
      if (button.dataset.sidebarMove === 'down' && row.nextElementSibling) list.insertBefore(row.nextElementSibling,row);
      refresh(); button.focus();
    });
    refresh();
  });
  const grid = document.querySelector('[data-public-shelf]');
  if (grid) {
    const cards = [...grid.children];
    const seriesCards = [...cards].sort((left, right) =>
      Number(left.dataset.seriesRank || 0) - Number(right.dataset.seriesRank || 0));
    const groups = new Map();
    const albumEntries = new Map([...document.querySelectorAll('template[data-album-series]')]
      .map(entry => [entry.dataset.albumSeries, entry]));
    cards.forEach(card => {
      const series = card.dataset.series;
      if (!series) return;
      if (!groups.has(series)) groups.set(series, []);
      groups.get(series).push(card);
    });
    const volumeNumber = card => Number(card.dataset.volume ?? Number.MAX_SAFE_INTEGER);
    groups.forEach(volumes => volumes.sort((left, right) => volumeNumber(left) - volumeNumber(right)));
    const switcher = document.querySelector('.shelf-view-switch');
    const depth = window.createDepthShelf?.(document.querySelector('.depth-shelf'), albumEntries);
    const catalogHeading = document.querySelector('.shelf-catalog-heading');
    const shelfOrder = [...seriesCards].sort((left, right) =>
      Number(left.dataset.seriesRank) - Number(right.dataset.seriesRank)
      || volumeNumber(left) - volumeNumber(right));
    let mode = 'series';
    const renderCatalog = () => {
      switcher.querySelectorAll('button').forEach(item =>
        item.setAttribute('aria-pressed', String(item.dataset.shelfView === mode)));
      grid.replaceChildren();
      const displayed = new Set();
      (mode === 'series' ? seriesCards : cards).forEach(card => {
        const name = card.dataset.series;
        if (mode !== 'series' || !name) { grid.append(card); return; }
        if (displayed.has(name)) return;
        displayed.add(name);
        const volumes = groups.get(name);
        const visible = volumes.filter(item => item.style.display !== 'none');
        if (!visible.length) return;
        const featured = volumes.find(item => item.hasAttribute('data-collection-cover'))
          || visible.find(item => item.querySelector('.book-cover img'))
          || visible[0];
        const cover = featured.querySelector('.book-cover').cloneNode(true);
        cover.classList.add('series-cover');
        cover.querySelector('.reading-label')?.remove();
        const total = Number(card.dataset.seriesTotal) || volumes.length;
        const finished = Number(card.dataset.seriesFinished) || 0;
        const badge = document.createElement('span');
        badge.className = 'reading-label';
        badge.textContent = `${total} 卷`;
        cover.append(badge);
        const copy = document.createElement('div');
        copy.className = 'series-info';
        const title = document.createElement('h3'); title.textContent = name;
        const progress = document.createElement('p');
        progress.className = 'series-progress';
        progress.textContent = `已读 ${finished} / ${total} 卷`;
        const stats = document.createElement('div');
        stats.className = 'series-stats';
        stats.append(progress);
        if (card.dataset.seriesCost) {
          const cost = document.createElement('span');
          cost.className = 'series-total-cost';
          cost.textContent = card.dataset.seriesCost;
          stats.append(cost);
        }
        const inner = document.createElement('div'); inner.className = 'book-grid series-books';
        volumes.forEach(item => inner.append(item));
        const expanded = Boolean(document.querySelector('.search-field input')?.value.trim()
            || new URLSearchParams(location.search).get('series'));
        const group = document.createElement('article');
        group.className = 'series-group';
        copy.append(title, stats);
        const actions = albumEntries.get(name).content.firstElementChild.cloneNode(true);
        const albumLink = actions.querySelector('a');
        const coverLink = albumLink.cloneNode(false);
        coverLink.className = 'album-card-cover';
        coverLink.setAttribute('aria-label', '进入《' + name + '》收藏册');
        coverLink.append(cover);
        const titleLink = albumLink.cloneNode(false);
        titleLink.textContent = name;
        title.replaceChildren(titleLink);

        const toggle = actions.querySelector('button');
        inner.id = toggle.getAttribute('aria-controls');
        const showVolumes = open => {
          inner.hidden = !open;
          toggle.setAttribute('aria-expanded', String(open));
          toggle.textContent = open ? '收起各卷 ↑' : '展开各卷 ↓';
        };
        toggle.addEventListener('click', () => showVolumes(inner.hidden));
        showVolumes(expanded);
        copy.append(actions);
        group.append(coverLink, copy, inner);
        grid.append(group);
      });
    };
    if (cards.length) {
      const renderShelf = () => {
        const visible = shelfOrder.filter(item => item.style.display !== 'none');
        depth?.update(visible);
        catalogHeading.hidden = !visible.length;
        renderCatalog();
      };
      catalogHeading.append(switcher);
      switcher.hidden = false;
      switcher.addEventListener('click', event => {
        const button = event.target.closest('[data-shelf-view]'); if (!button) return;
        mode = button.dataset.shelfView;
        renderCatalog();
      });
      window.addEventListener('shelf-filtered', renderShelf);
      renderShelf();
    }
  }
  const photos = [...document.querySelectorAll('[data-lightbox]')];
  if (!photos.length || !window.HTMLDialogElement) return;
  const dialog = document.createElement('dialog'); dialog.className = 'image-viewer'; dialog.setAttribute('aria-label','图片预览');
  dialog.innerHTML = '<div class="viewer-toolbar"><button type="button" data-prev aria-label="上一张">← 上一张</button><span data-counter></span><button type="button" data-next aria-label="下一张">下一张 →</button><button type="button" data-close autofocus>关闭 ✕</button></div><img alt=""><p class="viewer-caption"></p>';
  document.body.append(dialog);
  let current = 0; let opener;
  const show = index => {
    current = (index + photos.length) % photos.length;
    const source = photos[current]; const img = dialog.querySelector('img');
    img.src = source.href; img.alt = source.querySelector('img')?.alt || '图片';
    dialog.querySelector('[data-counter]').textContent = `${current+1} / ${photos.length}`;
    dialog.querySelector('.viewer-caption').textContent = img.alt;
    dialog.querySelector('[data-prev]').hidden = dialog.querySelector('[data-next]').hidden = photos.length < 2;
  };
  photos.forEach((link,index) => link.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); opener = link; show(index); dialog.showModal();
    document.documentElement.style.overflow = 'hidden';
  }));
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  dialog.querySelector('[data-prev]').onclick = () => show(current-1);
  dialog.querySelector('[data-next]').onclick = () => show(current+1);
  dialog.addEventListener('keydown', event => { if (event.key === 'ArrowLeft') show(current-1); if (event.key === 'ArrowRight') show(current+1); });
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => { document.documentElement.style.overflow = ''; opener?.focus(); });
})();
