const hubRelease = 'https://github.com/mihannnik/OSC-Hub/releases/tag/1.1';
const hubDownloads = 'https://github.com/mihannnik/OSC-Hub/releases/download/1.1';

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
      <p class="description">Скачайте лаунчер и ZIP для своей системы и положите их в одну папку. При запуске лаунчер сам распакует хаб. На Linux сначала выполните <code>chmod +x OSC.Hub.Launcher</code>.</p>
      <div class="download-platforms">
        <section aria-labelledby="download-windows">
          <h3 id="download-windows">Windows x64</h3>
          <div class="actions">
            <a class="btn primary" href="${hubDownloads}/OSC.Hub.Launcher.exe">Лаунчер</a>
            <a class="btn" href="${hubDownloads}/OSC_Hub-win-x64.zip">ZIP с хабом</a>
          </div>
        </section>
        <section aria-labelledby="download-linux">
          <h3 id="download-linux">Linux x64</h3>
          <div class="actions">
            <a class="btn primary" href="${hubDownloads}/OSC.Hub.Launcher">Лаунчер</a>
            <a class="btn" href="${hubDownloads}/OSC_Hub-linux-x64.zip">ZIP с хабом</a>
          </div>
        </section>
      </div>
      <p class="meta download-release"><a href="${hubRelease}">Релиз 1.1 на GitHub</a></p>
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

function showCatalogMessage(message) {
  const fallback = document.getElementById('fallback');
  fallback.textContent = message;
  fallback.hidden = false;
}

function loadCatalog() {
  if (catalogRequest) return;
  document.getElementById('fallback').hidden = true;
  catalog.setAttribute('aria-busy', 'true');
  async function fetchCatalog(url, options) {
    const response = await fetch(url, { cache: 'no-store', ...options });
    if (!response.ok) throw new Error(response.status);
    return response.json();
  }
  catalogRequest = fetchCatalog('https://raw.githubusercontent.com/OSC-Hub-Modules/catalog/main/docs/modules.json', { signal: AbortSignal.timeout(3500) })
    .catch(() => fetchCatalog(new URL('./modules.json', import.meta.url)))
    .then(renderCatalog)
    .catch(() => {
      catalogRequest = undefined;
      showCatalogMessage('Не удалось загрузить каталог.');
    })
    .finally(() => catalog.setAttribute('aria-busy', 'false'));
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
