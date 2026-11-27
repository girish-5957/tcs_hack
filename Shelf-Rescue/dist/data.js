(function () {
  "use strict";

  const idHeaders = ["product_id", "sku", "sku_id", "item_id", "product_code"];
  const nameHeaders = ["product", "product_name", "item_name", "item", "name"];
  const dateHeaders = [
    "date",
    "day_date",
    "sales_date",
    "sale_date",
    "transaction_date",
    "calendar_date",
  ];
  const promoHeaders = [
    "promotion",
    "promo",
    "promotion_flag",
    "is_promotion",
    "on_promotion",
    "is_promo",
    "is_promotional",
    "promo_flag",
    "promotional_event",
  ];
  const availabilityHeaders = [
    "available",
    "stock_availability",
    "availability",
    "stock_status",
    "in_stock",
    "is_available",
    "stock_available",
  ];

  function readTable(source, label) {
    if (typeof source !== "string" || !source.trim())
      throw new Error(label + " CSV is empty.");
    const input = source.replace(/^\uFEFF/, "");
    const records = [];
    let row = [],
      value = "",
      quoted = false,
      closed = false;
    const endField = () => {
      row.push(value.trim());
      value = "";
      closed = false;
    };
    const endRecord = () => {
      endField();
      if (row.some((cell) => cell !== "")) records.push(row);
      row = [];
    };
    for (let i = 0; i < input.length; i++) {
      const ch = input[i];
      if (quoted) {
        if (ch !== '"') value += ch;
        else if (input[i + 1] === '"') {
          value += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else if (ch === ",") endField();
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && input[i + 1] === "\n") i++;
        endRecord();
      } else if (ch === '"' && !closed && !value.trim()) {
        quoted = true;
        value = "";
      } else if (ch === '"' || (closed && ch.trim())) {
        throw new Error(
          label +
            " CSV has a misplaced quote near record " +
            (records.length + 1) +
            ".",
        );
      } else value += ch;
    }
    if (quoted) throw new Error(label + " CSV has an unclosed quoted field.");
    endRecord();
    if (!records.length) throw new Error(label + " CSV is empty.");
    const headers = records.shift().map((value) =>
      value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, ""),
    );
    if (headers.includes("") || new Set(headers).size !== headers.length) {
      throw new Error(label + " CSV needs unique, nonempty column names.");
    }
    records.forEach((cells, i) => {
      if (cells.length !== headers.length)
        throw new Error(
          label +
            " record " +
            (i + 2) +
            " has " +
            cells.length +
            " cells but " +
            headers.length +
            " headers. Quote text containing commas.",
        );
    });
    function column(aliases, required) {
      const matches = aliases.filter((alias) => headers.includes(alias));
      if (matches.length > 1)
        throw new Error(
          label +
            " CSV has multiple columns for " +
            aliases[0] +
            ". Keep one of " +
            matches.join(", ") +
            ".",
        );
      if (!matches.length && required)
        throw new Error(label + " CSV needs a " + aliases[0] + " column.");
      const index = headers.indexOf(matches[0]);
      return index < 0 ? null : (cells) => cells[index];
    }
    return { rows: records, column };
  }

  function validDate(value, context) {
    const match = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(value);
    if (match) {
      const iso =
        match[1] +
        "-" +
        match[2].padStart(2, "0") +
        "-" +
        match[3].padStart(2, "0");
      const timestamp = Date.parse(iso + "T00:00:00Z");
      if (
        Number.isFinite(timestamp) &&
        new Date(timestamp).toISOString().slice(0, 10) === iso
      )
        return iso;
    }
    throw new Error(context + " needs a valid date in YYYY-MM-DD format.");
  }

  function count(value, context) {
    if (
      !/^\+?\d+(\.0+)?$/.test(value) ||
      !Number.isSafeInteger(Number(value))
    ) {
      throw new Error(
        context + " must be a nonnegative whole number of units.",
      );
    }
    return Number(value);
  }

  function flag(value, context, isNamedEvent) {
    const word = (value || "")
      .trim()
      .toLowerCase()
      .replace(/[\s_-]+/g, " ");
    if (
      [
        "",
        "0",
        "0.0",
        "false",
        "no",
        "n",
        "none",
        "no promo",
        "no promotion",
        "no holiday",
        "normal",
        "regular",
        "na",
        "n/a",
        "out of stock",
        "unavailable",
        "sold out",
      ].includes(word)
    )
      return false;
    if (
      [
        "1",
        "1.0",
        "true",
        "yes",
        "y",
        "promo",
        "promotion",
        "holiday",
        "in stock",
        "available",
        "active",
      ].includes(word)
    )
      return true;
    // Event columns may contain a festival name or a named offer in place of a flag.
    if (isNamedEvent && /[a-z]/i.test(word)) return true;
    throw new Error(context + " has an unrecognized flag. Use true or false.");
  }

  const keyOf = (value) => value.trim().toLowerCase();
  function parseFiles(salesText, inventoryText, calendarText) {
    const stock = readTable(inventoryText, "Inventory");
    const stockId = stock.column(idHeaders),
      stockName = stock.column(nameHeaders);
    if (!stockId && !stockName)
      throw new Error("Inventory CSV needs product_id or product.");
    if (!stock.rows.length)
      throw new Error("Inventory CSV needs at least one stocked product.");
    const category = stock.column([
      "category",
      "product_category",
      "department",
    ]);
    const units = stock.column(
      [
        "current_stock",
        "on_hand",
        "stock",
        "stock_on_hand",
        "stock_level",
        "on_hand_quantity",
        "quantity_on_hand",
        "inventory_level",
      ],
      true,
    );
    const reorder = stock.column([
      "reorder_level",
      "reorder_point",
      "minimum_stock",
      "min_stock",
    ]);
    const group = stock.column([
      "substitute_group",
      "substitution_group",
      "substitute_group_id",
    ]);
    const snapshotDate = stock.column([
      "date",
      "as_of",
      "snapshot_date",
      "inventory_date",
      "stock_date",
    ]);
    const stockAvailable = stock.column(availabilityHeaders);
    const latest = new Map(),
      snapshots = new Set(),
      datedAvailability = new Map();
    stock.rows.forEach((cells, i) => {
      const context = "Inventory record " + (i + 2);
      const id = (stockId || stockName)(cells);
      if (!id) throw new Error(context + " is missing its product identifier.");
      const key = keyOf(id);
      const date = snapshotDate ? validDate(snapshotDate(cells), context) : "";
      const snapshotKey = JSON.stringify([key, date]);
      if (snapshots.has(snapshotKey))
        throw new Error(
          context +
            " has a duplicate stock snapshot for " +
            id +
            (date ? " on " + date : "") +
            ".",
        );
      snapshots.add(snapshotKey);
      if (date && stockAvailable && stockAvailable(cells)) {
        datedAvailability.set(
          snapshotKey,
          flag(stockAvailable(cells), context + " availability"),
        );
      }
      const item = {
        product_id: id,
        product: (stockName && stockName(cells)) || id,
        category: (category && category(cells)) || "Uncategorized",
        current_stock: count(units(cells), context + " current_stock"),
        reorder_level:
          reorder && reorder(cells)
            ? count(reorder(cells), context + " reorder_level")
            : 0,
        substitute_group: (group && group(cells)) || "",
      };
      if (!latest.has(key) || date > latest.get(key).date)
        latest.set(key, { date, item });
    });
    const inventory = Array.from(latest.values(), (entry) => entry.item);
    const names = new Map();
    for (const product of inventory) {
      const lookup = keyOf(product.product);
      if (!names.has(lookup)) names.set(lookup, []);
      names.get(lookup).push(product);
    }

    const transactions = readTable(salesText, "Sales");
    const saleId = transactions.column(idHeaders),
      saleName = transactions.column(nameHeaders);
    if (!saleId && !saleName)
      throw new Error("Sales CSV needs product_id or product.");
    if (!transactions.rows.length)
      throw new Error("Sales CSV needs at least one historical sales record.");
    const sold = transactions.column(
      [
        "quantity_sold",
        "qty_sold",
        "quantity",
        "units_sold",
        "sales_qty",
        "sales_quantity",
        "qty",
      ],
      true,
    );
    const saleDate = transactions.column(dateHeaders, true);
    const saleCategory = transactions.column([
      "category",
      "product_category",
      "department",
    ]);
    const salePromo = transactions.column(promoHeaders);
    const available = transactions.column(availabilityHeaders);
    const labels = new Map();
    const sales = transactions.rows.map((cells, i) => {
      const context = "Sales record " + (i + 2),
        ref = (saleId || saleName)(cells),
        key = keyOf(ref);
      let item = latest.get(key)?.item;
      if (!saleId || (!item && !stockId && saleName)) {
        const lookup = saleName ? keyOf(saleName(cells)) : key;
        const matches = names.get(lookup) || [];
        if (
          matches.length > 1 ||
          (item && matches.length && item !== matches[0])
        )
          throw new Error(
            context + " has an ambiguous product name. Use product_id.",
          );
        item = matches[0] || item;
      }
      if (!item)
        throw new Error(
          context +
            " references " +
            (ref ? '"' + ref + '"' : "a blank product") +
            " with no matching inventory record.",
        );
      const date = validDate(saleDate(cells), context);
      const label = labels.get(item.product_id) || {};
      if (
        saleCategory &&
        saleCategory(cells) &&
        (!label.categoryDate || date >= label.categoryDate)
      ) {
        label.category = saleCategory(cells);
        label.categoryDate = date;
      }
      if (
        saleName &&
        saleName(cells) &&
        (!label.nameDate || date >= label.nameDate)
      ) {
        label.name = saleName(cells);
        label.nameDate = date;
      }
      labels.set(item.product_id, label);
      const availabilityKey = JSON.stringify([keyOf(item.product_id), date]);
      return {
        date,
        product_id: item.product_id,
        quantity_sold: count(sold(cells), context + " quantity_sold"),
        promotion: salePromo
          ? flag(salePromo(cells), context + " promotion", true)
          : false,
        available:
          available && available(cells)
            ? flag(available(cells), context + " availability")
            : (datedAvailability.get(availabilityKey) ?? true),
      };
    });
    for (const item of inventory) {
      const label = labels.get(item.product_id);
      if (!stockName && label?.name) item.product = label.name;
      if (item.category === "Uncategorized" && label?.category)
        item.category = label.category;
    }
    const events = readTable(calendarText, "Calendar");
    const eventDate = events.column(dateHeaders, true);
    const eventName = events.column([
      "event",
      "event_name",
      "festival",
      "special_event",
      "event_type",
    ]);
    const eventPromo = events.column(promoHeaders),
      holiday = events.column([
        "holiday",
        "is_holiday",
        "holiday_flag",
        "holiday_name",
      ]);
    const dayMap = new Map();
    events.rows.forEach((cells, i) => {
      const context = "Calendar record " + (i + 2);
      const date = validDate(eventDate(cells), context);
      const day = dayMap.get(date) || {
        date,
        names: new Set(),
        promotion: false,
        holiday: false,
      };
      const event = eventName && eventName(cells);
      if (
        event &&
        ![
          "none",
          "normal",
          "regular",
          "n/a",
          "na",
          "no event",
          "0",
          "false",
        ].includes(event.toLowerCase())
      )
        day.names.add(event);
      const promoValue = eventPromo && eventPromo(cells),
        holidayValue = holiday && holiday(cells);
      const promoFlag = flag(promoValue, context + " promotion", true),
        holidayFlag = flag(holidayValue, context + " holiday", true);
      day.promotion ||= promoFlag;
      day.holiday ||= holidayFlag;
      dayMap.set(date, day);
    });
    const calendar = Array.from(
      dayMap.values(),
      ({ date, names, promotion, holiday }) => ({
        date,
        event: Array.from(names).join(" / "),
        promotion,
        holiday,
      }),
    );
    return { sales, inventory, calendar };
  }

  // Stock is the closing snapshot on 27 Nov. Eight weeks of daily observations
  // precede the Saturday plan. Each row represents one sellable pack or cup.
  const products = [
    ["mango", "Mango Juice", "Fruit juice", 18, 6, "juice-250ml", 21, 30],
    ["peach", "Peach Juice", "Fruit juice", 32, 5, "juice-250ml", 9, 10],
    ["apple", "Apple Juice", "Fruit juice", 18, 4, "juice-250ml", 12, 15],
    ["salted", "Sea Salt Chips", "Chips", 12, 5, "chips-40g", 16, 20],
    ["paprika", "Paprika Chips", "Chips", 30, 4, "chips-40g", 11, 13],
    ["water", "Spring Water", "Water", 40, 9, "", 31, 38],
    ["yogurt", "Strawberry Yogurt", "Yogurt", 7, 4, "yogurt-100g", 12, 15],
    ["vanilla", "Vanilla Yogurt", "Yogurt", 15, 3, "yogurt-100g", 9, 12],
    ["brownie", "Chocolate Brownie", "Bakery", 17, 3, "", 12, 15],
    ["sandwich", "Veggie Sandwich", "Sandwiches", 14, 3, "", 10, 12],
  ];
  const eventDays = {
    "2026-10-10": ["Campus festival", false, true],
    "2026-10-22": ["Canteen promotion", true, false],
    "2026-11-07": ["Campus festival", false, true],
    "2026-11-17": ["Canteen promotion", true, false],
  };
  function sample() {
    const inventory = products.map(
      ([
        product_id,
        product,
        category,
        current_stock,
        reorder_level,
        substitute_group,
      ]) => ({
        product_id,
        product,
        category,
        current_stock,
        reorder_level,
        substitute_group,
      }),
    );
    const sales = [],
      calendar = [];
    const start = Date.UTC(2026, 9, 3);
    for (let index = 0; index < 57; index++) {
      const day = new Date(start + index * 86400000);
      const date = day.toISOString().slice(0, 10),
        weekday = day.getUTCDay();
      const [event, promotion, holiday] = eventDays[date] || ["", false, false];
      calendar.push({ date, event, promotion, holiday });
      if (index === 56) break;
      products.forEach((product, p) => {
        const base = weekday === 6 ? product[7] : product[6];
        const variation = weekday === 6 ? 0 : ((index * 3 + p * 7) % 5) - 2;
        const sundayDip = weekday === 0 ? 3 : 0;
        const eventLift = holiday ? 1.2 : promotion ? 1.35 : 1;
        const quantity_sold = Math.max(
          0,
          Math.round((base + variation - sundayDip) * eventLift),
        );
        sales.push({
          date,
          product_id: product[0],
          quantity_sold,
          promotion,
          available: true,
        });
      });
    }
    return { sales, inventory, calendar };
  }

  const fields = {
    sales: ["date", "product_id", "quantity_sold", "promotion", "available"],
    inventory: [
      "product_id",
      "product",
      "category",
      "current_stock",
      "reorder_level",
      "substitute_group",
    ],
    calendar: ["date", "event", "promotion", "holiday"],
  };
  function sampleCSV(kind) {
    if (!Object.hasOwn(fields, kind))
      throw new Error("Choose sales, inventory, or calendar.");
    const columns = fields[kind];
    function escape(value) {
      const text = String(value ?? "");
      return /[,"\r\n]/.test(text)
        ? '"' + text.replace(/"/g, '""') + '"'
        : text;
    }
    return (
      [
        columns.join(","),
        ...sample()[kind].map((row) =>
          columns.map((field) => escape(row[field])).join(","),
        ),
      ].join("\r\n") + "\r\n"
    );
  }
  globalThis.ShelfData = Object.freeze({ sample, parseFiles, sampleCSV });
})();
