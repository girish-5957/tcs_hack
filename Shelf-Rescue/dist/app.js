(() => {
  "use strict";

  const paths = {
    microphone:
      '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11v1a7 7 0 0 0 14 0v-1M12 19v3m-3 0h6"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    boxes:
      '<path d="m3 7 9-4 9 4-9 4-9-4Zm0 0v10l9 4 9-4V7M12 11v10M7.5 5l9 4"/>',
    shuffle:
      '<path d="M3 6h3c5 0 6 12 12 12h3m-4-4 4 4-4 4M3 18h3c2 0 3.5-2 5-4.5M13 8.5C14.5 6.8 16 6 18 6h3m-4-4 4 4-4 4"/>',
    history: '<path d="M3 11a9 9 0 1 1 2.7 7M3 5v6h6M12 7v5l3.3 2"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9a2.6 2.6 0 0 1 5 .8c0 1.9-2.6 2-2.6 4M12 17h.01"/>',
    calendar:
      '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M7 3v4m10-4v4M3 10h18"/>',
    panel:
      '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16"/>',
    store:
      '<path d="M3 9l2-5h14l2 5M3 9c0 3 4 3 4.5.5.5 2.5 4 2.5 4.5 0 .5 2.5 4 2.5 4.5 0C17 12 21 12 21 9M5 12v8h14v-8M10 20v-5h4v5"/>',
    menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
    upload:
      '<path d="M12 15V3m-4 4 4-4 4 4M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
    spark:
      '<path d="m13 3 1.7 5.3L20 10l-5.3 1.7L13 17l-1.7-5.3L6 10l5.3-1.7L13 3ZM5 15l.9 2.1L8 18l-2.1.9L5 21l-.9-2.1L2 18l2.1-.9L5 15Z"/>',
    sliders:
      '<path d="M4 7h6m4 0h6M4 17h10m4 0h2"/><circle cx="12" cy="7" r="2"/><circle cx="16" cy="17" r="2"/>',
    layers: '<path d="m3 7 9-4 9 4-9 4-9-4Zm0 5 9 4 9-4M3 17l9 4 9-4"/>',
    risk: '<path d="m10.3 4.7-7.2 12.5a2 2 0 0 0 1.7 3h14.4a2 2 0 0 0 1.7-3L13.7 4.7a2 2 0 0 0-3.4 0ZM12 9v4m0 3h.01"/>',
    excess: '<path d="M4 13h6v7H4zM14 13h6v7h-6zM9 4h6v6H9z"/>',
    filter: '<path d="M3 6h18M6 12h12M9 18h6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    right: '<path d="m9 5 7 7-7 7"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
    download:
      '<path d="M12 3v12m-4-4 4 4 4-4M4 16v3c0 1 1 2 2 2h12c1 0 2-1 2-2v-3"/>',
  };
  const icon = (name) =>
    '<svg aria-hidden="true" viewBox="0 0 24 24" class="icon" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
    (paths[name] || "") +
    "</svg>";
  const escape = (value) =>
    String(value ?? "").replace(
      /[&<>"']/g,
      (char) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[char],
    );
  const fmt = (value) => (value == null ? "—" : value.toLocaleString("en"));
  const $ = (id) => document.getElementById(id);
  const names = {
    risk: "At risk",
    excess: "Excess stock",
    balanced: "Balanced",
    unknown: "Needs data",
  };
  const routes = {
    overview: "Overview",
    inventory: "Inventory",
    simulator: "Rescue simulator",
  };
  const thumbs = new Set([
    "mango",
    "peach",
    "apple",
    "salted",
    "paprika",
    "water",
    "yogurt",
    "vanilla",
    "brownie",
    "sandwich",
  ]);
  const main = $("main");
  let data = ShelfData.sample();
  let demo = true;
  let analysis = ShelfEngine.analyze(data);
  let rows = new Map(analysis.rows.map((row) => [row.id, row]));
  let state = {
    page: "overview",
    filter: "all",
    query: "",
    pairIndex: 0,
    switches: 0,
  };
  const selected = () => analysis.pairs[state.pairIndex];
  const thumb = (row) =>
    '<span class="thumb">' +
    (demo && thumbs.has(row.id)
      ? '<img src="assets/product-' + row.id + '.webp" alt="">'
      : icon("boxes")) +
    "</span>";

  function load(dataset, isDemo) {
    const forecast = ShelfEngine.analyze(dataset);
    data = dataset;
    demo = isDemo;
    analysis = forecast;
    rows = new Map(analysis.rows.map((row) => [row.id, row]));
    state = { ...state, filter: "all", query: "", pairIndex: 0, switches: 0 };
    render();
  }
  function importData() {
    ShelfDialogs.importData((dataset) => load(dataset, false));
  }
  function heading(title, description) {
    return (
      '<div class="page-head"><div><h1>' +
      title +
      "</h1><p>" +
      description +
      '</p></div><button class="btn import-btn" data-action="import">' +
      icon("upload") +
      "Import data</button></div>"
    );
  }
  function feature(isSimulator = false) {
    const pair = selected();
    if (!pair)
      return (
        '<section class="feature"><div class="feature-content"><span class="feature-label">' +
        icon("shuffle") +
        'Rescue spotlight</span><h2>No matching surplus today</h2><p>Check the inventory list for products that need a direct order.</p><a class="btn solid" href="#inventory">Review inventory</a></div><div class="art"><span class="big-icon">' +
        icon("boxes") +
        "</span></div></section>"
      );
    const source = rows.get(pair.sourceId),
      sub = rows.get(pair.subId);
    const juice = demo && source.id === "mango" && sub.id === "peach";
    const title = juice
      ? "Mango meets peach."
      : escape(source.name) + " meets " + escape(sub.name) + ".";
    const description =
      escape(source.name) +
      " is <b>" +
      fmt(source.order) +
      " units short</b>. " +
      escape(sub.name) +
      " has <b>" +
      fmt(sub.surplus) +
      " units to spare</b>.";
    let art = '<span class="big-icon">' + icon("shuffle") + "</span>";
    if (juice)
      art =
        '<img src="assets/juice-pair.webp" alt="Mango and peach juice cartons with fresh fruit" fetchpriority="high">';
    else if (demo && thumbs.has(source.id) && thumbs.has(sub.id))
      art = '<div class="pair-art">' + thumb(source) + thumb(sub) + "</div>";
    return (
      '<section class="feature"><div class="feature-content"><span class="feature-label">' +
      icon("spark") +
      (isSimulator ? "Selected pair" : "Rescue spotlight") +
      "</span><h2>" +
      title +
      "</h2><p>" +
      description +
      " " +
      (isSimulator
        ? "Test how many shoppers might switch."
        : "See how a shopper switch could reduce your order.") +
      "</p>" +
      (isSimulator
        ? ""
        : '<a class="btn solid" href="#simulator">' +
          icon("sliders") +
          "Open simulator</a>") +
      '</div><div class="art">' +
      art +
      "</div></section>"
    );
  }
  function stat(label, count, style, glyph) {
    return (
      '<div class="stat"><span class="stat-label">' +
      label +
      "</span><strong>" +
      fmt(count) +
      '</strong><span class="stat-icon ' +
      style +
      '">' +
      icon(glyph) +
      "</span></div>"
    );
  }
  function stats() {
    const all = analysis.rows;
    return (
      '<section class="stats" aria-label="Stock summary">' +
      stat("Products tracked", all.length, "mint", "boxes") +
      stat(
        "At risk",
        all.filter((row) => row.status === "risk").length,
        "rose",
        "risk",
      ) +
      stat(
        "Excess stock",
        all.filter((row) => row.status === "excess").length,
        "amber",
        "excess",
      ) +
      stat("Rescue pairs", analysis.pairs.length, "violet", "shuffle") +
      "</section>"
    );
  }
  function results(allProducts) {
    const priority = { risk: 0, excess: 1, balanced: 2, unknown: 3 };
    return analysis.rows
      .filter(
        (row) =>
          (state.filter === "all" || row.status === state.filter) &&
          (!allProducts ||
            (row.name + " " + row.category)
              .toLowerCase()
              .includes(state.query.trim().toLowerCase())),
      )
      .sort(
        (a, b) =>
          priority[a.status] - priority[b.status] ||
          b.order - a.order ||
          b.surplus - a.surplus ||
          a.name.localeCompare(b.name),
      );
  }
  function stockBody(allProducts) {
    const found = results(allProducts);
    const list = allProducts ? found : found.slice(0, 5);
    const body = list
      .map((row) => {
        const details = 'data-product="' + escape(row.id) + '"';
        return (
          '<tr><td><button type="button" class="product-link" ' +
          details +
          ">" +
          thumb(row) +
          "<span>" +
          escape(row.name) +
          "<small>" +
          escape(row.category || "Uncategorized") +
          '</small></span></button></td><td><span class="badge ' +
          row.status +
          '"><span class="dot"></span>' +
          names[row.status] +
          "</span></td><td>" +
          fmt(row.stock) +
          "</td><td>" +
          fmt(row.demand) +
          '</td><td class="quantity">' +
          fmt(row.order) +
          '</td><td><button type="button" class="more" ' +
          details +
          ' aria-label="Details for ' +
          escape(row.name) +
          '">' +
          icon("right") +
          "</button></td></tr>"
        );
      })
      .join("");
    $("stock-body").innerHTML =
      body ||
      '<tr><td colspan="6" class="empty">No products match this selection.</td></tr>';
    $("count").textContent =
      "Showing " +
      list.length +
      " of " +
      found.length +
      (found.length === 1 ? " product" : " products");
  }
  function table(allProducts) {
    const filters = [
      "all",
      "risk",
      "excess",
      "balanced",
      ...(analysis.rows.some((row) => row.status === "unknown")
        ? ["unknown"]
        : []),
    ]
      .map(
        (key) =>
          '<option value="' +
          key +
          '"' +
          (state.filter === key ? " selected" : "") +
          ">" +
          (names[key] || "All statuses") +
          "</option>",
      )
      .join("");
    return (
      '<section class="panel"><div class="panel-head"><div class="section-title"><h2>' +
      (allProducts ? "All products" : "Inventory watchlist") +
      "</h2><p>" +
      (allProducts
        ? "Select a product to inspect its forecast."
        : "Prioritized by tomorrow’s stock needs.") +
      '</p></div><label class="filter-wrap">' +
      icon("filter") +
      '<span class="sr-only">Filter by stock status</span><select id="filter">' +
      filters +
      "</select>" +
      icon("down") +
      "</label></div>" +
      (allProducts
        ? '<div class="inventory-tools"><label class="search">' +
          icon("search") +
          '<span class="sr-only">Search products</span><input id="search" type="search" value="' +
          escape(state.query) +
          '" placeholder="Search products or categories"></label></div>'
        : "") +
      '<div class="table-scroll"><table class="stock"><thead><tr><th scope="col">Product</th><th scope="col">Status</th><th scope="col">On hand</th><th scope="col">Forecast</th><th scope="col">Order qty</th><th scope="col"><span class="sr-only">Details</span></th></tr></thead><tbody id="stock-body"></tbody></table></div><div class="table-foot"><span id="count"></span>' +
      (allProducts
        ? '<button class="link" data-action="export">Export orders</button>'
        : '<a class="link" href="#inventory">View all inventory</a>') +
      "</div></section>"
    );
  }
  function simulator() {
    const pair = selected();
    if (!pair) return feature(true);
    const choices = analysis.pairs
      .map(
        (p, i) =>
          '<option value="' +
          i +
          '"' +
          (i === state.pairIndex ? " selected" : "") +
          ">" +
          escape(rows.get(p.sourceId).name) +
          " / " +
          escape(rows.get(p.subId).name) +
          "</option>",
      )
      .join("");
    const source = rows.get(pair.sourceId),
      sub = rows.get(pair.subId);
    return (
      '<div class="sim-select"><label for="pair">Product pair</label><span class="select-wrap"><select id="pair">' +
      choices +
      "</select>" +
      icon("down") +
      "</span></div>" +
      feature(true) +
      '<div class="sim-grid"><section class="panel sim-panel"><h2>Try a shopper switch</h2><p>Each shopper switches one unit of ' +
      escape(source.name) +
      " for one unit of " +
      escape(sub.name) +
      '.</p><div class="range-head"><label for="switch">Shoppers who switch</label><output id="switch-value" for="switch"></output></div><input class="switch-range" type="range" id="switch" min="0" max="' +
      pair.maxSwitch +
      '" value="' +
      state.switches +
      '" step="1"><div class="range-ends"><span>0 shoppers</span><span>' +
      pair.maxSwitch +
      ' shoppers</span></div><div class="results" aria-live="polite"><div class="result-line"><span>' +
      escape(source.name) +
      ' to order</span><b id="new-order"></b></div><div class="result-line"><span>Surplus ' +
      escape(sub.name) +
      ' used</span><b id="used"></b></div><div class="result-line"><span>Remaining spare ' +
      escape(sub.name) +
      '</span><b id="spare"></b></div><p class="scenario-risk" id="scenario-risk"></p></div></section><section class="panel sim-panel"><h2>Behind the numbers</h2><div class="compare"><b>' +
      escape(source.name) +
      "</b><span>" +
      source.demand +
      " expected sales − " +
      source.stock +
      " on hand = " +
      source.order +
      ' units to order before any switch.</span></div><div class="compare"><b>' +
      escape(sub.name) +
      "</b><span>" +
      sub.stock +
      " on hand − " +
      sub.demand +
      " expected sales − " +
      sub.buffer +
      " reserve = " +
      sub.surplus +
      ' spare units.</span></div><div class="helptext">' +
      (pair.basis === "group"
        ? "These products share a substitution group."
        : "These products share a category. Confirm pack size and suitability.") +
      " The slider tests your assumption about customer choice.</div></section></div>"
    );
  }
  function updateScenario() {
    if (!$("switch")) return;
    const pair = selected(),
      source = rows.get(pair.sourceId),
      sub = rows.get(pair.subId);
    $("switch-value").textContent = fmt(state.switches);
    $("new-order").textContent = fmt(source.order - state.switches) + " units";
    $("used").textContent = fmt(state.switches) + " units";
    $("spare").textContent = fmt(sub.surplus - state.switches) + " units";
    $("switch").setAttribute("aria-valuetext", state.switches + " shoppers");
    const riskNote = $("scenario-risk");
    riskNote.hidden = state.switches === 0;
    riskNote.textContent =
      "If nobody switches and you place this smaller order, you could miss " +
      fmt(state.switches) +
      " " +
      source.name +
      (state.switches === 1 ? " sale." : " sales.");
  }
  function exportOrders() {
    const safeCell = (value) => {
      let s = String(value ?? "");
      if (/^[=+@\-\t\r]/.test(s)) s = "'" + s;
      return '"' + s.replaceAll('"', '""') + '"';
    };
    const records = [
      [
        "product_id",
        "product",
        "status",
        "on_hand",
        "forecast",
        "suggested_order",
        "forecast_date",
      ],
      ...results(true).map((r) => [
        r.id,
        r.name,
        names[r.status],
        r.stock,
        r.demand,
        r.order,
        analysis.date,
      ]),
    ];
    const url = URL.createObjectURL(
      new Blob([records.map((r) => r.map(safeCell).join(",")).join("\r\n")], {
        type: "text/csv",
      }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "shelf-rescue-orders.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function render() {
    const page = state.page;
    $("current-page").textContent = routes[page];
    $("forecast-date").textContent = analysis.date
      ? "Forecast · " +
        new Intl.DateTimeFormat("en-GB", {
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: "UTC",
        }).format(new Date(analysis.date + "T00:00:00Z"))
      : "Forecast date unavailable";
    $("store-name").textContent = demo ? "Demo store" : "Imported store";
    document.querySelectorAll("[data-page]").forEach((el) => {
      if (el.dataset.page === page) el.setAttribute("aria-current", "page");
      else el.removeAttribute("aria-current");
    });
    document.title = "Shelf Rescue · " + routes[page];
    if (page === "overview")
      main.innerHTML =
        heading(
          "Stock overview",
          "Tomorrow’s stock risks and rescue opportunities at a glance.",
        ) +
        feature() +
        stats() +
        table(false);
    if (page === "inventory")
      main.innerHTML =
        heading(
          "Inventory",
          "Review stock levels, expected sales and suggested orders.",
        ) +
        stats() +
        table(true);
    if (page === "simulator")
      main.innerHTML =
        heading(
          "Rescue simulator",
          "Explore how customer choices could change your next order.",
        ) + simulator();
    if (!demo)
      main.insertAdjacentHTML(
        "beforeend",
        '<p class="dataset">Using imported files in this tab. <button class="link" data-action="reset">Return to demo data</button></p>',
      );
    if (page === "simulator") updateScenario();
    else stockBody(page === "inventory");
  }
  function showMenu(open) {
    $("sidebar").classList.toggle("open", open);
    $("scrim").hidden = !open;
    $("menu").setAttribute("aria-expanded", String(open));
    if (open) $("sidebar").querySelector('[aria-current="page"]')?.focus();
  }
  function route() {
    const value = location.hash.slice(1);
    if (value === "main" && main.childElementCount) return;
    state.page = Object.hasOwn(routes, value) ? value : "overview";
    state.filter = "all";
    state.query = "";
    showMenu(false);
    render();
    window.scrollTo(0, 0);
  }
  document.querySelectorAll("[data-icon]").forEach((el) => {
    el.innerHTML = icon(el.dataset.icon);
  });
  $("open-voice").addEventListener("click", () => {
    ShelfVoiceUI.open(() => {
      const pair = selected();
      return {
        analysis,
        scenario: pair ? { ...pair, switches: state.switches } : null,
      };
    });
  });
  $("help").addEventListener("click", () => {
    showMenu(false);
    ShelfDialogs.help();
  });
  $("history-nav").addEventListener("click", () => {
    showMenu(false);
    ShelfDialogs.history(data);
  });
  $("menu").addEventListener("click", () =>
    showMenu(!$("sidebar").classList.contains("open")),
  );
  $("scrim").addEventListener("click", () => {
    showMenu(false);
    $("menu").focus();
  });
  $("sidebar").addEventListener("click", (event) => {
    if (event.target.closest("a")) showMenu(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && $("sidebar").classList.contains("open")) {
      showMenu(false);
      $("menu").focus();
    }
  });
  main.addEventListener("click", (event) => {
    const item = event.target.closest("[data-product]");
    if (item) {
      ShelfDialogs.product(rows.get(item.dataset.product), data);
      return;
    }
    const action = event.target.closest("[data-action]")?.dataset.action;
    if (action === "import") importData();
    if (action === "export") exportOrders();
    if (action === "reset") load(ShelfData.sample(), true);
  });
  main.addEventListener("change", (event) => {
    if (event.target.id === "filter") {
      state.filter = event.target.value;
      stockBody(state.page === "inventory");
    }
    if (event.target.id === "pair") {
      state.pairIndex = Number(event.target.value);
      state.switches = 0;
      render();
      $("pair")?.focus();
    }
  });
  main.addEventListener("input", (event) => {
    if (event.target.id === "search") {
      state.query = event.target.value;
      stockBody(true);
    }
    if (event.target.id === "switch") {
      state.switches = Number(event.target.value);
      updateScenario();
    }
  });
  window.addEventListener("hashchange", route);
  route();
})();
