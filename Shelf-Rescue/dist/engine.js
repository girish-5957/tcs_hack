(function () {
  "use strict";

  const DAY = 86400000;
  const flag = (value) =>
    value === true || value === 1 || /^(true|1|yes|y)$/i.test(String(value));
  const outOfStock = (value) =>
    value === false ||
    value === 0 ||
    /^(false|0|no|n|out.of.stock|unavailable)$/i.test(String(value));
  const key = (value) =>
    String(value ?? "")
      .trim()
      .toLowerCase();
  const dayNumber = (date) => Date.parse(date + "T00:00:00Z") / DAY;
  const isoDay = (number) => new Date(number * DAY).toISOString().slice(0, 10);
  const weekdayName = (number) =>
    [
      "Sunday",
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
    ][(number + 4) % 7];

  function parseDay(date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    const day = dayNumber(date);
    return Number.isFinite(day) && isoDay(day) === date ? day : null;
  }

  function median(values) {
    const sorted = values.slice().sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2
      ? sorted[mid]
      : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  function context(calendarRow = {}, productPromotion = false) {
    if (flag(calendarRow.promotion) || productPromotion) return "promotion";
    if (flag(calendarRow.holiday)) return "holiday";
    const event = key(calendarRow.event);
    return event &&
      !/^(none|n\/a|normal|regular|ordinary|weekday|weekend|regular day|normal day|regular weekday|regular weekend|no event|standard)$/.test(
        event,
      )
      ? event
      : "";
  }

  function prepare(data) {
    const calendar = new Map();
    for (const row of data.calendar || []) {
      const day = parseDay(row.date);
      if (day !== null) calendar.set(day, row);
    }
    const combined = new Map();
    let last = null;
    for (const row of data.sales || []) {
      const day = parseDay(row.date);
      if (day === null || !row.product_id) continue;
      const id = String(row.product_id);
      const units = Number(row.quantity_sold);
      if (
        row.quantity_sold == null ||
        row.quantity_sold === "" ||
        !Number.isFinite(units) ||
        units < 0
      )
        continue;
      last = last === null ? day : Math.max(last, day);
      if (!combined.has(id)) combined.set(id, new Map());
      const daily = combined.get(id);
      const point = daily.get(day) || {
        day,
        units: 0,
        available: true,
        promotion: false,
      };
      point.units += units;
      point.available =
        point.available && !outOfStock(row.available ?? row.stock_available);
      point.promotion = point.promotion || flag(row.promotion);
      daily.set(day, point);
    }
    const series = new Map();
    for (const [id, daily] of combined) {
      const points = [...daily.values()]
        .filter((point) => point.available)
        .sort((a, b) => a.day - b.day);
      for (const point of points)
        point.event = context(calendar.get(point.day), point.promotion);
      series.set(id, points);
    }
    return { calendar, series, last };
  }

  function forecast(history, day, targetEvent) {
    const recent = history.filter((point) => point.day < day).slice(-56);
    if (!recent.length)
      return {
        demand: null,
        confidence: "No history",
        reason: "No earlier in-stock sales are available for this item.",
      };
    const matching = recent.filter(
      (point) => (day - point.day) % 7 === 0 && point.event === targetEvent,
    );
    const ordinary = recent.filter((point) => !point.event);
    const ordinaryWeekdays = ordinary.filter(
      (point) => (day - point.day) % 7 === 0,
    );
    const label = weekdayName(day);
    let pool;
    let reason;
    if (matching.length >= 2) {
      pool = matching;
      reason =
        "Median of " +
        pool.length +
        " comparable " +
        label +
        " observations" +
        (targetEvent ? " with " + targetEvent : "") +
        ".";
    } else {
      pool = ordinaryWeekdays.length
        ? ordinaryWeekdays
        : ordinary.length
          ? ordinary.slice(-14)
          : recent.slice(-14);
      reason = ordinaryWeekdays.length
        ? "Based on " + pool.length + " ordinary " + label + " observations."
        : "Based on the median of " +
          pool.length +
          " recent in-stock observations.";
    }
    let estimate = median(pool.map((point) => point.units));
    if (targetEvent && matching.length < 2) {
      const ratios = [];
      for (const point of recent.filter(
        (point) => point.event === targetEvent,
      )) {
        const similar = ordinary.filter(
          (other) => (point.day - other.day) % 7 === 0,
        );
        if (similar.length < 2) continue;
        const base = median(similar.map((other) => other.units));
        if (base > 0) ratios.push(point.units / base);
      }
      if (ratios.length >= 2) {
        const multiplier = median(ratios);
        estimate *= multiplier;
        reason +=
          " On comparable " +
          targetEvent +
          " dates, sales were typically " +
          multiplier.toFixed(2) +
          "× the usual weekday level.";
      } else {
        reason +=
          " Too few comparable " +
          targetEvent +
          " dates for a reliable adjustment.";
      }
    }
    const confidence =
      matching.length >= 3 ? "Established pattern" : "Limited history";
    return { demand: Math.max(0, Math.round(estimate)), confidence, reason };
  }

  function matches(source, donor) {
    if (source.group || donor.group)
      return Boolean(source.group && source.group === donor.group);
    const category = key(source.category);
    const tooBroad = [
      "",
      "uncategorized",
      "unknown",
      "other",
      "general",
      "miscellaneous",
      "food",
      "grocery",
      "groceries",
    ];
    return !tooBroad.includes(category) && category === key(donor.category);
  }

  function analyze(data) {
    const { calendar, series, last } = prepare(data);
    const day = last === null ? null : last + 1;
    const rows = (data.inventory || []).map((item) => {
      const id = String(item.product_id);
      const available = Number(item.current_stock);
      const stock =
        item.current_stock == null ||
        item.current_stock === "" ||
        !Number.isFinite(available) ||
        available < 0
          ? null
          : available;
      const buffer = Math.max(0, Number(item.reorder_level) || 0);
      const estimate = forecast(
        series.get(id) || [],
        day,
        context(calendar.get(day)),
      );
      const known = estimate.demand !== null && stock !== null;
      const order = known
        ? Math.ceil(Math.max(0, estimate.demand - stock))
        : null;
      const surplus = known
        ? Math.floor(Math.max(0, stock - estimate.demand - buffer))
        : 0;
      const status = !known
        ? "unknown"
        : order > 0
          ? "risk"
          : surplus > 0
            ? "excess"
            : "balanced";
      const reason =
        stock === null
          ? estimate.reason + " Current stock is missing."
          : estimate.reason;
      return {
        id,
        name: item.product || id,
        category: item.category || "",
        group: key(item.substitute_group),
        stock,
        buffer,
        demand: estimate.demand,
        order,
        surplus,
        status,
        confidence: estimate.confidence,
        reason,
      };
    });
    const pairs = [];
    for (const source of rows.filter((row) => row.status === "risk")) {
      for (const donor of rows.filter((row) => row.status === "excess")) {
        if (!matches(source, donor)) continue;
        pairs.push({
          sourceId: source.id,
          subId: donor.id,
          maxSwitch: Math.min(source.order, donor.surplus),
          basis: source.group ? "group" : "category",
        });
      }
    }
    pairs.sort((a, b) => b.maxSwitch - a.maxSwitch);
    return { date: day === null ? null : isoDay(day), rows, pairs };
  }

  function replay(data) {
    const { calendar, series, last } = prepare(data);
    if (last === null) return null;
    const days = new Set();
    let observations = 0,
      error = 0,
      baselineError = 0;
    let unmet = 0,
      baselineUnmet = 0,
      ending = 0,
      baselineEnding = 0;
    for (const item of data.inventory || []) {
      const history = series.get(String(item.product_id)) || [];
      let stock = 0,
        baselineStock = 0;
      for (let index = 1; index < history.length; index++) {
        const actual = history[index];
        if (actual.day < last - 6) continue;
        const prior = history.slice(0, index);
        const predicted = forecast(
          prior,
          actual.day,
          context(calendar.get(actual.day)),
        ).demand;
        const lastWeek = prior.find((point) => point.day === actual.day - 7);
        const naive = (lastWeek || prior[prior.length - 1]).units;
        stock = Math.max(stock, predicted);
        baselineStock = Math.max(baselineStock, Math.ceil(naive));
        error += Math.abs(predicted - actual.units);
        baselineError += Math.abs(naive - actual.units);
        unmet += Math.max(0, actual.units - stock);
        baselineUnmet += Math.max(0, actual.units - baselineStock);
        stock = Math.max(0, stock - actual.units);
        baselineStock = Math.max(0, baselineStock - actual.units);
        days.add(actual.day);
        observations++;
      }
      ending += stock;
      baselineEnding += baselineStock;
    }
    if (!observations) return null;
    return {
      days: days.size,
      observations,
      mae: error / observations,
      baselineMae: baselineError / observations,
      unmet,
      baselineUnmet,
      ending,
      baselineEnding,
    };
  }

  globalThis.ShelfEngine = Object.freeze({ analyze, replay });
})();
