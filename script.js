const docs = [
  {
    id: "principal",
    title: "Libro principal",
    subtitle: "Versión completa",
    path: "../libro_principal_final_v3.md",
  },
  {
    id: "ejercicios",
    title: "Guía de ejercicios",
    subtitle: "Cuaderno completo",
    path: "../cuaderno_ejercicios/guia_ejercicios_final_v3.md",
  },
  {
    id: "rapida",
    title: "Guía rápida",
    subtitle: "Referencia de apoyo",
    path: "../guia_rapida/guia_rapida_final_v3.md",
  },
];

const CHEVRON_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';

const COPY_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V7a2 2 0 0 1 2-2h8"/></svg>';

const reader = document.getElementById("reader");
const toc = document.getElementById("toc");
const tocCount = document.getElementById("tocCount");
const tabs = document.getElementById("tabs");
const statusEl = document.getElementById("status");
const searchInput = document.getElementById("searchInput");
const searchResults = document.getElementById("searchResults");
const progress = document.getElementById("progress");
const shell = document.getElementById("shell");
const readMeta = document.getElementById("readMeta");

const menuBtn = document.getElementById("menuBtn");
const closeMenuBtn = document.getElementById("closeMenuBtn");
const sidebar = document.getElementById("sidebar");
const scrim = document.getElementById("scrim");
const themeBtn = document.getElementById("themeBtn");
const themeColor = document.getElementById("themeColor");

const state = {
  currentDoc: docs[0],
  headings: [],
  linkById: new Map(),
  activeId: "",
  positions: [],
};

