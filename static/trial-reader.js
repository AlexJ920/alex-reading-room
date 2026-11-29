(() => {
  const root = document.querySelector('[data-trial-reader]');
  if (!root) return;
  const find = selector => root.querySelector(selector);
  const dialog = find('dialog');
  const opener = find('[data-open-reader]');
  const picker = find('input[type=file]');
  const toc = find('.reader-toc');
  const directory = document.querySelector('.detail-directory');
  const pane = find('.reader-pane');
  const prose = find('.reader-prose');
  const nextVolume = find('[data-next-volume]');
  const imageView = find('.reader-image-view');
  let imageIndex = 0;
  function showImage(image) {
    const images = [...prose.querySelectorAll('.reader-figure img')];
    imageIndex = images.indexOf(image);
    const large = imageView.querySelector('img');
    large.src = image.currentSrc || image.src;
    large.alt = image.alt;
    imageView.querySelector('span').textContent = (imageIndex + 1) + ' / ' + images.length;
    imageView.querySelector('[data-image-step="-1"]').disabled = imageIndex < 1;
    imageView.querySelector('[data-image-step="1"]').disabled = imageIndex >= images.length - 1;
    if (!imageView.open) imageView.showModal();
  }
  const stepImage = step => {
    const image = prose.querySelectorAll('.reader-figure img')[imageIndex + step];
    if (image) showImage(image);
  };
  imageView.querySelector('[data-image-close]').onclick = () => imageView.close();
  imageView.querySelectorAll('[data-image-step]').forEach(button => {
    button.onclick = () => stepImage(Number(button.dataset.imageStep));
  });
  imageView.onkeydown = event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault(); stepImage(event.key === 'ArrowLeft' ? -1 : 1);
  };
  imageView.onclose = () => imageView.querySelector('img').removeAttribute('src');
  function imageButton(img) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'reader-figure';
    button.setAttribute('aria-label', '放大' + img.alt);
    button.append(img);
    button.onclick = () => showImage(img);
    return button;
  }
  const hint = find('.reader-hint');
  const message = find('.reader-message');
  const bookKey = root.dataset.trialReader;
  const seriesKey = 'mimosa-wenku8-collection';
  const progressKey = 'alex-reader-position-' + bookKey;
  let record, book, database;
  let chapter = 0, revision = 0, urls = [], ready = false;
  let progress = {};
  try { progress = JSON.parse(localStorage.getItem(progressKey)) || {}; } catch {}

  function notify(text) {
    hint.textContent = text;
    hint.hidden = !text;
    message.textContent = text;
    message.hidden = !dialog.open || !text;
  }
  function refreshEntry() {
    opener.textContent = !record ? '导入电子书' : progress.token === record.token
      ? '继续阅读 · ' + progress.title : '开始阅读';
  }
  function listChapters() {
    const buttons = book.chapters.map((item, index) => {
      const li = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = item.title;
      button.onclick = () => openBook(index);
      li.append(button);
      return li;
    });
    directory.querySelector('ol').replaceChildren(...buttons);
    directory.querySelector('small').textContent = buttons.length + ' 节';
    directory.hidden = false;
    markDirectory(progress.token === record.token ? progress.chapter : -1);
  }
  function markDirectory(index) {
    directory.querySelector('[aria-current]')?.removeAttribute('aria-current');
    directory.querySelector('ol').children[index]?.firstElementChild.setAttribute('aria-current', 'location');
  }
  async function storeFile(operation, value, key = bookKey) {
    if (!database) {
      database = await new Promise((resolve, reject) => {
        const req = indexedDB.open('alex-reading-files', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('books');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return new Promise((resolve, reject) => {
      const tx = database.transaction('books', operation === 'get' ? 'readonly' : 'readwrite');
      const store = tx.objectStore('books');
      const request = operation === 'get' ? store.get(key) : store.put(value, key);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  }

  const chapterHeading = /^(?:第[零〇一二三四五六七八九十百千万两\d０-９]+[卷章节話话幕部篇]|序章|序幕|序言|楔子|终章|終章|尾声|尾聲|后记|後記|番外|chapter\s+\d+|prologue\b|epilogue\b)/i;
  // Paragraph endings from the imported Taiwan edition, aligned to the EPUB plates.
  const firstVolumePlates = {
    '第一章 神明搞错了': [
      ['因此不停地喘气。', 9], ['这是、不、不是——」', 10], ['谆谆教诲似的温柔表情。', 11],
      ['这三岔路口的不同方向。', 12], ['汐事不关己似地说著，露出柔和的笑容。', 13],
      ['把OK绷缠绕在我的手指上。', 14], ['汐无力地笑著，缓缓地抬起头。', 15]
    ],
    '第二章 崩毁': [
      ['「你好，纸木同学。」', 16], ['纯粹是出于我的善意。」', 17], ['把嘴唇按在我的唇上。', 18]
    ]
  };

  function prepareWenkuTxt(chapters) {
    const first = chapters[0];
    const banner = /^[★☆]+轻小说文库\(www\.wenku8\.com\)[☆★]+$/i;
    if (first.title === '正文' && first.lines.every(line => banner.test(line))) chapters.shift();
    for (const {lines} of chapters) {
      if (/^(台版|网译版) 转自 轻之国度$/.test(lines[0])) {
        lines.shift();
        while (lines.length && /^(轻之国度×天使动漫录入组$|(?:图源|扫图|录入|修图|翻译)[：:])/.test(lines[0])) lines.shift();
      }
      if (/^更多精彩热门日本轻小说.*www\.wenku8\.com/i.test(lines.at(-1))) {
        lines.pop();
        if (/^[◆◇]+$/.test(lines.at(-1))) lines.pop();
      }
    }
  }

  async function parseTxt(file) {
    const buffer = await file.arrayBuffer();
    const bom = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
    let text;
    try {
      if (bom[0] === 255 && bom[1] === 254) text = new TextDecoder('utf-16le', {fatal: true}).decode(buffer);
      else if (bom[0] === 254 && bom[1] === 255) text = new TextDecoder('utf-16be', {fatal: true}).decode(buffer);
      else {
        try { text = new TextDecoder('utf-8', {fatal: true}).decode(buffer); }
        catch { text = new TextDecoder('gb18030', {fatal: true}).decode(buffer); }
      }
    } catch { throw Error('文件编码无法识别，请选择 UTF-8 或带编码标记的 UTF-16 文本。'); }
    if (/[\u0000\uFFFD]/u.test(text)) throw Error('文件含有损坏的字符，请重新选择完整的文本。');
    const chapters = [];
    const lines = text.split(/\r\n?|\n/);
    const volumeHeading = /^第[零〇一二三四五六七八九十百\d]+卷\s+(?=\S)/u;
    const volumeHeaders = lines.filter(raw => raw.trim().length <= 75 && volumeHeading.test(raw.trim()));
    const ownPrefix = '第' + '一二三四五'[Number(root.dataset.volume) - 1] + '卷 ';
    const wenku = /轻小说文库\(www\.wenku8\.com\)/i.test(text.slice(0, 150)) && volumeHeaders.length > 0;
    if (wenku && !volumeHeaders.some(line => line.trim().startsWith(ownPrefix))) throw Error('此文件没有当前卷。');
    let inVolume = !wenku;
    const heading = volumeHeaders.length > 1 ? volumeHeading : chapterHeading;
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      if (wenku && volumeHeading.test(line) && line.length <= 75) inVolume = line.startsWith(ownPrefix);
      if (!inVolume) continue;
      if (line.length <= 75 && heading.test(line)) {
        const title = line.replace(volumeHeading, '');
        chapters.push({title, lines: []});
      }
      else {
        if (!chapters.length) chapters.push({title: '正文', lines: []});
        chapters.at(-1).lines.push(wenku ? line.replace(/&#10045;/g, '✽') : line);
      }
    }
    if (!chapters.length) throw Error('这个 TXT 没有可显示的文字。');
    const firstVolume = root.dataset.volume === '1' && chapters.some(item => item.title === '第一章 神明搞错了');
    if (firstVolume || wenku) prepareWenkuTxt(chapters);
    // Keep a short source notice with the opening chapter, outside the contents list.
    if (chapters.length > 1 && chapters[0].title === '正文' && chapters[0].lines.length <= 3) {
      const preamble = chapters.shift();
      chapters[0].lines.unshift(...preamble.lines);
    }
    return {chapters, load: async index => {
      const {title, lines} = chapters[index];
      const plates = [...(firstVolume && firstVolumePlates[title] || [])];
      const blocks = [];
      for (const text of lines) {
        blocks.push({text});
        const match = plates.findIndex(([ending]) => text.endsWith(ending));
        if (match >= 0) {
          const [, number] = plates[match];
          blocks.push({plate: number});
          plates.splice(match, 1);
        }
      }
      return blocks;
    }};
  }

  const elements = (node, name) => Array.from(node.getElementsByTagNameNS('*', name));
  // Resolve package-relative paths inside the ZIP. Never fetch URLs from book content.
  function localPath(base, ref) {
    if (!ref || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(ref)) return '';
    return decodeURIComponent(new URL(ref, 'https://epub.invalid/' + base).pathname.slice(1));
  }
  async function parseEpub(file) {
    const zip = await JSZip.loadAsync(file);
    async function xml(path) {
      const entry = zip.file(path);
      if (!entry) throw Error('EPUB 缺少资源：' + path);
      const bytes = await entry.async('uint8array');
      const prefix = new TextDecoder('ascii').decode(bytes.subarray(0, 200));
      const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le'
        : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be'
        : prefix.match(/^\s*<\?xml\s[^?]*encoding=["']([^"']+)/i)?.[1] || 'utf-8';
      const source = new TextDecoder(encoding, {fatal: true}).decode(bytes);
      if (source.includes('\uFFFD')) throw Error('EPUB 章节含损坏字符：' + path);
      const doc = new DOMParser().parseFromString(source, 'application/xml');
      if (elements(doc, 'parsererror').length) throw Error('无法解析 EPUB 文档：' + path);
      return doc;
    }
    const container = await xml('META-INF/container.xml');
    const opf = elements(container, 'rootfile')[0]?.getAttribute('full-path');
    const pkg = await xml(opf);
    const seriesEdition = elements(pkg, 'identifier').some(el => el.textContent.trim() === 'urn:alex-books:mimosa:wenku8:2993');
    const manifest = new Map();
    for (const item of elements(pkg, 'item')) {
      const path = localPath(opf, item.getAttribute('href'));
      manifest.set(item.getAttribute('id'), {path, type: item.getAttribute('media-type'),
        props: (item.getAttribute('properties') || '').split(/\s+/)});
    }
    const labels = new Map();
    const nav = [...manifest.values()].find(item => item.props.includes('nav'));
    const ncx = [...manifest.values()].find(item => item.type === 'application/x-dtbncx+xml');
    if (nav || ncx) {
      const resource = nav || ncx;
      const doc = await xml(resource.path);
      const contents = elements(doc, 'nav').find(n => n.getAttribute('epub:type')?.split(/\s+/).includes('toc')) || doc;
      for (const link of elements(contents, nav ? 'a' : 'navPoint')) {
        const ref = nav ? link.getAttribute('href') : elements(link, 'content')[0]?.getAttribute('src');
        const label = (nav ? link : elements(link, 'navLabel')[0])?.textContent.trim();
        const path = localPath(resource.path, ref);
        if (label && !labels.has(path)) labels.set(path, label);
      }
    }
    const chapters = [];
    const spine = elements(pkg, 'itemref');
    // A chapter can span several spine documents, especially in the fifth volume.
    // Volume one's saved positions use the original spine indexes.
    const groupByContents = labels.size > 0 && root.dataset.volume !== '1';
    for (const ref of spine) {
      const item = manifest.get(ref.getAttribute('idref'));
      if (!item || !zip.file(item.path) || !/html/.test(item.type)) continue;
      if (seriesEdition && !item.path.startsWith('EPUB/v' + root.dataset.volume + '/')) continue;
      if (groupByContents && ref.getAttribute('linear') === 'no' && !labels.has(item.path)) continue;
      const label = labels.get(item.path);
      if (groupByContents && !label && chapters.length) {
        chapters.at(-1).paths.push(item.path);
      } else {
        const fallback = groupByContents && item.path.endsWith('titlepage.xhtml') ? '封面' : '第 ' + (chapters.length + 1) + ' 节';
        chapters.push({paths: [item.path], title: label || fallback});
      }
    }
    if (!chapters.length) throw Error('这个 EPUB 没有可读取的章节。');
    const resources = new Map([...manifest.values()].map(item => [item.path, item.type]));
    // These editions have different translated headings and different spine layouts.
    const earlyPlates = ['illus0001.xhtml', 'contents.xhtml', 'illus0002.xhtml', 'illus0003.xhtml', 'illus0004.xhtml'];
    const editions = {
      1: [
        ['第一章 神明搞错了', 'pre.xhtml', 'chapter0001.xhtml'], ['第二章 崩毁', 'chapter0002.xhtml'],
        ['后记', 'post.xhtml'], ['插图', ...earlyPlates], ['Melonbooks特典 狗派？猫派？', 'chapter0003.xhtml'],
        ['Gamers特典 Mix!', 'chapter0004.xhtml']
      ],
      2: [
        ['第三章 小丑鱼之歌', 'chapter0001.xhtml'], ['第四章 罗密欧与自我厌恶', 'chapter0002.xhtml'],
        ['幕间', 'chapter0003.xhtml'], ['插图', ...earlyPlates], ['Melonbooks特典 二人的憧憬', 'chapter0004.xhtml']
      ],
      3: [
        ['幕间', 'chapter0001.xhtml'], ['第五章 VS.', 'chapter0002.xhtml'], ['第六章 亚里沙暴乱', 'chapter0003.xhtml'],
        ['后记', 'post.xhtml'], ['插图', ...earlyPlates]
      ],
      4: [
        ['第七章 令人爱怜的岁月', 'chapter0001.xhtml'], ['第八章 晴雪之月', 'chapter0002.xhtml'],
        ['幕间', 'chapter0003.xhtml'], ['后记', 'polo.xhtml'], ['插图', ...earlyPlates]
      ],
      5: [
        ['幕间', 'chapter3.html'], ['第九章 前哨战①', 'chapter4_split_000.html'], ['第九章 前哨战②', 'chapter4_split_001.html'],
        ['第十章 北行①', 'chapter5_split_000.html'], ['第十章 北行②', 'chapter5_split_001.html'], ['第十章 北行③', 'chapter5_split_002.html'],
        ['访谈纪录', 'chapter6.html'], ['终篇 在这之后的故事', 'chapter7.html'], ['后记', 'chapter8.html'], ['插图', 'chapter2.html']
      ]
    };
    const directorySpec = editions[root.dataset.volume];
    const paths = new Map(chapters.flatMap(item => item.paths).map(path => [path.split('/').pop(), path]));
    const curated = directorySpec?.every(([, ...names]) => names.every(name => paths.has(name)))
      && directorySpec.map(([title, ...names]) => ({title, paths: names.map(name => paths.get(name))}));
    // The reference edition divides these chapters at scene breaks inside spine files.
    if (curated && root.dataset.volume === '5') {
      for (const [before, file, marker] of [
        [1, 'chapter4_split_000.html', '没有繁琐的课程，没有令人沮丧的测试'],
        [3, 'chapter5_split_001.html', '修学旅行的第二天。'],
        [4, 'chapter5_split_002.html', '回到定山溪的酒店，吃完晚餐后']
      ]) {
        const path = paths.get(file);
        const left = curated[before], right = curated[before + 1];
        if (!left.paths.includes(path)) left.paths.push(path);
        if (!right.paths.includes(path)) right.paths.unshift(path);
        left.end = right.start = {path, marker};
      }
    }
    async function loadDocument(documentPath) {
      const doc = await xml(documentPath);
      const body = elements(doc, 'body')[0];
      if (!body) throw Error('这章缺少正文。');
      const blocks = [];
      const inlineNotes = new Map();
      for (const link of elements(body, 'a')) {
        if (link.getAttribute('epub:type') !== 'noteref') continue;
        const text = elements(link, 'img')[0]?.getAttribute('zy-footnote');
        if (text) inlineNotes.set(link.getAttribute('href')?.split('#')[1], text);
      }
      let line = '';
      function flush() { if (line.trim()) blocks.push({text: line.trim()}); line = ''; }
      function walk(node) {
        if (node.nodeType === 3 || node.nodeType === 4) { line += node.textContent; return; }
        if (node.nodeType !== 1) return;
        const tag = node.localName.toLowerCase();
        if (['script','style','iframe','object','audio','video'].includes(tag)) return;
        if (tag === 'aside' && inlineNotes.has(node.id)) return;
        if (tag === 'a' && node.getAttribute('epub:type') === 'noteref') {
          const note = inlineNotes.get(node.getAttribute('href')?.split('#')[1]);
          if (note) { line += '（' + note.trim() + '）'; return; }
        }
        if (tag === 'img' || tag === 'image') {
          const ref = node.getAttribute('src') || node.getAttribute('href') || node.getAttribute('xlink:href');
          const path = localPath(documentPath, ref);
          const type = resources.get(path);
          if (/^image\/(jpeg|png|gif|webp|avif)$/i.test(type) && zip.file(path)) {
            flush();
            blocks.push({entry: zip.file(path), path, type, alt: node.getAttribute('alt') || '书中插图'});
          }
          return;
        }
        const block = /^(?:p|h[1-6]|div|section|br|li|blockquote|figure|figcaption|tr)$/.test(tag);
        if (block) flush();
        node.childNodes.forEach(walk);
        if (block) flush();
      }
      walk(body); flush();
      return blocks;
    }
    const contents = curated || chapters;
    async function load(index) {
      const section = contents[index];
      const gallery = curated && section.title === '插图';
      const documents = gallery ? [...new Set([...section.paths, ...contents.flatMap(item => item.paths)])] : section.paths;
      let blocks = (await Promise.all(documents.map(async path => {
        const body = await loadDocument(path);
        if (gallery) return body;
        function boundary(edge, fallback) {
          if (edge?.path !== path) return fallback;
          const i = body.findIndex(block => block.text?.startsWith(edge.marker));
          if (i < 0) throw Error('此 EPUB 的分节与文库版不同，请导入文库校对版。');
          return i > 0 && body[i - 1].text === '*' ? i - 1 : i;
        }
        return body.slice(boundary(section.start, 0), boundary(section.end, body.length));
      }))).flat();
      if (gallery) blocks = [...new Map(blocks.filter(b => b.entry).map(b => [b.path, b])).values()];
      return Promise.all(blocks.map(async block => block.entry
        ? {blob: new Blob([await block.entry.async('arraybuffer')], {type: block.type}), alt: block.alt} : block));
    }
    return {chapters: contents, load, seriesEdition, legacyChapters: curated ? chapters : null};
  }

  const parse = file => /\.epub$/i.test(file.name) ? parseEpub(file) : parseTxt(file);
  const directoryVersion = ['1', '5'].includes(root.dataset.volume) ? 2 : 1;
  // Old progress points into the EPUB table of contents, which included front matter.
  function restoreDirectoryPosition() {
    if (!book.legacyChapters || progress.directoryVersion >= directoryVersion || progress.token !== record.token) return;
    if (root.dataset.volume === '5' && progress.directoryVersion === 1) {
      const moved = progress.chapter >= 1 && progress.chapter <= 5;
      progress = {...progress, directoryVersion, ...(moved ? {top: 0, anchor: null, remainingParts: 0} : {})};
      try { localStorage.setItem(progressKey, JSON.stringify(progress)); } catch {}
      return;
    }
    const old = book.legacyChapters[progress.chapter];
    const index = old ? book.chapters.findIndex(item => item.paths.includes(old.paths[0])) : -1;
    const chapter = Math.max(0, index);
    const parts = index < 0 ? [] : book.chapters.slice(index + 1).filter(item => old.paths.includes(item.paths[0]));
    progress = {...progress, chapter, title: book.chapters[chapter].title, directoryVersion,
      top: index < 0 || book.chapters[chapter].title === '插图' ? 0 : progress.top,
      remainingParts: parts.length};
    try { localStorage.setItem(progressKey, JSON.stringify(progress)); } catch {}
  }
  // Direct children keep their order across font changes and search highlighting.
  function visibleBlock() {
    const edge = pane.getBoundingClientRect().top;
    if (edge < prose.getBoundingClientRect().top) return null;
    const blocks = prose.children;
    let low = 0, high = blocks.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (blocks[mid].getBoundingClientRect().bottom <= edge) low = mid + 1;
      else high = mid;
    }
    const rect = blocks[low]?.getBoundingClientRect();
    return rect?.height ? {index: low, fraction: (edge - rect.top) / rect.height} : null;
  }
  function restoreScroll(anchor, fallback) {
    const rect = prose.children[anchor?.index]?.getBoundingClientRect();
    pane.scrollTop = rect?.height && Number.isFinite(anchor.fraction)
      ? pane.scrollTop + rect.top - pane.getBoundingClientRect().top + rect.height * anchor.fraction
      : fallback;
  }
  let lastLayout;
  function savePosition(enteredChapter = false) {
    if (!ready || !dialog.open) return;
    const layout = [prose.clientWidth, prose.offsetHeight, pane.clientHeight].join('/');
    if (lastLayout !== layout && enteredChapter !== true) restoreScroll(progress.anchor, progress.top);
    lastLayout = layout;
    const top = pane.scrollTop;
    if (enteredChapter !== true && progress.token === record.token && progress.chapter === chapter && progress.top === top) return;
    progress = {token: record.token, chapter, top, anchor: visibleBlock(), title: book.chapters[chapter].title, directoryVersion, lastReadAt: Date.now()};
    try { localStorage.setItem(progressKey, JSON.stringify(progress)); } catch {}
    refreshEntry();
  }
  function clearUrls() { urls.forEach(url => URL.revokeObjectURL(url)); urls = []; }
  async function showChapter(index, top = 0, remainingParts = 0, anchor = null) {
    const version = ++revision;
    savePosition();
    ready = false;
    if (nextVolume) nextVolume.hidden = true;
    find('[data-next]').hidden = false;
    find('[data-next]').disabled = true;
    message.hidden = true;
    try {
      const blocks = await book.load(index);
      if (revision !== version || !dialog.open) return;
      clearUrls();
      const content = document.createDocumentFragment();
      const images = [];
      const isGallery = book.chapters[index].title === '插图';
      const figures = isGallery ? document.createElement('div') : content;
      if (isGallery) { figures.className = 'reader-gallery'; content.append(figures); }
      const supplement = find('[data-volume-art]') && !blocks.length && book.chapters[index].title === '插图'
        && book.chapters.some(item => item.title.includes('神明搞错了'));
      if (supplement) {
        for (const original of find('[data-volume-art]').content.querySelectorAll('img')) {
          figures.append(imageButton(original.cloneNode(true)));
        }
      } else if (!blocks.length) {
        content.append('此章节在导入的文件中没有正文或插图。');
      }
      for (const block of blocks) {
        if (block.blob || block.plate) {
          const img = block.plate ? find('[data-volume-art]').content.children[block.plate - 1].cloneNode(true) : new Image();
          if (block.blob) {
            img.alt = block.alt;
            img.src = URL.createObjectURL(block.blob);
            urls.push(img.src);
          } else {
            img.loading = 'eager';
          }
          images.push(img.decode().catch(() => {}));
          figures.append(imageButton(img));
        } else {
          const p = document.createElement('p');
          p.textContent = block.text;
          content.append(p);
        }
      }
      prose.replaceChildren(content);
      dialog.dispatchEvent(new Event('reader-chapter'));
      chapter = index;
      markDirectory(index);
      pane.querySelector('h2').textContent = book.chapters[index].title;
      [...toc.children].forEach((item, i) => i === index ? item.setAttribute('aria-current', 'location') : item.removeAttribute('aria-current'));
      find('.reader-count').textContent = (index + 1) + ' / ' + book.chapters.length;
      find('[data-prev]').disabled = index === 0;
      find('[data-next]').disabled = index === book.chapters.length - 1;
      if (nextVolume && index === book.chapters.length - 1) {
        nextVolume.hidden = false;
        find('[data-next]').hidden = true;
      }
      if (top) await Promise.all(images);
      if (revision !== version || !dialog.open) return;
      if (remainingParts > 0 && top >= prose.offsetHeight) {
        return showChapter(index + 1, top - prose.offsetHeight, remainingParts - 1);
      }
      restoreScroll(anchor, top);
      ready = true;
      savePosition(true);
    } catch (error) {
      if (version === revision) { ready = false; notify('打开章节失败。' + error.message); }
    }
  }
  function openBook(selected) {
    const buttons = book.chapters.map((item, i) => {
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = item.title;
      button.onclick = () => showChapter(i);
      return button;
    });
    toc.replaceChildren(...buttons);
    const resume = progress.token === record.token && book.chapters[progress.chapter];
    if (!dialog.open) dialog.showModal();
    return showChapter(selected ?? (resume ? progress.chapter : 0),
      selected === undefined && resume ? progress.top : 0,
      selected === undefined && resume ? progress.remainingParts : 0,
      selected === undefined && resume ? progress.anchor : null);
  }
  opener.onclick = async () => {
    if (!record) { picker.click(); return; }
    try { book ||= await parse(record.file); await openBook(); }
    catch (error) { notify('打开失败，请重新选择本卷文件。' + error.message); picker.click(); }
  };
  picker.onchange = async () => {
    const file = picker.files[0];
    picker.value = '';
    if (!file) return;
    if (!/\.(epub|txt)$/i.test(file.name)) { notify('请选择 EPUB 或 TXT 文件。'); return; }
    opener.disabled = find('[data-replace]').disabled = true;
    try {
      const parsed = await parse(file);
      await parsed.load(0);
      const next = {file, savedAt: Date.now(), token: Date.now() + '-' + Math.random()};
      let persisted = true;
      try { await storeFile('put', next, parsed.seriesEdition ? seriesKey : bookKey); } catch { persisted = false; }
      ready = false;
      record = next; book = parsed;
      if (parsed.seriesEdition) restoreSeriesPosition();
      listChapters();
      refreshEntry();
      notify('');
      await openBook();
      if (!persisted) notify('浏览器无法保存电子书，本次仍可阅读。关闭页面后需要重新导入。');
    } catch (error) { notify('导入失败，请检查文件。' + error.message); }
    finally { opener.disabled = find('[data-replace]').disabled = false; }
  };
  find('[data-prev]').onclick = () => showChapter(chapter - 1);
  find('[data-next]').onclick = () => showChapter(chapter + 1);
  find('[data-replace]').onclick = () => picker.click();
  find('[data-close]').onclick = () => { savePosition(); dialog.close(); };
  pane.addEventListener('scroll', savePosition, {passive: true});
  const layoutObserver = new ResizeObserver(() => savePosition());
  layoutObserver.observe(prose);
  layoutObserver.observe(pane);
  dialog.addEventListener('cancel', savePosition);
  window.addEventListener('pagehide', savePosition);
  dialog.onclose = () => { revision++; ready = false; clearUrls(); prose.replaceChildren(); };
  root.hidden = false;
  opener.disabled = true;
  function restoreSeriesPosition() {
    if (!progress.title || progress.token === record.token) return;
    const index = book.chapters.findIndex(item => item.title === progress.title);
    if (index < 0) return;
    progress = {...progress, token: record.token, chapter: index, top: 0, anchor: null, remainingParts: 0, directoryVersion};
    try { localStorage.setItem(progressKey, JSON.stringify(progress)); } catch {}
  }
  function readFromLink() {
    if (location.hash !== '#read' || opener.disabled) return;
    history.replaceState(history.state, '', location.pathname + location.search);
    if (book) openBook();
    else opener.focus();
  }
  window.addEventListener('hashchange', readFromLink);
  (async () => {
    const own = await storeFile('get');
    const series = await storeFile('get', undefined, seriesKey);
    const saved = series && (!own || series.savedAt >= (own.savedAt || 0)) ? series : own;
    if (!saved) return;
    record = saved;
    book = await parse(saved.file);
    if (book.seriesEdition) restoreSeriesPosition();
    notify('');
    restoreDirectoryPosition();
    refreshEntry();
    listChapters();
  })()
    .catch(error => notify('无法打开已存的电子书。' + error.message))
    .finally(() => {
      opener.disabled = false;
      readFromLink();
    });
})();
