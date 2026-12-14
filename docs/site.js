document.querySelector('main').innerHTML = `
  <header class="header">
    <h1>OSC Hub</h1>
    <nav class="tabs" aria-label="Разделы сайта">
      <a href="#hub" aria-current="page">Хаб</a>
      <a href="#modules">Модули</a>
    </nav>
  </header>
  <section id="hub" class="section" aria-label="Хаб">
    <iframe id="hub-panel" title="Панель OSC Hub" class="hub-panel"
      allow="local-network; loopback-network; local-network-access"></iframe>
    <article id="download" class="card hub-download" hidden>
      <h2>Скачать хаб</h2>
      <p class="description">Скачайте архив для своей системы, распакуйте его и запустите <code>OSC.Hub.Launcher</code>. Если хосту нужна среда .NET, лаунчер предложит её установить.</p>
      <div class="actions">
        <a id="download-windows" class="btn primary" hidden>Windows x64</a>
        <a id="download-linux" class="btn primary" hidden>Linux x64</a>
        <a class="btn" href="https://github.com/mihannnik/OSC-Hub/releases">Релизы на GitHub</a>
      </div>
    </article>
  </section>
  <section id="modules" class="section" aria-label="Модули" hidden>
    <p class="subtitle">Модули и обновления SDK устанавливаются в запущенный OSC Hub.</p>
    <div id="catalog" aria-busy="false"></div>
    <p id="fallback" class="fallback" role="status" hidden></p>
  </section>
`;

function installHref(entry) {
  const params = new URLSearchParams({
    url: entry.url,
    sha256: entry.sha256
  });
  if (entry.kind === 'sdk') {
    return `oschub://sdk?${params.toString()}`;
  }
  params.set('moduleId', entry.id);
  return `oschub://module?${params.toString()}`;
}

function renderCard(entry, installLabel) {
  const minHost = entry.minHostVersion
    ? `<p class="meta">Требуется хаб v${escapeHtml(entry.minHostVersion)} или новее</p>`
    : '';
  const repo = /^[\w.-]+\/[\w.-]+$/.test(entry.repo) ? entry.repo : '';
  return `
    <article class="card${entry.kind === 'sdk' ? ' card-sdk' : ''}">
      <div class="card-top">
        <h3>${escapeHtml(entry.displayName || entry.id)}</h3>
        <span class="version">v${escapeHtml(entry.version || '?')}</span>
      </div>
      <p class="description">${escapeHtml(entry.description || '')}</p>
      ${minHost}
      <div class="actions">
        <a class="btn primary" href="${installHref(entry)}">${installLabel}</a>
        ${repo ? `<a class="btn" href="https://github.com/${repo}" target="_blank" rel="noopener">GitHub</a>` : ''}
      </div>
    </article>`;
}

function escapeHtml(value) {
  const text = document.createElement('span');
  text.textContent = value;
  return text.innerHTML;
}

function renderCatalog(data) {
  const root = document.getElementById('catalog');
  const entries = Object.entries(data).map(([id, m]) => ({ id, kind: 'module', ...m }));
  const sdk = entries.filter(m => m.kind === 'sdk');
  const modules = entries.filter(m => m.kind !== 'sdk');
  modules.sort((a, b) => (a.displayName || a.id).localeCompare(b.displayName || b.id, 'ru'));

  if (!entries.length) {
    showCatalogMessage('В каталоге пока нет модулей.');
    return;
  }

  let html = '';
  if (sdk.length) {
    html += '<section class="section"><h2 class="section-title">Platform SDK</h2><div class="grid section-grid">';
    html += sdk.map(m => renderCard(m, 'Обновить SDK')).join('');
    html += '</div></section>';
  }
  if (modules.length) {
    html += '<section class="section"><h2 class="section-title">Модули</h2><div class="grid section-grid">';
    html += modules.map(m => renderCard(m, 'Установить')).join('');
    html += '</div></section>';
  }
  root.innerHTML = html;
}

const sections = {
  hub: document.getElementById('hub'),
  modules: document.getElementById('modules')
};
const tabs = Array.from(document.querySelectorAll('.tabs a'));
const catalog = document.getElementById('catalog');
const panel = document.getElementById('hub-panel');
const downloads = document.getElementById('download');
let panelState = 'checking';
let panelObserver;
let catalogRequest;
let releaseRequest;

function showCatalogMessage(message) {
  const fallback = document.getElementById('fallback');
  fallback.textContent = message;
  fallback.hidden = false;
}

function loadCatalog() {
  if (catalogRequest) return;
  document.getElementById('fallback').hidden = true;
  catalog.setAttribute('aria-busy', 'true');
  catalogRequest = fetch(new URL('./modules.json', import.meta.url), { cache: 'no-store' })
    .then(response => {
      if (!response.ok) throw new Error(response.status);
      return response.json();
    })
    .then(renderCatalog)
    .catch(() => {
      catalogRequest = undefined;
      showCatalogMessage('Не удалось загрузить каталог.');
    })
    .finally(() => catalog.setAttribute('aria-busy', 'false'));
}

function loadDownloads() {
  releaseRequest ??= fetch('https://api.github.com/repos/mihannnik/OSC-Hub/releases/latest')
    .then(response => response.ok ? response.json() : null)
    .then(release => {
      if (!Array.isArray(release?.assets)) return;
      const windows = release.assets.find(asset => asset.name === 'OSC_Hub-win-x64.zip')
        ?? release.assets.find(asset => /-win-x64-self-contained\.zip$/i.test(asset.name))
        ?? release.assets.find(asset => /-win-x64-framework-dependent\.zip$/i.test(asset.name));
      const linux = release.assets.find(asset => asset.name === 'OSC_Hub-linux-x64.tar.gz');
      for (const [id, asset] of [['download-windows', windows], ['download-linux', linux]]) {
        if (!asset?.browser_download_url?.startsWith('https://github.com/mihannnik/OSC-Hub/releases/download/'))
          continue;
        const link = document.getElementById(id);
        link.href = asset.browser_download_url;
        link.hidden = false;
      }
    })
    .catch(() => {});
}

function selectSection() {
  const selected = location.hash === '#modules' ? 'modules' : 'hub';
  for (const [id, section] of Object.entries(sections)) section.hidden = id !== selected;
  for (const tab of tabs) {
    if (tab.hash === `#${selected}`) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  if (selected === 'modules') {
    loadCatalog();
  } else {
    if (!panel.hasAttribute('src')) {
      const port = new URLSearchParams(location.search).get('port');
      const panelUrl = new URL('./panel/', import.meta.url);
      if (port) panelUrl.searchParams.set('port', port);
      panel.src = panelUrl.href;
    }
    updateDownloads();
  }
}

function updateDownloads() {
  downloads.hidden = panelState !== 'offline' && location.hash !== '#download';
  if (!downloads.hidden) loadDownloads();
}

panel.addEventListener('load', () => {
  panelObserver?.disconnect();
  const root = panel.contentDocument?.getElementById('root');
  if (!root) return;
  panelObserver = new ResizeObserver(() => {
    panel.style.height = `${Math.ceil(root.getBoundingClientRect().height + 4)}px`;
  });
  panelObserver.observe(root);
});

window.addEventListener('message', event => {
  if (event.origin !== location.origin || event.source !== panel.contentWindow ||
      event.data?.type !== 'osc-hub-panel-state') return;
  panelState = event.data.state;
  updateDownloads();
});

window.addEventListener('hashchange', selectSection);
selectSection();
