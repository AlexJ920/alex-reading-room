(() => {
  const entry = document.querySelector('.album-resume');
  const volumes = [...document.querySelectorAll('[data-resume-book]')];
  if (!entry || !volumes.length) return;
  const link = entry.querySelector('a');
  const chapter = entry.querySelector('small');
  const prefix = 'alex-reader-position-';

  function refresh() {
    let target = volumes.find(volume => volume.dataset.volume === '1') || volumes[0];
    let latest = null;
    for (const volume of volumes) {
      try {
        const saved = JSON.parse(localStorage.getItem(prefix + volume.dataset.resumeBook));
        if (!saved?.token || typeof saved.title !== 'string' || !saved.title) continue;
        // Older records have no reading date. Resolve ties in shelf order.
        if (!latest || (saved.lastReadAt || 0) > (latest.lastReadAt || 0)) {
          target = volume;
          latest = saved;
        }
      } catch { /* A missing or unreadable record does not prevent starting a volume. */ }
    }
    const url = new URL(target.href);
    url.hash = 'read';
    link.href = url.href;
    const label = '第 ' + target.dataset.volume + ' 卷';
    link.textContent = latest ? '继续阅读' + label : '从' + label + '开始';
    chapter.textContent = latest?.title || '';
    entry.hidden = false;
  }
  refresh();
  window.addEventListener('pageshow', refresh);
  window.addEventListener('storage', event => {
    if (!event.key || event.key.startsWith(prefix)) refresh();
  });
})();
