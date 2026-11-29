(() => {
  const dialog = document.querySelector('.trial-reader');
  if (!dialog) return;
  const options = dialog.querySelector('#reader-options');
  const selects = [...options.querySelectorAll('select')];
  const key = 'alex-reader-typesetting';
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
  for (const select of selects) {
    if ([...select.options].some(option => option.value === saved[select.name])) select.value = saved[select.name];
  }
  function apply() {
    const values = Object.fromEntries(selects.map(select => [select.name, select.value]));
    dialog.dataset.theme = values.theme;
    dialog.dataset.font = values.font;
    const units = {size: 'px', margin: '%', leading: '', spacing: 'em', indent: 'em', align: ''};
    for (const [name, unit] of Object.entries(units)) dialog.style.setProperty('--reader-' + name, values[name] + unit);
    return values;
  }
  apply();
  options.onchange = () => {
    const values = apply();
    try { localStorage.setItem(key, JSON.stringify(values)); } catch {}
  };

  const search = dialog.querySelector('#reader-search');
  const input = search.querySelector('input');
  const output = search.querySelector('output');
  const prose = dialog.querySelector('.reader-prose');
  let matches = [], index = -1;
  function clear() {
    for (const mark of matches) {
      const parent = mark.parentNode;
      mark.replaceWith(mark.textContent);
      parent?.normalize();
    }
    matches = [];
    index = -1;
    output.textContent = '';
  }
  function next() {
    if (!matches.length) return;
    matches[index]?.classList.remove('current-match');
    index = (index + 1) % matches.length;
    matches[index].classList.add('current-match');
    matches[index].scrollIntoView({block: 'center'});
    output.textContent = (index + 1) + ' / ' + matches.length;
  }
  function searchChapter() {
    clear();
    const query = input.value.trim();
    if (!query) return;
    for (const p of prose.querySelectorAll('p')) {
      const text = p.textContent;
      let start = text.indexOf(query);
      if (start < 0) continue;
      const pieces = document.createDocumentFragment();
      let cursor = 0;
      while (start !== -1) {
        const mark = document.createElement('mark');
        mark.textContent = query;
        pieces.append(text.slice(cursor, start), mark);
        matches.push(mark);
        cursor = start + query.length;
        start = text.indexOf(query, cursor);
      }
      pieces.append(text.slice(cursor));
      p.replaceChildren(pieces);
    }
    if (matches.length) next();
    else output.textContent = '本章无匹配';
  }
  search.onsubmit = event => { event.preventDefault(); next(); };
  input.oninput = searchChapter;
  const panels = [...dialog.querySelectorAll('[data-panel]')];
  const compact = matchMedia('(max-width: 760px), (pointer: coarse) and (max-height: 520px)');
  const contentsButton = dialog.querySelector('[aria-controls="reader-directory"]');
  function toggle(active) {
    for (const button of panels) {
      const open = active === button && button.getAttribute('aria-expanded') !== 'true';
      button.setAttribute('aria-expanded', String(open));
      document.getElementById(button.dataset.panel).hidden = !open && (button !== contentsButton || compact.matches);
    }
    if (search.hidden) { input.value = ''; clear(); }
    else input.focus();
  }
  for (const button of panels) button.onclick = () => toggle(button);
  function adaptDirectory() {
    contentsButton.hidden = !compact.matches;
    toggle(null);
  }
  compact.addEventListener('change', adaptDirectory);
  adaptDirectory();
  dialog.querySelector('.reader-toc').addEventListener('click', event => {
    if (compact.matches && event.target.closest('button')) {
      toggle(null);
      dialog.querySelector('.reader-pane').focus({preventScroll: true});
    }
  });
  dialog.addEventListener('reader-chapter', () => { input.value = ''; clear(); });
  dialog.addEventListener('close', () => toggle(null));
})();
