"use strict";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const COMMONS_API = "https://commons.wikimedia.org/w/api.php";
const OPENVERSE_API = "https://api.openverse.org/v1/images/";
const IA_API = "https://archive.org/advancedsearch.php";
const FAVORITES_KEY = "nexusAIStudioFavoritesV2";
const STOP_WORDS = new Set(["de","da","do","das","dos","para","com","sem","um","uma","the","and","for","with","wallpaper","wallpapers","imagem","imagens","video","videos"]);

function toast(message) {
  const node = $("#toast");
  node.textContent = message;
  node.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => node.classList.remove("show"), 2800);
}
function cleanText(value) {
  return String(value ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function tokens(query) {
  return query.toLocaleLowerCase("pt").normalize("NFD").replace(/[\u0300-\u036f]/g,"")
    .split(/[^a-z0-9]+/).filter(word => word.length > 1 && !STOP_WORDS.has(word));
}
function relevance(query, text) {
  const wanted = tokens(query);
  if (!wanted.length) return 0;
  const haystack = String(text || "").toLocaleLowerCase("pt").normalize("NFD").replace(/[\u0300-\u036f]/g,"");
  const matches = wanted.filter(word => haystack.includes(word));
  return matches.length / wanted.length;
}
function setLoading(category, message = "A pesquisar...") {
  const target = $(`[data-results="${category}"]`);
  target.innerHTML = `<div class="loading">${escapeHTML(message)}</div>`;
}
function showEmpty(category, title, message) {
  const target = $(`[data-results="${category}"]`);
  target.innerHTML = `<div class="empty-state"><span>⌕</span><h3>${escapeHTML(title)}</h3><p>${escapeHTML(message)}</p></div>`;
}
function createButton(label, action, primary = false) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `small-btn${primary ? " primary" : ""}`;
  button.textContent = label;
  button.addEventListener("click", action);
  return button;
}
function getFavorites() {
  try { return JSON.parse(localStorage.getItem(FAVORITES_KEY) || "[]"); }
  catch { return []; }
}
function isFavorite(url) { return getFavorites().some(item => item.page === url); }
function toggleFavorite(item) {
  const favorites = getFavorites();
  const index = favorites.findIndex(entry => entry.page === item.page);
  if (index >= 0) { favorites.splice(index, 1); toast("Removido dos guardados."); }
  else { favorites.unshift(item); toast("Imagem guardada."); }
  localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites.slice(0, 100)));
  renderFavorites();
}
function renderFavorites() {
  const target = $("#favoritesResults");
  if (!target) return;
  const favorites = getFavorites();
  target.innerHTML = "";
  if (!favorites.length) {
    target.innerHTML = '<div class="empty-state"><span>♡</span><h3>A tua coleção começa aqui.</h3><p>Guarda imagens para as encontrares mais tarde.</p></div>';
    return;
  }
  favorites.forEach(item => target.appendChild(createImageCard(item)));
}
async function downloadImage(item, button) {
  const originalText = button.textContent;

  try {
    button.textContent = "A descarregar...";
    button.disabled = true;

    const response = await fetch(item.original, {
      mode: "cors"
    });

    if (!response.ok) {
      throw new Error("Não foi possível obter a imagem.");
    }

    const blob = await response.blob();

    if (!blob.type.startsWith("image/")) {
      throw new Error("O ficheiro recebido não é uma imagem.");
    }

    const objectURL = URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.href = objectURL;
    link.download = `Nexus-Wallpaper-${Date.now()}.jpg`;

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(objectURL), 1500);

    toast("Download iniciado com sucesso!");

  } catch (error) {
    console.error("Erro no download:", error);

    toast("Não foi possível descarregar diretamente. A abrir a fonte...");

    window.open(item.page, "_blank", "noopener,noreferrer");

  } finally {
    button.textContent = originalText;
    button.disabled = false;
  }
}
function createImageCard(item) {
  const card = document.createElement("article");
  card.className = `result-card${item.kind === "wallpaper" ? " wallpaper-card" : ""}`;
  const media = document.createElement("div");
  media.className = "result-media image-media";
  const img = document.createElement("img");
  img.src = item.thumb;
  img.alt = item.title;
  img.loading = "lazy";
  img.referrerPolicy = "no-referrer";
  media.appendChild(img);

  const body = document.createElement("div");
  body.className = "result-body";
  const title = document.createElement("h3");
  title.textContent = item.title;
  const meta = document.createElement("p");
  meta.className = "result-meta";
  meta.textContent = `${item.license || "Licença a confirmar"} · ${item.artist || "Autor não identificado"}`.slice(0, 135);
  const actions = document.createElement("div");
  actions.className = "result-actions";
  actions.append(
    createButton("Ver fonte", () => window.open(item.page, "_blank", "noopener,noreferrer"), true),
    createButton(isFavorite(item.page) ? "♥ Guardado" : "♡ Guardar", () => toggleFavorite(item))
  );
  const download = document.createElement("a");
  download.className = "small-btn";
  download.textContent = "Descarregar";
  download.href = item.original;
  download.setAttribute("download", "wallpaper");
  download.rel = "noopener noreferrer";
  actions.appendChild(download);
  body.append(title, meta, actions);
  card.append(media, body);
  return card;
}

