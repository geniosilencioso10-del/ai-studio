"use strict";

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const COMMONS_API = "https://commons.wikimedia.org/w/api.php";
const FAVORITES_KEY = "aiStudioFavoritesV1";

const SOURCES = {
  tutoriais: [
    ["YouTube", q => `https://www.youtube.com/results?search_query=${encodeURIComponent(q + " tutorial")}`],
    ["TikTok", q => `https://www.tiktok.com/search?q=${encodeURIComponent(q + " tutorial")}`],
    ["Google", q => `https://www.google.com/search?q=${encodeURIComponent(q + " tutorial")}`],
    ["Bing", q => `https://www.bing.com/search?q=${encodeURIComponent(q + " tutorial")}`]
  ],
  videos: [
    ["YouTube", q => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`],
    ["TikTok", q => `https://www.tiktok.com/search?q=${encodeURIComponent(q)}`],
    ["Facebook", q => `https://www.facebook.com/search/videos/?q=${encodeURIComponent(q)}`],
    ["Instagram", q => `https://www.instagram.com/explore/search/keyword/?q=${encodeURIComponent(q)}`],
    ["Dailymotion", q => `https://www.dailymotion.com/search/${encodeURIComponent(q)}/videos`],
    ["Bing", q => `https://www.bing.com/videos/search?q=${encodeURIComponent(q)}`]
  ],
  imagens: [
    ["Google Imagens", q => `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(q)}`],
    ["Bing Imagens", q => `https://www.bing.com/images/search?q=${encodeURIComponent(q)}`],
    ["Pinterest", q => `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(q)}`],
    ["Flickr", q => `https://www.flickr.com/search/?text=${encodeURIComponent(q)}`]
  ],
  wallpapers: [
    ["Google Imagens", q => `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(q + " wallpaper")}`],
    ["Bing Imagens", q => `https://www.bing.com/images/search?q=${encodeURIComponent(q + " wallpaper")}`],
    ["Pinterest", q => `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(q + " wallpaper")}`]
  ]
};

function toast(message) {
  const node = $("#toast");
  node.textContent = message;
  node.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => node.classList.remove("show"), 2600);
}

function safeText(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

function openExternal(url) {
  const opened = window.open(url, "_blank", "noopener,noreferrer");
  if (!opened) window.location.href = url;
}

function renderSourceButtons(category, query) {
  const container = $(`[data-sources="${category}"]`);
  if (!container) return;
  container.innerHTML = "";
  (SOURCES[category] || []).forEach(([name, makeUrl]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = `Pesquisar em ${name}`;
    button.addEventListener("click", () => openExternal(makeUrl(query)));
    container.appendChild(button);
  });
}

function commonsSearchUrl(query, type) {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    origin: "*",
    generator: "search",
    gsrsearch: query,
    gsrnamespace: "6",
    gsrlimit: "24",
    prop: "imageinfo",
    iiprop: "url|extmetadata",
    iiurlwidth: "640"
  });
  if (type === "wallpapers") params.set("gsrsearch", `${query} wallpaper`);
  return `${COMMONS_API}?${params.toString()}`;
}

