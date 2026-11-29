// The public cards supply the same titles, filters and destinations in Flask and Pages.
window.createDepthShelf = function (shelf, albums) {
  if (!shelf || !CSS.supports('transform-style', 'preserve-3d')) return null;
  const stage = shelf.querySelector('.depth-stage');
  const track = shelf.querySelector('.depth-track');
  const title = shelf.querySelector('.depth-title');
  const meta = shelf.querySelector('.depth-meta');
  const album = shelf.querySelector('.depth-album');
  const counter = shelf.querySelector('.depth-counter');
  const controls = shelf.querySelectorAll('[data-step]');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const pitch = 44;
  let entries = [];
  let position = 0;
  let destination = 0;
  let frame = 0;
  let wheelTimer = 0;
  let drag = null;
  let suppressClick = false;
  let selectedCard = null;
  const wrap = value => ((value % entries.length) + entries.length) % entries.length;
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const folio = number => String(number).padStart(2, '0');

  function makeBook(card, index) {
    const name = card.querySelector('.book-info h3').textContent.trim();
    const node = document.createElement('div');
    node.className = 'depth-book';
    node.dataset.index = index;
    node.setAttribute('aria-hidden', 'true');
    node.innerHTML = '<div class="depth-object"><div class="depth-pages"></div><div class="depth-spine"><small></small><b></b><span></span></div><div class="depth-front"></div></div>';
    node.querySelector('small').textContent = folio(index + 1);
    node.querySelector('b').textContent = card.dataset.series || name;
    node.querySelector('.depth-spine span').textContent = card.dataset.volume ? '卷' + card.dataset.volume : '';
    const front = node.querySelector('.depth-front');
    front.textContent = name;
    return {
      node, card, name, front, object: node.firstElementChild,
      cover: card.querySelector('.book-cover img')?.getAttribute('src'),
      link: card.querySelector('.book-title-link').href
    };
  }

  function describe() {
    const index = wrap(Math.round(position));
    const {card, name, link} = entries[index];
    selectedCard = card;
    title.textContent = name;
    title.href = link;
    const author = card.querySelector('.book-credits span')?.textContent.replace(/^(作者|出版社)：/, '');
    meta.textContent = [author, card.querySelector('.category-label').textContent,
      card.querySelector('.volume-status').textContent].filter(Boolean).join(' · ');
    const albumLink = albums.get(card.dataset.series)?.content.querySelector('a');
    album.hidden = !albumLink;
    if (albumLink) album.setAttribute('href', albumLink.getAttribute('href'));
    counter.textContent = folio(index + 1) + ' / ' + folio(entries.length);
  }

  function paint() {
    const count = entries.length;
    entries.forEach((entry, index) => {
      const delta = wrap(index - position + count / 2) - count / 2;
      const distance = Math.abs(delta);
      entry.node.hidden = distance > 12;
      if (entry.node.hidden) return;
      if (entry.cover && !entry.front.firstElementChild) {
        const image = new Image();
        image.alt = '';
        image.draggable = false;
        image.src = entry.cover;
        image.addEventListener('error', () => { image.hidden = true; image.style.display = 'none'; });
        entry.front.append(image);
      }
      const focus = Math.max(0, 1 - distance);
      const x = 'calc(-43% + var(--spine-step) * ' + delta + ' + var(--open-step) * ' + clamp(delta, 0, 1) + ')';
      entry.node.style.transform = 'translateX(' + x + ') translateY(' + (-13 * focus) + 'px)';
      entry.node.style.zIndex = String(100 + Math.round(focus * 100) - Math.round(delta));
      entry.object.style.transform = 'scale(' + (1 + 0.045 * focus) + ') rotateX(-9deg) rotateY(' + (82 - 56 * focus) + 'deg)';
    });
  }

  function stop() {
    cancelAnimationFrame(frame);
    clearTimeout(wheelTimer);
    frame = wheelTimer = 0;
  }

  function settle(target) {
    if (!entries.length) return;
    stop();
    destination = Math.round(target);
    const from = position;
    const start = performance.now();
    function tick(now) {
      const t = reducedMotion.matches ? 1 : Math.min(1, (now - start) / 260);
      position = from + (destination - from) * (1 - (1 - t) ** 3);
      paint();
      if (t < 1) frame = requestAnimationFrame(tick);
      else {
        position = destination = wrap(destination);
        frame = 0;
        describe();
      }
    }
    tick(start);
  }

  controls.forEach(button => button.addEventListener('click', () => settle(destination + Number(button.dataset.step))));
  stage.addEventListener('keydown', event => {
    if (!entries.length) return;
    const targets = {ArrowLeft: destination - 1, ArrowRight: destination + 1, Home: 0, End: entries.length - 1};
    if (event.key === 'Enter') title.click();
    else if (Object.hasOwn(targets, event.key)) settle(targets[event.key]);
    else return;
    event.preventDefault();
  });
  stage.addEventListener('click', event => {
    const node = event.target.closest('.depth-book');
    if (suppressClick || !node) return;
    const index = Number(node.dataset.index);
    if (index === wrap(Math.round(position))) {
      location.assign(entries[index].link);
      return;
    }
    const count = entries.length;
    settle(position + wrap(index - position + count / 2) - count / 2);
  });
  stage.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary || entries.length < 2) return;
    stop();
    suppressClick = false;
    drag = {id: event.pointerId, start: event.clientX, last: event.clientX, time: event.timeStamp, speed: 0};
  });
  stage.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    if (!suppressClick && Math.abs(event.clientX - drag.start) < 5) return;
    suppressClick = true;
    if (!stage.hasPointerCapture(drag.id)) stage.setPointerCapture(drag.id);
    const change = (drag.last - event.clientX) / pitch;
    drag.speed = change / Math.max(12, event.timeStamp - drag.time);
    position += change;
    drag.last = event.clientX;
    drag.time = event.timeStamp;
    paint();
  });
  function endDrag(event) {
    if (!drag || drag.id !== event.pointerId) return;
    const coast = event.type === 'pointerup' && event.timeStamp - drag.time < 100 && !reducedMotion.matches
      ? clamp(drag.speed * 95, -3, 3) : 0;
    drag = null;
    if (suppressClick || position !== Math.round(position)) settle(position + coast);
    setTimeout(() => { suppressClick = false; }, 0);
  }
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
  stage.addEventListener('wheel', event => {
    if (event.ctrlKey || entries.length < 2 || drag) return;
    const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
    if (!horizontal && !event.shiftKey) return;
    event.preventDefault();
    stop();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientWidth : 1;
    position += clamp((horizontal ? event.deltaX : event.deltaY) * unit / pitch, -4, 4);
    paint();
    wheelTimer = setTimeout(() => settle(position), 100);
  }, {passive: false});

  return {
    update(cards) {
      stop();
      drag = null;
      shelf.hidden = !cards.length;
      entries = cards.map(makeBook);
      track.replaceChildren(...entries.map(entry => entry.node));
      if (!entries.length) return;
      position = destination = Math.max(0, cards.indexOf(selectedCard));
      controls.forEach(button => { button.disabled = entries.length === 1; });
      paint();
      describe();
    }
  };
};