async function searchCommons(query, category, device = "all", offset = 0, append = false) {
  if (!append) setLoading(category, "A procurar imagens relacionadas...");
  const searchTerm = category === "wallpapers" ? `${query} wallpaper` : query;
  const params = new URLSearchParams({
    action:"query", format:"json", origin:"*", list:"search",
    srsearch: searchTerm, srnamespace:"6", srlimit:"50", sroffset:String(offset),
    srprop:"snippet|timestamp"
  });
  try {
    const response = await fetch(`${COMMONS_API}?${params}`);
    if (!response.ok) throw new Error("A fonte de imagens não respondeu.");
    const data = await response.json();
    const pages = data?.query?.search || [];
    if (!pages.length && !append) {
      showEmpty(category, "Não encontrámos resultados.", "Experimenta usar outras palavras ou uma pesquisa mais específica.");
      return;
    }
    const details = await Promise.all(pages.map(async page => {
      const infoParams = new URLSearchParams({
        action:"query", format:"json", origin:"*", titles:page.title,
        prop:"imageinfo", iiprop:"url|extmetadata", iiurlwidth:"900"
      });
      const r = await fetch(`${COMMONS_API}?${infoParams}`);
      if (!r.ok) return null;
      const d = await r.json();
      const record = Object.values(d?.query?.pages || {})[0];
      const info = record?.imageinfo?.[0];
      if (!info?.url) return null;
      const meta = info.extmetadata || {};
      const description = cleanText(meta.ImageDescription?.value || "");
      const title = page.title.replace(/^File:/, "");
      const score = relevance(query, `${title} ${description}`);
      return {
        title, thumb:info.thumburl || info.url, original:info.url,
        page:info.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g,"_"))}`,
        artist:cleanText(meta.Artist?.value || "Autor não identificado"),
        license:cleanText(meta.LicenseShortName?.value || "Ver licença na fonte"),
        description, score
      };
    }));
    let items = details.filter(Boolean);
    items = items.filter(item => item.score >= (tokens(query).length > 1 ? 0.5 : 1));
    items.sort((a,b) => b.score-a.score);
    if (device !== "all") {
      items = items.filter(item => {
        const name = item.title.toLowerCase();
        return device === "phone" ? /portrait|vertical|mobile|phone|1080.?x.?1920|1440.?x.?2560/.test(name)
          : /landscape|horizontal|desktop|1920.?x.?1080|3840.?x.?2160/.test(name);
      });
    }
    const target = $(`[data-results="${category}"]`);
    if (!append) target.innerHTML = "";
    const existing = new Set($$(".result-card", target).map(card => card.dataset.page));
    items.filter(item => !existing.has(item.page)).forEach(item => {
      const card = createImageCard(item);
      card.dataset.page = item.page;
      target.appendChild(card);
    });
    if (!target.querySelector(".result-card") && !append) {
      showEmpty(category, "Não encontrámos imagens suficientemente relacionadas.", "Tenta uma palavra mais simples ou escolhe uma sugestão.");
      return;
    }
    let more = target.parentElement.querySelector(".more-results");
    if (!more) {
      more = document.createElement("div");
      more.className = "more-results";
      target.insertAdjacentElement("afterend", more);
    }
    more.innerHTML = "";
    if (pages.length === 50) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Ver mais resultados";
      button.addEventListener("click", async () => {
        button.disabled = true;
        button.textContent = "A carregar...";
        await searchCommons(query, category, device, offset + 50, true);
      });
      more.appendChild(button);
    }
  } catch (error) {
    if (!append) showEmpty(category, "Não foi possível pesquisar.", `${error.message} Verifica a ligação e tenta novamente.`);
    else toast("Não foi possível carregar mais resultados.");
  }
}


// Pesquisa de wallpapers do Nexus AI Studio. Só apresenta ficheiros em orientação vertical.
async function searchOpenverse(query, category = "wallpapers", page = 1, append = false) {
  if (!append) setLoading(category, "O Nexus AI Studio está a procurar wallpapers verticais...");
  const target = $(`[data-results="${category}"]`);
  const params = new URLSearchParams({
    q: `${query} wallpaper`,
    page: String(page),
    page_size: "20",
    mature: "false"
  });

  try {
    const response = await fetch(`${OPENVERSE_API}?${params.toString()}`, {
      headers: { "Accept": "application/json" }
    });
    if (!response.ok) {
      if (response.status === 429) throw new Error("Muitas pesquisas foram feitas em pouco tempo. Aguarda um pouco e tenta novamente.");
      throw new Error(`A pesquisa de wallpapers encontrou um erro (${response.status}).`);
    }

    const data = await response.json();
    const results = Array.isArray(data.results) ? data.results : [];
    const verticalItems = results
      .filter(item => Number(item.height) > Number(item.width) && item.url && item.thumbnail)
      .map(item => ({
        kind: "wallpaper",
        title: cleanText(item.title || query || "Wallpaper vertical"),
        thumb: item.thumbnail || item.url,
        original: item.url,
        page: item.foreign_landing_url || item.detail_url || item.url,
        artist: cleanText(item.creator || "Autor não identificado"),
        license: `${String(item.license || "Licença").toUpperCase()}${item.license_version ? ` ${item.license_version}` : ""}`,
        licenseUrl: item.license_url || "",
        width: Number(item.width),
        height: Number(item.height),
        attribution: cleanText(item.attribution || "")
      }));

    const existing = new Set($$(".result-card", target).map(card => card.dataset.page));
    if (!append) target.innerHTML = "";
    const added = verticalItems.filter(item => !existing.has(item.page));
    if (added.length && !target.querySelector(".result-card")) {
      target.querySelector(".empty-state")?.remove();
    }
    added.forEach(item => {
      const card = createImageCard(item);
      card.dataset.page = item.page;
      target.appendChild(card);
    });

    if (!target.querySelector(".result-card")) {
      showEmpty(category,
        "Não encontrámos wallpapers verticais.",
        "Experimenta pesquisar em inglês ou usar palavras mais simples. O Nexus AI Studio apresenta aqui imagens em formato vertical.");
    }

    let more = target.parentElement.querySelector(".more-results");
    if (!more) {
      more = document.createElement("div");
      more.className = "more-results";
      target.insertAdjacentElement("afterend", more);
    }
    more.innerHTML = "";
    if (Number(data.page) < Number(data.page_count)) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Ver mais wallpapers";
      button.addEventListener("click", async () => {
        button.disabled = true;
        button.textContent = "A carregar...";
        await searchOpenverse(query, category, page + 1, true);
      });
      more.appendChild(button);
    }
  } catch (error) {
    if (!append) showEmpty(category, "O Nexus AI Studio não conseguiu concluir a pesquisa.", `${error.message} Verifica a ligação à internet e tenta novamente.`);
    else toast("Não foi possível carregar mais wallpapers.");
  }
}

function createVideoCard(item) {
  const card = document.createElement("article");
  card.className = "result-card";
  const media = document.createElement("div");
  media.className = "result-media";
  if (item.embed) {
    const frame = document.createElement("iframe");
    frame.src = item.embed;
    frame.title = item.title;
    frame.loading = "lazy";
    frame.allow = "autoplay; fullscreen; picture-in-picture";
    frame.allowFullscreen = true;
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    frame.style.cssText = "width:100%;height:100%;min-height:190px;border:0;display:block";
    media.appendChild(frame);
  } else {
    const video = document.createElement("video");
    video.controls = true;
    video.preload = "metadata";
    video.playsInline = true;
    video.src = item.video;
    if (item.thumb) video.poster = item.thumb;
    media.appendChild(video);
  }
  const body = document.createElement("div");
  body.className = "result-body";
  const title = document.createElement("h3");
  title.textContent = item.title;
  const meta = document.createElement("p");
  meta.className = "result-meta";
  meta.textContent = item.source;
  const actions = document.createElement("div");
  actions.className = "result-actions";
  actions.appendChild(createButton("Abrir fonte", () => window.open(item.page, "_blank", "noopener,noreferrer"), true));
  body.append(title, meta, actions);
  card.append(media, body);
  return card;
}

async function searchCommonsVideos(query) {
  const params = new URLSearchParams({
    action:"query", format:"json", origin:"*", list:"search",
    srsearch:`${query} filemime:video`, srnamespace:"6", srlimit:"18"
  });
  const response = await fetch(`${COMMONS_API}?${params}`);
  if (!response.ok) throw new Error("Wikimedia Commons indisponível.");
  const data = await response.json();
  const pages = data?.query?.search || [];
  const results = await Promise.all(pages.map(async page => {
    const p = new URLSearchParams({action:"query",format:"json",origin:"*",titles:page.title,prop:"imageinfo",iiprop:"url|mime",iiurlwidth:"480"});
    const r = await fetch(`${COMMONS_API}?${p}`);
    if (!r.ok) return null;
    const d = await r.json();
    const record = Object.values(d?.query?.pages || {})[0];
    const info = record?.imageinfo?.[0];
    if (!info?.url || !String(info.mime || "").startsWith("video/")) return null;
    return {title:page.title.replace(/^File:/,""),video:info.url,thumb:info.thumburl || "",page:info.descriptionurl,source:"Wikimedia Commons · vídeo público"};
  }));
  return results.filter(Boolean).filter(item => {
    const words = tokens(query);
    const titleScore = relevance(query, item.title);
    return words.length <= 1 ? titleScore === 1 : titleScore >= 0.8;
  });
}

async function searchInternetArchive(query) {
  const params = new URLSearchParams({
    q:`(${query}) AND mediatype:movies`,
    fl:["identifier","title","description","mediatype"].join(","),
    rows:"18", page:"1", output:"json", sort:"downloads desc"
  });
  const response = await fetch(`${IA_API}?${params}`);
  if (!response.ok) throw new Error("Internet Archive indisponível.");
  const data = await response.json();
  const docs = data?.response?.docs || [];
  const candidates = docs.filter(doc => {
    const words = tokens(query);
    const titleScore = relevance(query, doc.title || "");
    const combinedScore = relevance(query, `${doc.title || ""} ${doc.description || ""}`);
    return words.length <= 1 ? titleScore === 1 : (titleScore >= 0.8 || combinedScore >= 0.85);
  });
  const results = await Promise.all(candidates.slice(0,12).map(async doc => {
    const metaResponse = await fetch(`https://archive.org/metadata/${encodeURIComponent(doc.identifier)}`);
    if (!metaResponse.ok) return null;
    const meta = await metaResponse.json();
    const files = (meta.files || []).filter(file => {
      const name = String(file.name || "").toLowerCase();
      return /\.(mp4|webm|ogv|mov)$/.test(name) && !/thumb|sample|preview/.test(name);
    }).sort((a,b) => (Number(b.height||0)*Number(b.width||0))-(Number(a.height||0)*Number(a.width||0)));
    if (!files.length) return null;
    return {
      title:cleanText(doc.title || doc.identifier),
      embed:`https://archive.org/embed/${encodeURIComponent(doc.identifier)}`,
      page:`https://archive.org/details/${encodeURIComponent(doc.identifier)}`,
      source:"Internet Archive · reprodução incorporada"
    };
  }));
  return results.filter(Boolean);
}