async function searchCommons(query, category, device = "all") {
  const target = $(`[data-results="${category}"]`);
  target.innerHTML = '<div class="loading">A pesquisar imagens públicas…</div>';

  try {
    const response = await fetch(commonsSearchUrl(query, category));
    if (!response.ok) throw new Error("Não foi possível consultar o catálogo de imagens.");
    const data = await response.json();
    const pages = Object.values(data?.query?.pages || {});
    const items = pages.map(page => {
      const info = page.imageinfo?.[0];
      const meta = info?.extmetadata || {};
      const description = meta.ImageDescription?.value || "";
      const artist = meta.Artist?.value || "Autor não identificado";
      const license = meta.LicenseShortName?.value || "Ver licença na fonte";
      const clean = value => String(value).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
      return {
        title: page.title.replace(/^File:/, ""),
        thumb: info?.thumburl || info?.url,
        original: info?.url,
        page: info?.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, "_"))}`,
        artist: clean(artist),
        license: clean(license),
        description: clean(description)
      };
    }).filter(item => item.thumb && item.original);

    const filtered = items.filter(item => {
      if (device === "all") return true;
      // Commons não fornece dimensões de ecrã padronizadas em todos os resultados.
      // O filtro mantém os resultados e indica que a proporção deve ser verificada.
      return true;
    });

    if (!filtered.length) {
      target.innerHTML = '<div class="empty-state"><span>⌕</span><p>Não foram encontradas imagens. Experimenta outras palavras.</p></div>';
      return;
    }

    target.innerHTML = "";
    filtered.forEach(item => target.appendChild(createImageCard(item, category)));
    if (device !== "all") toast("Confirma a orientação e resolução na página da imagem antes de usar.");
  } catch (error) {
    target.innerHTML = `<div class="empty-state"><span>!</span><p>${safeText(error.message)}<br>Verifica a ligação à Internet ou tenta novamente.</p></div>`;
  }
}

function createImageCard(item, category) {
  const card = document.createElement("article");
  card.className = "result-card";
  const img = document.createElement("img");
  img.src = item.thumb;
  img.alt = item.title;
  img.loading = "lazy";
  img.referrerPolicy = "no-referrer";

  const body = document.createElement("div");
  body.className = "result-body";
  const title = document.createElement("h3");
  title.textContent = item.title;
  const meta = document.createElement("p");
  meta.className = "result-meta";
  meta.textContent = `${item.license} · ${item.artist}`.slice(0, 115);

  const actions = document.createElement("div");
  actions.className = "result-actions";
  const view = document.createElement("button");
  view.className = "small-btn primary";
  view.textContent = "Ver original";
  view.addEventListener("click", () => openExternal(item.page));

  const download = document.createElement("a");
  download.className = "small-btn";
  download.textContent = "Descarregar";
  download.href = item.original;
  download.target = "_blank";
  download.rel = "noopener noreferrer";
  download.setAttribute("download", "");

  const favorite = document.createElement("button");
  favorite.className = "small-btn";
  favorite.textContent = isFavorite(item.page) ? "♥ Guardado" : "♡ Guardar";
  favorite.addEventListener("click", () => {
    toggleFavorite(item);
    favorite.textContent = isFavorite(item.page) ? "♥ Guardado" : "♡ Guardar";
  });

  actions.append(view, download, favorite);
  body.append(title, meta, actions);
  card.append(img, body);
  return card;
}

function getFavorites() {
  try { return JSON.parse(localStorage.getItem(FAVORITES_KEY) || "[]"); }
  catch { return []; }
}

function isFavorite(url) {
  return getFavorites().some(item => item.page === url);
}

function toggleFavorite(item) {
  const favorites = getFavorites();
  const index = favorites.findIndex(entry => entry.page === item.page);
  if (index >= 0) {
    favorites.splice(index, 1);
    toast("Removido dos favoritos.");
  } else {
    favorites.unshift(item);
    toast("Imagem guardada nos favoritos.");
  }
  localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites.slice(0, 100)));
  renderFavorites();
}

function renderFavorites() {
  const target = $("#favoritesResults");
  if (!target) return;
  const favorites = getFavorites();
  target.innerHTML = "";
  if (!favorites.length) {
    target.innerHTML = '<div class="empty-state"><span>♡</span><p>Ainda não guardaste imagens.</p></div>';
    return;
  }
  favorites.forEach(item => target.appendChild(createImageCard(item, "favoritos")));
}

function performSearch(category, query, form) {
  const cleanQuery = query.trim();
  if (!cleanQuery) {
    toast("Escreve primeiro o que procuras.");
    return;
  }
  if (category === "tutoriais" || category === "videos" || category === "imagens" || category === "wallpapers") {
    renderSourceButtons(category, cleanQuery);
  }
  if (category === "imagens" || category === "wallpapers") {
    const device = category === "wallpapers" ? (form.querySelector("select")?.value || "all") : "all";
    searchCommons(cleanQuery, category, device);
  } else {
    const target = $(`[data-results="${category}"]`);
    target.innerHTML = '<div class="empty-state"><span>↗</span><p>Escolhe uma plataforma acima para abrir a pesquisa dos teus resultados.</p></div>';
    const firstSource = (SOURCES[category] || [])[0];
    if (firstSource) openExternal(firstSource[1](cleanQuery));
  }
  const panel = document.getElementById(category);
  if (panel) panel.scrollIntoView({ behavior: "smooth", block: "start" });
}

$$(".search-form").forEach(form => {
  form.addEventListener("submit", event => {
    event.preventDefault();
    const category = form.dataset.search;
    performSearch(category, form.querySelector('input[type="search"]').value, form);
  });
});

$("#homeSearch").addEventListener("submit", event => {
  event.preventDefault();
  const query = $("#homeQuery").value.trim();
  if (!query) return;
  const category = "videos";
  $("#videos").scrollIntoView({ behavior: "smooth" });
  const form = $('[data-search="videos"]');
  form.querySelector("input").value = query;
  performSearch(category, query, form);
});

$$(".quick-tags button").forEach(button => {
  button.addEventListener("click", () => {
    $("#homeQuery").value = button.dataset.query;
    $("#homeSearch").requestSubmit();
  });
});

$$(".nav-link").forEach(link => {
  link.addEventListener("click", () => {
    $$(".nav-link").forEach(item => item.classList.remove("active"));
    link.classList.add("active");
    $("#mainNav").classList.remove("open");
    $("#menuToggle").setAttribute("aria-expanded", "false");
  });
});

$$(".category-card").forEach(link => {
  link.addEventListener("click", () => {
    const id = link.getAttribute("href").slice(1);
    $$(".nav-link").forEach(item => item.classList.toggle("active", item.dataset.page === id));
  });
});

$("#menuToggle").addEventListener("click", () => {
  const nav = $("#mainNav");
  const opened = nav.classList.toggle("open");
  $("#menuToggle").setAttribute("aria-expanded", String(opened));
});

$("#year").textContent = new Date().getFullYear();
renderFavorites();

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch(() => {});
  });
}