function decodeBase64Utf8(b64) {
  const bytes = Uint8Array.from(atob(b64), (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function slugify(text) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function formatDuration(words) {
  const minutes = Math.max(1, Math.round(words / 200));
  if (minutes >= 90) return `≈ ${Math.round(minutes / 60)} h de lectura`;
  return `≈ ${minutes} min de lectura`;
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (error) {}

  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.top = "-1000px";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();

  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch (error) {}
  area.remove();
  return ok;
}

/* ------------------------------------------------------------
   Menú lateral
   ------------------------------------------------------------ */

function isMobileLayout() {
  return window.matchMedia("(max-width: 1080px)").matches;
}

function isIndexOpen() {
  return isMobileLayout()
    ? sidebar.classList.contains("open")
    : !shell.classList.contains("index-collapsed");
}

function setIndexOpen(open, { moveFocus = false } = {}) {
  const mobile = isMobileLayout();

  if (mobile) {
    sidebar.classList.toggle("open", open);
    scrim.classList.toggle("visible", open);
    document.body.classList.toggle("menu-open", open);
  } else {
    shell.classList.toggle("index-collapsed", !open);
    sidebar.classList.remove("open");
    scrim.classList.remove("visible");
    document.body.classList.remove("menu-open");
  }

  menuBtn.setAttribute("aria-expanded", String(open));
  menuBtn.setAttribute("aria-label", open ? "Ocultar índice" : "Mostrar índice");
  menuBtn.title = open ? "Ocultar índice" : "Mostrar índice";

  if (!open && sidebar.contains(document.activeElement)) {
    menuBtn.focus({ preventScroll: true });
  }

  if (open && mobile) {
    requestAnimationFrame(() => {
      const active = state.activeId ? state.linkById.get(state.activeId) : null;
      if (active) active.scrollIntoView({ block: "center" });
      if (moveFocus) sidebar.focus({ preventScroll: true });
    });
  }
}

function closeIndexIfMobile() {
  if (isMobileLayout()) setIndexOpen(false);
}

menuBtn.addEventListener("click", () => setIndexOpen(!isIndexOpen(), { moveFocus: true }));
closeMenuBtn.addEventListener("click", () => setIndexOpen(false));
scrim.addEventListener("click", () => setIndexOpen(false));

let lastMobileLayout = isMobileLayout();

window.addEventListener("resize", () => {
  const mobile = isMobileLayout();
  if (mobile === lastMobileLayout) return;
  lastMobileLayout = mobile;
  setIndexOpen(!mobile);
});

/* ------------------------------------------------------------
   Tema claro / oscuro
   ------------------------------------------------------------ */

function isDarkTheme() {
  return document.documentElement.dataset.theme === "dark";
}

function syncThemeButton() {
  const dark = isDarkTheme();
  themeBtn.setAttribute("aria-pressed", String(dark));
  themeBtn.setAttribute("aria-label", dark ? "Activar tema claro" : "Activar tema oscuro");
  themeBtn.title = dark ? "Tema claro" : "Tema oscuro";
  if (themeColor) themeColor.setAttribute("content", dark ? "#0e1210" : "#f3eee2");
}

themeBtn.addEventListener("click", () => {
  const next = isDarkTheme() ? "light" : "dark";
  if (next === "dark") document.documentElement.dataset.theme = "dark";
  else delete document.documentElement.dataset.theme;
  try {
    localStorage.setItem("theme", next);
  } catch (error) {}
  syncThemeButton();
});

/* ------------------------------------------------------------
   Progreso de lectura
   ------------------------------------------------------------ */

let progressFrame = 0;

window.addEventListener(
  "scroll",
  () => {
    if (progressFrame) return;
    progressFrame = requestAnimationFrame(() => {
      progressFrame = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const pct = max > 0 ? (window.scrollY / max) * 100 : 0;
      progress.style.width = `${pct}%`;
      progress.setAttribute("aria-valuenow", String(Math.round(pct)));
    });
  },
  { passive: true }
);

/* ------------------------------------------------------------
   Obras y buscador
   ------------------------------------------------------------ */

function createTabs() {
  tabs.replaceChildren();
  for (const doc of docs) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tab-btn";
    btn.dataset.docId = doc.id;
    btn.title = `${doc.title} · ${doc.subtitle}`;
    btn.innerHTML = `${doc.title}<small>${doc.subtitle}</small>`;
    btn.addEventListener("click", () => loadDocument(doc));
    tabs.appendChild(btn);
  }
  updateTabState();
}

function updateTabState() {
  tabs.querySelectorAll(".tab-btn").forEach((btn) => {
    const active = btn.dataset.docId === state.currentDoc.id;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}

function renderSearchResults(query) {
  const q = query.trim().toLowerCase();
  searchResults.replaceChildren();
  if (!q) return;

  const found = state.headings.filter((heading) => heading.text.toLowerCase().includes(q)).slice(0, 20);

  if (!found.length) {
    const empty = document.createElement("p");
    empty.textContent = "No se encontraron coincidencias.";
    searchResults.appendChild(empty);
    return;
  }

  for (const item of found) {
    const link = document.createElement("a");
    link.href = `#${item.id}`;

    const label = document.createElement("span");
    label.textContent = item.level === "H1" ? "Capítulo" : item.level === "H2" ? "Sección" : "Subsección";

    link.append(label, document.createTextNode(item.text));
    link.addEventListener("click", closeIndexIfMobile);
    searchResults.appendChild(link);
  }
}

searchInput.addEventListener("input", (event) => {
  renderSearchResults(event.target.value);
});

/* ------------------------------------------------------------
   Mejoras visuales del contenido (sin modificarlo)
   ------------------------------------------------------------ */

function enhanceContent() {
  reader.querySelectorAll("table").forEach((table) => {
    const wrap = document.createElement("div");
    wrap.className = "table-wrap";
    table.replaceWith(wrap);
    wrap.appendChild(table);
  });

  reader.querySelectorAll("pre").forEach((pre) => {
    if (pre.parentElement && pre.parentElement.classList.contains("code-block")) return;

    const code = pre.querySelector("code");
    const langClass = code ? [...code.classList].find((name) => name.startsWith("language-")) : "";
    const lang = (langClass && langClass.replace("language-", "")) || "código";

    const block = document.createElement("div");
    block.className = "code-block";

    const bar = document.createElement("div");
    bar.className = "code-bar";

    const label = document.createElement("span");
    label.className = "code-lang";
    label.textContent = lang;

    const button = document.createElement("button");
    button.type = "button";
    button.className = "copy-btn";
    button.setAttribute("aria-label", "Copiar código");
    button.innerHTML = `${COPY_SVG}<span>Copiar</span>`;

    button.addEventListener("click", async () => {
      const ok = await copyText(code ? code.innerText : pre.innerText);
      const text = button.querySelector("span");
      text.textContent = ok ? "Copiado" : "Error";
      button.classList.toggle("copied", ok);
      clearTimeout(button._timer);
      button._timer = setTimeout(() => {
        text.textContent = "Copiar";
        button.classList.remove("copied");
      }, 1600);
    });

    bar.append(label, button);
    pre.replaceWith(block);
    block.append(bar, pre);
  });
}

/* ------------------------------------------------------------
   Índice agrupado por capítulos
   ------------------------------------------------------------ */

function buildTOC() {
  toc.replaceChildren();
  state.headings = [];
  state.linkById = new Map();
  state.activeId = "";

  const used = new Set();
  let chapter = null;
  let sublist = null;
  let chapters = 0;
  let sections = 0;
  let firstChapter = true;

  const registerLink = (node, raw, level) => {
    let id = slugify(raw) || "seccion";
    const base = id;
    let n = 2;
    while (used.has(id)) id = `${base}-${n++}`;
    used.add(id);
    node.id = id;

    const link = document.createElement("a");
    link.className = `toc-link level-${level}`;
    link.href = `#${id}`;
    link.dataset.target = id;
    link.textContent = raw;
    link.addEventListener("click", closeIndexIfMobile);

    state.headings.push({ id, text: raw, level: node.tagName, node });
    state.linkById.set(id, link);
    return link;
  };

  for (const node of reader.querySelectorAll("h1, h2, h3")) {
    const raw = node.textContent.trim();
    if (!raw) continue;

    if (node.tagName === "H1") {
      chapters += 1;

      const chapterEl = document.createElement("div");
      chapterEl.className = "toc-chapter";

      const row = document.createElement("div");
      row.className = "toc-chapter-row";
      row.appendChild(registerLink(node, raw, 1));

      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "toc-toggle";
      toggle.setAttribute("aria-expanded", "false");
      toggle.setAttribute("aria-label", `Mostrar secciones de ${raw}`);
      toggle.innerHTML = CHEVRON_SVG;
      row.appendChild(toggle);

      sublist = document.createElement("div");
      sublist.className = "toc-sublist";
      chapterEl.append(row, sublist);
      toc.appendChild(chapterEl);
      chapter = chapterEl;

      toggle.addEventListener("click", () => {
        const open = chapterEl.classList.toggle("open");
        toggle.setAttribute("aria-expanded", String(open));
      });

      if (firstChapter) {
        chapterEl.classList.add("open");
        toggle.setAttribute("aria-expanded", "true");
        firstChapter = false;
      }
    } else {
      sections += 1;

      if (!chapter) {
        chapter = document.createElement("div");
        chapter.className = "toc-chapter open";
        sublist = document.createElement("div");
        sublist.className = "toc-sublist";
        chapter.appendChild(sublist);
        toc.appendChild(chapter);
      }

      sublist.appendChild(registerLink(node, raw, node.tagName === "H2" ? 2 : 3));
    }
  }

  toc.querySelectorAll(".toc-chapter").forEach((chapterEl) => {
    const sub = chapterEl.querySelector(".toc-sublist");
    if (!sub || !sub.children.length) chapterEl.classList.add("no-children");
  });

  tocCount.textContent = chapters
    ? `${chapters} capítulos · ${sections} secciones`
    : `${sections} secciones`;
}

/* ------------------------------------------------------------
   Sección activa mientras se lee
   ------------------------------------------------------------ */

function setActiveHeading(id) {
  if (state.activeId === id) return;

  const previous = state.linkById.get(state.activeId);
  if (previous) previous.classList.remove("active");
  state.activeId = id;

  const link = state.linkById.get(id);
  if (!link) return;
  link.classList.add("active");

  const chapter = link.closest(".toc-chapter");
  if (chapter) {
    toc.querySelectorAll(".toc-chapter.open").forEach((other) => {
      if (other === chapter) return;
      other.classList.remove("open");
      const toggle = other.querySelector(".toc-toggle");
      if (toggle) toggle.setAttribute("aria-expanded", "false");
    });

    if (!chapter.classList.contains("open")) {
      chapter.classList.add("open");
      const toggle = chapter.querySelector(".toc-toggle");
      if (toggle) toggle.setAttribute("aria-expanded", "true");
    }
  }

  if (window.matchMedia("(min-width: 1081px)").matches) {
    link.scrollIntoView({ block: "nearest" });
  }
}

let spyFrame = 0;

function measureHeadings() {
  const scrollY = window.scrollY;
  state.positions = [...reader.querySelectorAll("h1, h2, h3")]
    .filter((node) => node.id)
    .map((node) => ({ id: node.id, top: node.getBoundingClientRect().top + scrollY }));
}

function updateActiveHeading() {
  const list = state.positions;
  if (!list.length) return;

  const topbar =
    parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--topbar-h")) || 68;
  const threshold = window.scrollY + topbar + 64;

  let low = 0;
  let high = list.length - 1;
  let found = 0;

  while (low <= high) {
    const mid = (low + high) >> 1;
    if (list[mid].top <= threshold) {
      found = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  setActiveHeading(list[found].id);
}

window.addEventListener(
  "scroll",
  () => {
    if (spyFrame) return;
    spyFrame = requestAnimationFrame(() => {
      spyFrame = 0;
      updateActiveHeading();
    });
  },
  { passive: true }
);

let resizeFrame = 0;

window.addEventListener("resize", () => {
  if (resizeFrame) return;
  resizeFrame = requestAnimationFrame(() => {
    resizeFrame = 0;
    measureHeadings();
    updateActiveHeading();
  });
});

/* ------------------------------------------------------------
   Carga de documentos
   ------------------------------------------------------------ */

async function loadDocument(doc) {
  state.currentDoc = doc;
  updateTabState();
  readMeta.textContent = "";
  readMeta.removeAttribute("title");
  statusEl.classList.remove("error");
  statusEl.classList.add("loading");
  statusEl.textContent = `Cargando ${doc.title}…`;
  searchInput.value = "";
  searchResults.replaceChildren();
  closeIndexIfMobile();

  try {
    let markdown = "";

    if (window.BOOK_DOCS && window.BOOK_DOCS[doc.id]) {
      markdown = decodeBase64Utf8(window.BOOK_DOCS[doc.id]);
    } else {
      const response = await fetch(doc.path);
      if (!response.ok) throw new Error(`No se pudo cargar ${doc.path}`);
      markdown = await response.text();
    }

    const words = markdown.trim().split(/\s+/u).filter(Boolean).length;
    reader.innerHTML = marked.parse(markdown);

    readMeta.textContent = formatDuration(words);
    readMeta.title = `${words.toLocaleString("es-AR")} palabras`;

    enhanceContent();
    buildTOC();

    const syncLayout = () => {
      measureHeadings();
      updateActiveHeading();
    };
    syncLayout();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(syncLayout);

    statusEl.classList.remove("loading");
    statusEl.textContent = "Documento cargado.";
    window.scrollTo({ top: 0, behavior: "auto" });
  } catch (error) {
    reader.replaceChildren();
    toc.replaceChildren();
    tocCount.textContent = "";
    state.headings = [];
    state.linkById = new Map();
    state.positions = [];

    statusEl.classList.remove("loading");
    statusEl.classList.add("error");
    statusEl.textContent = "No se pudo cargar la obra.";
    readMeta.textContent = "";
    reader.innerHTML = `<p><strong>Error:</strong> ${error.message}.</p>`;
  }
}

/* ------------------------------------------------------------
   Inicio y atajos
   ------------------------------------------------------------ */

syncThemeButton();
setIndexOpen(!isMobileLayout());
createTabs();
loadDocument(state.currentDoc);

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (isMobileLayout() && isIndexOpen()) setIndexOpen(false);
    return;
  }

  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
  if (event.key === "/" && !typing) {
    event.preventDefault();
    if (!isIndexOpen()) setIndexOpen(true);
    if (isMobileLayout()) {
      requestAnimationFrame(() => searchInput.focus());
    } else {
      searchInput.focus();
    }
  }
});