async function searchVideos(query, category) {
  setLoading(category, "A procurar vídeos em várias bibliotecas...");
  const target = $(`[data-results="${category}"]`);
  const actualQuery = category === "tutoriais" ? `${query} tutorial` : query;
  const outcomes = await Promise.allSettled([searchCommonsVideos(actualQuery), searchInternetArchive(actualQuery)]);
  const combined = outcomes.flatMap(result => result.status === "fulfilled" ? result.value : []);
  const unique = [...new Map(combined.map(item => [item.page,item])).values()];
  target.innerHTML = "";
  if (!unique.length) {
    showEmpty(category, "Ainda não encontrámos vídeos incorporáveis.", "Experimenta termos em inglês ou uma pesquisa mais curta. Algumas plataformas não permitem mostrar os seus vídeos dentro de outros sites.");
    return;
  }
  unique.forEach(item => target.appendChild(createVideoCard(item)));
  if (outcomes.every(result => result.status === "rejected")) toast("As fontes de vídeo estão temporariamente indisponíveis.");
}

function renderSourceButtons(category, query) {
  const container = $(`[data-sources="${category}"]`);
  if (!container) return;
  container.innerHTML = "";
  const sources = [
    ["YouTube", `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`],
    ["Dailymotion", `https://www.dailymotion.com/search/${encodeURIComponent(query)}/videos`],
    ["Bing Vídeos", `https://www.bing.com/videos/search?q=${encodeURIComponent(query)}`]
  ];
  sources.forEach(([name,url]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = `Pesquisar também em ${name} ↗`;
    button.addEventListener("click", () => window.open(url,"_blank","noopener,noreferrer"));
    container.appendChild(button);
  });
}

