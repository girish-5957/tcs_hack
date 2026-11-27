(() => {
  "use strict";

  const count = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });
  const actual = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
  const dates = new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  const number = (value, format = count) =>
    typeof value === "number" && Number.isFinite(value)
      ? format.format(value)
      : "—";

  function element(tag, className, content) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content != null) node.textContent = content;
    return node;
  }

  function button(label, className, action) {
    const node = element("button", className, label);
    node.type = "button";
    node.addEventListener("click", action);
    return node;
  }

  let openDialog;
  function open(title, description, wide = false) {
    openDialog?.close();
    const dialog = element(
      "dialog",
      "sr-dialog" + (wide ? " sr-dialog-wide" : ""),
    );
    openDialog = dialog;
    const heading = element("h2", "", title);
    heading.id = "sr-dialog-title";
    heading.tabIndex = -1;
    dialog.setAttribute("aria-labelledby", heading.id);
    const head = element("header", "sr-dialog-head");
    const titleBox = element("div");
    titleBox.append(heading);
    if (description) titleBox.append(element("p", "", description));
    const dismiss = button("×", "sr-dialog-close", () => dialog.close());
    dismiss.setAttribute("aria-label", "Close dialog");
    head.append(titleBox, dismiss);
    const body = element("div", "sr-dialog-body");
    dialog.append(head, body);
    document.body.append(dialog);
    dialog.addEventListener(
      "close",
      () => {
        dialog.remove();
        if (openDialog === dialog) openDialog = null;
      },
      { once: true },
    );
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      if (
        event.clientX < box.left ||
        event.clientX > box.right ||
        event.clientY < box.top ||
        event.clientY > box.bottom
      )
        dialog.close();
    });
    dialog.showModal();
    heading.focus({ preventScroll: true });
    return { dialog, body };
  }

  function metric(label, value) {
    const tile = element("div", "sr-metric");
    tile.append(
      element("span", "", label),
      element("strong", "", number(value)),
    );
    return tile;
  }

  function importData(onImport) {
    const { dialog, body } = open(
      "Import store data",
      "Choose your three CSV files. Shelf Rescue reads them locally in your browser.",
    );
    const form = element("form", "sr-import-form");
    const fields = new Map();
    const definitions = [
      ["sales", "Sales history", "Daily quantity sold for each product."],
      [
        "inventory",
        "Inventory",
        "Product names, categories and current stock.",
      ],
      ["calendar", "Calendar", "Dates and any planned events or promotions."],
    ];
    for (const [kind, label, hint] of definitions) {
      const row = element("section", "sr-import-row");
      const top = element("div", "sr-import-label");
      const title = element("label", "", label);
      const input = element("input", "sr-file");
      input.type = "file";
      input.id = "sr-file-" + kind;
      input.accept = ".csv,text/csv";
      input.required = true;
      title.htmlFor = input.id;
      const sample = button("Download sample", "sr-sample-link", () => {
        const href = URL.createObjectURL(
          new Blob([window.ShelfData.sampleCSV(kind)], {
            type: "text/csv;charset=utf-8",
          }),
        );
        const link = element("a");
        link.href = href;
        link.download = "shelf-rescue-" + kind + ".csv";
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(href), 1000);
      });
      sample.setAttribute(
        "aria-label",
        "Download sample " + label.toLowerCase() + " CSV",
      );
      const note = element("p", "", hint);
      note.id = input.id + "-hint";
      input.setAttribute("aria-describedby", note.id);
      top.append(title, sample);
      row.append(top, note, input);
      form.append(row);
      fields.set(kind, input);
    }
    const error = element("p", "sr-import-error");
    error.setAttribute("role", "alert");
    error.hidden = true;
    const footer = element("div", "sr-dialog-actions");
    const submit = element("button", "sr-primary", "Load dataset");
    submit.type = "submit";
    footer.append(
      button("Cancel", "sr-secondary", () => dialog.close()),
      submit,
    );
    form.append(error, footer);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      error.hidden = true;
      submit.disabled = true;
      submit.textContent = "Reading files…";
      try {
        const files = Array.from(fields.values(), (input) => input.files[0]);
        const csv = await Promise.all(files.map((file) => file.text()));
        if (!dialog.open) return;
        const data = window.ShelfData.parseFiles(...csv);
        await onImport(data);
        dialog.close();
      } catch (problem) {
        error.textContent =
          problem.message ||
          "We could not read these files. Check the format against the samples.";
        error.hidden = false;
        error.scrollIntoView({ block: "nearest" });
      } finally {
        submit.disabled = false;
        submit.textContent = "Load dataset";
      }
    });
    body.append(form);
  }

  function subsection(body, title, copy) {
    const section = element("section", "sr-subsection");
    section.append(element("h3", "", title));
    if (copy) section.append(element("p", "", copy));
    body.append(section);
    return section;
  }

  function product(row, data) {
    const { body } = open(row.name, row.category || "Product details", true);
    const stats = element("div", "sr-metrics");
    stats.append(
      metric("On the shelf", row.stock),
      metric("Expected sales", row.demand),
      metric("Suggested order", row.order),
    );
    body.append(stats);
    const reasoning = subsection(body, "Order reasoning", row.reason);
    if (row.status === "risk") {
      reasoning.append(
        element(
          "p",
          "",
          "Expected sales of " +
            number(row.demand) +
            " less " +
            number(row.stock) +
            " on the shelf leave an order of " +
            number(row.order) +
            " units before any shopper switches.",
        ),
      );
    } else if (row.status === "excess") {
      reasoning.append(
        element(
          "p",
          "",
          number(row.surplus) +
            " units remain available for switches after protecting " +
            number(row.demand) +
            " expected sales and a reorder reserve of " +
            number(row.buffer) +
            ".",
        ),
      );
    } else if (row.status === "balanced") {
      reasoning.append(
        element(
          "p",
          "",
          "Current stock covers expected sales. No extra units are needed for the forecast day.",
        ),
      );
    }
    const sales = new Map();
    let latest = "";
    for (const record of data.sales) {
      if (record.date > latest) latest = record.date;
      if (record.product_id !== row.id) continue;
      sales.set(
        record.date,
        (sales.get(record.date) ?? 0) + record.quantity_sold,
      );
    }
    if (!latest) return;
    const start = new Date(latest + "T00:00:00Z");
    start.setUTCDate(start.getUTCDate() - 6);
    const recent = [];
    for (let offset = 0; offset < 7; offset++) {
      const day = new Date(start);
      day.setUTCDate(day.getUTCDate() + offset);
      const date = day.toISOString().slice(0, 10);
      recent.push({ date, label: dates.format(day), sold: sales.get(date) });
    }
    const section = subsection(
      body,
      "Recent sales",
      "Units sold each day across the last week of the dataset.",
    );
    const chart = element("div", "sr-chart");
    chart.setAttribute("role", "list");
    chart.setAttribute("aria-label", "Daily sales");
    const peak = Math.max(1, ...recent.map((item) => item.sold ?? 0));
    for (const item of recent) {
      const column = element("div", "sr-chart-column");
      column.setAttribute("role", "listitem");
      column.setAttribute(
        "aria-label",
        item.date +
          ", " +
          (item.sold == null ? "no record" : number(item.sold) + " units sold"),
      );
      const plot = element("div", "sr-chart-track");
      const bar = element("div", "sr-chart-bar");
      bar.style.height =
        (item.sold == null ? 0 : Math.round((100 * item.sold) / peak)) + "%";
      plot.append(bar);
      column.append(
        element("strong", "", number(item.sold)),
        plot,
        element("span", "", item.label),
      );
      chart.append(column);
    }
    section.append(chart);
    if (recent.some((item) => item.sold == null))
      section.append(
        element("p", "sr-missing", "A dash marks a day with no sales record."),
      );
  }

  function history(data) {
    const { body } = open(
      "Historical replay",
      "See how the advisor would have performed using only information available before each day.",
      true,
    );
    const result = window.ShelfEngine.replay(data);
    if (!result || !result.observations) {
      subsection(
        body,
        "More sales history needed",
        "Add sales on earlier dates so the advisor can make a prediction and compare it with a later outcome.",
      );
      return;
    }
    const span = number(result.days) + (result.days === 1 ? " day" : " days");
    const events =
      number(result.observations) +
      (result.observations === 1 ? " product-day" : " product-days");
    const summary = element(
      "p",
      "sr-replay-summary",
      "Compared " + events + " across " + span + " of sales history.",
    );
    const table = element("table", "sr-replay-table");
    const caption = element(
      "caption",
      "sr-visually-hidden",
      "Historical forecast and inventory policy results",
    );
    const header = element("thead");
    const headrow = element("tr");
    for (const name of ["Measure", "Advisor", "Baseline"]) {
      const th = element("th", "", name);
      th.scope = "col";
      headrow.append(th);
    }
    header.append(headrow);
    const tableBody = element("tbody");
    for (const [label, detail, advisor, baseline, fmt] of [
      [
        "Forecast error",
        "Mean absolute error, in units per product-day",
        result.mae,
        result.baselineMae,
        actual,
      ],
      [
        "Unmet sales",
        "Units requested while simulated stock was empty",
        result.unmet,
        result.baselineUnmet,
        count,
      ],
      [
        "Remaining stock",
        "Simulated units left at the end",
        result.ending,
        result.baselineEnding,
        count,
      ],
    ]) {
      const tr = element("tr");
      const th = element("th", "", label);
      th.scope = "row";
      th.append(element("small", "", detail));
      tr.append(
        th,
        element("td", "", number(advisor, fmt)),
        element("td", "", number(baseline, fmt)),
      );
      tableBody.append(tr);
    }
    table.append(caption, header, tableBody);
    body.append(summary, table);
    subsection(
      body,
      "What gets compared",
      "The baseline uses sales from the same day last week, or the most recent usable record if that day is missing. The advisor and the baseline each forecast the same products on the same dates.",
    );
    subsection(
      body,
      "How stock is simulated",
      "Both start each product with zero stock and receive their recommended order before opening. Leftover units carry over. The replay uses observed sales as demand and excludes known out-of-stock observations. Shopper switches are excluded.",
    );
  }

  function help() {
    const { body } = open(
      "How Shelf Rescue works",
      "Follow a recommendation from sales history to a shelf decision.",
    );
    subsection(
      body,
      "Predict tomorrow’s sales",
      "The advisor uses recent sales for matching weekdays and checks the calendar for events and promotions. A product with less history falls back to its recent available sales.",
    );
    subsection(
      body,
      "Calculate the gap",
      "The daily order covers expected sales above the units currently on the shelf. The model assumes the order arrives before opening.",
    );
    subsection(
      body,
      "Try a shopper switch",
      "Pair a product running short with a similar product carrying spare stock. The slider sets how many shoppers you think will switch. Each switch uses one surplus unit and reduces the original order by one.",
    );
    subsection(
      body,
      "Keep the alternative in stock",
      "The scenario keeps enough of the alternative for its own expected sales and reorder reserve. Review product suitability and customer preference before changing the shelf display.",
    );
    subsection(
      body,
      "Check the forecast",
      "Use Historical replay to compare the advisor against a simple forecast based on the previous week. Its inventory outcomes are simulated.",
    );
    if (location.protocol === "https:" || location.protocol === "http:") {
      const download = element("a", "btn", "Download offline project");
      download.href = "shelf-rescue.zip";
      download.download = "Shelf-Rescue.zip";
      body.append(download);
    }
  }

  window.ShelfDialogs = { importData, product, history, help };
})();