async function performSearch(category, query, form) {
  const cleanQuery = query.trim();
  if (!cleanQuery) return toast("Escreve primeiro o que procuras.");
  if (category === "imagens" || category === "wallpapers") {
    const device = category === "wallpapers" ? (form.querySelector("select")?.value || "all") : "all";
    if (category === "wallpapers") {
      await searchOpenverse(cleanQuery, category);
    } else {
      await searchCommons(cleanQuery, category, device);
    }
  } else {
    renderSourceButtons(category, cleanQuery);
    await searchVideos(cleanQuery, category);
  }
  document.getElementById(category)?.scrollIntoView({behavior:"smooth",block:"start"});
}

$$(".search-form").forEach(form => {
  form.addEventListener("submit", event => {
    event.preventDefault();
    performSearch(form.dataset.search, form.querySelector('input[type="search"]').value, form);
  });
});
$("#homeSearch").addEventListener("submit", event => {
  event.preventDefault();
  const category = $("#homeCategory").value;
  const form = $(`[data-search="${category}"]`);
  form.querySelector("input").value = $("#homeQuery").value.trim();
  showPage(category);
  performSearch(category, $("#homeQuery").value, form);
});
$$(".hero .quick-tags button").forEach(button => {
  button.addEventListener("click", () => {
    $("#homeQuery").value = button.dataset.query;
    $("#homeCategory").value = button.dataset.category;
    $("#homeSearch").requestSubmit();
  });
});
$$(".nav-link").forEach(link => link.addEventListener("click", () => {
  $$(".nav-link").forEach(item => item.classList.toggle("active", item === link));
  $("#mainNav").classList.remove("open");
  $("#menuToggle").setAttribute("aria-expanded","false");
}));
$$(".category-card").forEach(link => link.addEventListener("click", () => {
  const target = link.getAttribute("href");
  $$(".nav-link").forEach(item => item.classList.toggle("active", item.getAttribute("href") === target));
}));
$("#menuToggle").addEventListener("click", () => {
  const opened = $("#mainNav").classList.toggle("open");
  $("#menuToggle").setAttribute("aria-expanded",String(opened));
});

// Cada categoria funciona como uma página independente.
document.body.classList.add("page-mode");
function showPage(page) {
  const home = page === "inicio";
  const sections = ["videos","tutoriais","imagens","wallpapers","favoritos"];
  $("#inicio").classList.toggle("page-active", home);
  $("#inicio").classList.toggle("page-hidden", !home);
  $(".categories").classList.toggle("page-active", home);
  $(".categories").classList.toggle("page-hidden", !home);
  sections.forEach(id => {
    const section = document.getElementById(id);
    if (section) section.classList.toggle("page-active", id === page);
  });
  $$(".nav-link").forEach(link => link.classList.toggle("active", link.getAttribute("href") === `#${page}`));
  $("#mainNav").classList.remove("open");
  $("#menuToggle").setAttribute("aria-expanded","false");
  history.pushState({ page }, "", `#${page}`);
  window.scrollTo({top:0,behavior:"smooth"});
}
$$(".nav-link, .brand, .category-card, footer .brand").forEach(link => {
  link.addEventListener("click", event => {
    const href = link.getAttribute("href") || "#inicio";
    const page = href.slice(1);
    if (["inicio","videos","tutoriais","imagens","wallpapers","favoritos"].includes(page)) {
      event.preventDefault();
      showPage(page);
    }
  });
});
$$(".page-tags button").forEach(button => {
  button.addEventListener("click", () => {
    const category = button.dataset.category;
    const form = $(`[data-search="${category}"]`);
    form.querySelector('input[type="search"]').value = button.dataset.query;
    form.requestSubmit();
  });
});
window.addEventListener("popstate", () => {
  const page = location.hash.slice(1);
  showPage(["videos","tutoriais","imagens","wallpapers","favoritos"].includes(page) ? page : "inicio");
});
window.addEventListener("hashchange", () => {
  const page = location.hash.slice(1);
  const valid = ["videos","tutoriais","imagens","wallpapers","favoritos"];
  if (page === "inicio" || valid.includes(page)) {
    const active = document.querySelector(".nav-link.active")?.getAttribute("href")?.slice(1);
    if (active !== page) showPage(page);
  }
});

const initialPage = location.hash.slice(1);
showPage(["videos","tutoriais","imagens","wallpapers","favoritos"].includes(initialPage) ? initialPage : "inicio");

// Conteúdo de demonstração: as galerias já abrem com exemplos.
window.addEventListener("load", () => {
  searchCommons("cats", "imagens");
  searchOpenverse("nature", "wallpapers");
});

$("#year").textContent = new Date().getFullYear();
renderFavorites();

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./service-worker.js").catch(() => {}));
}
