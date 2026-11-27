(() => {
  "use strict";

  const guide =
    "I can help with refill quantities, tomorrow’s demand, stock on hand, and shopper switches. Try asking which products need a refill.";
  const words = (value) =>
    String(value ?? "")
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[’']/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim()
      .split(/\s+/u)
      .filter(Boolean);
  const stem = (word) =>
    word
      .replace(/yoghurt/g, "yogurt")
      .replace(/ies$/, "y")
      .replace(/(?<!s)s$/, "");
  const phrase = (value) => words(value).map(stem).join(" ");
  const contains = (text, term) =>
    Boolean(term) && (" " + text + " ").includes(" " + term + " ");
  const units = (n) => n.toLocaleString("en") + (n === 1 ? " unit" : " units");
  const listed = (parts) =>
    new Intl.ListFormat("en", { style: "long", type: "conjunction" }).format(
      parts,
    );
  const commonTerms = [
    "a an about across actually after am and any are as ask at be because before between by can could did do does doing during each else enough far for from get getting give go going got had has have having hello help here hey hi how i if in into is it its ive just kind know let lets like look many may me might more most much my no nobody now of off okay on one ones only or other our out overall over per please put really say see so some still suppose sure take tell than thanks that the their them then there these they thing those this to together too try under understand up us use used using very want was we were what whatever whats when where which who whom why will with without wont would you your",
    "actual advise assuming back backup based best big biggest buy buying candidate carry case category check choose chosen could count current currently customer customers daily data day days decision demand direct down earlier estimate estimated event expect expected expecting explain extra fall falling fast fill first forecast forecasts forecasting future hand high higher highest history happens happen happening id immediate immediately increase increased info information insights instead inventory issue item items largest latest left less level levels likely list listing little local long low lower lowest make missing model name named necessary need needed needing needs new next normal number numbers option options order ordered ordering orders overstock overstocked pair pairs people pick place plan predicted prediction predictions predict predicting prepared priority priorities prioritize prioritise prioritized prioritised product products projected purchase purchases quantities quantity quick reason reasoning reasons receipt recommend recommendation recommendations recommended recommending record records reduce reduced refill refilling refills remain remaining replenishment replenish replenishing resupply restock restocking restocks rescue reserve right risk risky risks run running safety sale sales scenario scenarios second selected sell selling sells shelf shelves shortage shortages short shopper shoppers should show single sku skus sold some spare staff status stock stocked stocking stockout stockouts stocks store stores strategy suggest suggested suggestion supplies supplied supply surplus surpluses swap swaps switch switched switches switching substitute substitutes substitution substitutions alternative alternatives tomorrow tomorrows top topup total totals today todays unit units urgent urgently availability available physically ready replacement replacements",
  ];
  const neutralWords = new Set(commonTerms.flatMap(words).map(stem));

  function scopeFor(query, rows) {
    const text = phrase(query);
    const tokens = new Set(text.split(" "));
    const categories = [
      ...new Set(rows.map((r) => r.category).filter(Boolean)),
    ];
    const categoryTerms = new Set(
      categories.flatMap((c) => phrase(c).split(" ")),
    );
    const full = rows.filter(
      (r) =>
        contains(text, phrase(r.name)) ||
        (/\bsku\b/.test(query) && contains(text, phrase(r.id))),
    );
    const specific = full.filter(
      (r) =>
        !full.some(
          (other) =>
            other !== r &&
            phrase(other.name) !== phrase(r.name) &&
            contains(phrase(other.name), phrase(r.name)),
        ),
    );
    const categoryHits = categories.filter(
      (c) =>
        contains(text, phrase(c)) ||
        phrase(c)
          .split(" ")
          .some((t) => tokens.has(t) && !neutralWords.has(t)),
    );
    if (specific.length) {
      // A second named product may appear in a pair using just its short name.
      const others = rows.filter(
        (r) =>
          !full.includes(r) &&
          [r.name, r.id].some((v) =>
            phrase(v)
              .split(" ")
              .some(
                (t) =>
                  tokens.has(t) &&
                  !categoryTerms.has(t) &&
                  !neutralWords.has(t) &&
                  !specific.some((known) =>
                    phrase(known.name).split(" ").includes(t),
                  ),
              ),
          ),
      );
      return { rows: [...specific, ...others], kind: "product" };
    }
    const partial = rows.filter((r) =>
      [r.name, r.id].some((v) =>
        phrase(v)
          .split(" ")
          .some(
            (t) =>
              tokens.has(t) && !categoryTerms.has(t) && !neutralWords.has(t),
          ),
      ),
    );
    if (partial.length) return { rows: partial, kind: "product" };
    if (categoryHits.length)
      return {
        rows: rows.filter((r) => categoryHits.includes(r.category)),
        kind: "category",
        name: listed(categoryHits),
      };
    return { rows, kind: "store" };
  }

  const smallNumbers =
    "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
      " ",
    );
  const tens = "twenty thirty forty fifty sixty seventy eighty ninety".split(
    " ",
  );
  function switchCount(q) {
    if (/\b(no one|no shoppers?|no customers?|nobody|none)\b/.test(q)) return 0;
    const patterns = [
      /\b(?:if|assuming|suppose|say|try) (?:only |just )?([\w -]+?) (?:more )?(?:shoppers?|customers?|people|units?|switch(?:ed|es)?|swap)/,
      /\b(?:switch(?:ed|ing)?|swap(?:ping)?|move|redirect) (?:only |just )?([\w -]+?)(?: (?:shoppers?|customers?|people|units?|from|to)|$)/,
      /\b(\d+|[a-z]+(?: [a-z]+)?) (?:shoppers?|customers?|people) (?:are |were |would |will |might )?(?:switch|swap)/,
    ];
    for (const pattern of patterns) {
      const expression = q.match(pattern)?.[1]?.trim();
      if (!expression) continue;
      if (/^\d+$/.test(expression)) return Number(expression);
      const parts = expression.split(/[ -]+/);
      if (parts.length === 1 && smallNumbers.includes(parts[0]))
        return smallNumbers.indexOf(parts[0]);
      if (tens.includes(parts[0]) && parts.length <= 2) {
        const rest = parts.length === 1 ? 0 : smallNumbers.indexOf(parts[1]);
        if (rest >= 0 && rest < 10)
          return (tens.indexOf(parts[0]) + 2) * 10 + rest;
      }
    }
    return null;
  }

  function switchAnswer(q, scope, analysis, scenario) {
    const rows = analysis.rows;
    const selected = analysis.pairs.find(
      (p) => p.sourceId === scenario?.sourceId && p.subId === scenario?.subId,
    );
    const requested = new Set(scope.rows.map((r) => r.id));
    let pairs = analysis.pairs;
    if (scope.kind === "product")
      pairs = pairs.filter((p) =>
        [...requested].every((id) => p.sourceId === id || p.subId === id),
      );
    if (scope.kind === "category")
      pairs = pairs.filter(
        (p) => requested.has(p.sourceId) || requested.has(p.subId),
      );
    if (!pairs.length)
      return "There is no matching product with enough spare stock for that switch. Use the direct refill recommendation.";
    const pair = pairs.includes(selected) ? selected : pairs[0];
    const source = rows.find((r) => r.id === pair.sourceId);
    const donor = rows.find((r) => r.id === pair.subId);
    if (!source || !donor) return guide;
    const current =
      pair === selected
        ? Math.min(
            pair.maxSwitch,
            Math.max(0, Math.floor(scenario.switches) || 0),
          )
        : 0;
    const requestedCount = switchCount(q);
    const switches = Math.min(requestedCount ?? current, pair.maxSwitch);
    const summary =
      "Up to " +
      units(pair.maxSwitch) +
      " of " +
      source.name +
      " demand could shift to " +
      donor.name +
      ".";
    const limit =
      requestedCount > pair.maxSwitch
        ? "That exceeds the available switch limit. "
        : "";
    const condition =
      switches === 0
        ? "With no switches"
        : "If " +
          switches +
          (switches === 1 ? " shopper switches" : " shoppers switch");
    return (
      limit +
      summary +
      " " +
      condition +
      ", order " +
      units(source.order - switches) +
      " of " +
      source.name +
      ". " +
      donor.name +
      " would have " +
      units(donor.surplus - switches) +
      " to spare after its reserve."
    );
  }

  function intent(q) {
    if (/\b(why|explain|reason|reasoning)\b/.test(q)) return "why";
    if (
      /\b(surplus|overstock(?:ed)?|excess|extra stock|spare|too much|over stocked)\b/.test(
        q,
      )
    )
      return "surplus";
    if (
      /\b(refill\w*|restock\w*|replenish\w*|resupply|prioriti[sz]\w*|reorder\w*|order\w*|buy|purchase|top up|run(?:ning)? (?:out|low)|at risk|stock ?outs?|shortages?|urgent\w*|highest priority|have enough|fill up|need(?:ed)?|should i stock)\b/.test(
        q,
      )
    )
      return "order";
    if (/\b(forecast\w*|demand|expect\w*|predict\w*|sell\w*|sales)\b/.test(q))
      return "demand";
    if (
      /\b(on hand|in stock|do (?:i|we|you) have|have (?:in|on|left)|left|on (?:the |our )?shel(?:f|ves)|available|stock level\w*|current stock|count|how many|how much)\b/.test(
        q,
      )
    )
      return "stock";
    return null;
  }

  function unavailable(row) {
    if (row.demand == null)
      return (
        "There is no usable sales history for " +
        row.name +
        " yet, so I cannot estimate its demand or order."
      );
    return (
      "The stock count is missing for " +
      row.name +
      ", so I cannot calculate its order."
    );
  }

  function single(row, kind) {
    if (kind === "stock")
      return row.stock == null
        ? "The stock count is missing for " + row.name + "."
        : (row.stock === 1 ? "There is " : "There are ") +
            units(row.stock) +
            " of " +
            row.name +
            " on hand.";
    if (kind === "demand")
      return row.demand == null
        ? unavailable(row)
        : "Tomorrow’s forecast for " +
            row.name +
            " is " +
            units(row.demand) +
            ". " +
            row.reason;
    if (row.order == null) return unavailable(row);
    if (kind === "surplus")
      return row.surplus > 0
        ? row.name +
            " has " +
            units(row.surplus) +
            " to spare after covering its forecast and reserve."
        : row.name +
            " has no spare stock after covering its forecast and reserve.";
    const decision =
      row.order > 0
        ? "Order " + units(row.order) + " of " + row.name + "."
        : "No refill is needed for " + row.name + ".";
    return (
      decision +
      " Tomorrow’s forecast is " +
      units(row.demand) +
      ", and " +
      units(row.stock) +
      (row.stock === 1 ? " is on hand." : " are on hand.") +
      (kind === "why" ? " " + row.reason : "")
    );
  }

  function group(scope, kind) {
    const rows = scope.rows;
    const area =
      scope.kind === "category" ? " for " + scope.name : " across the store";
    if (kind === "demand" || kind === "stock") {
      const field = kind === "stock" ? "stock" : "demand";
      const known = rows.filter((r) => r[field] != null);
      if (!known.length)
        return (
          "There is no " +
          (kind === "stock" ? "stock count" : "usable demand forecast") +
          area +
          "."
        );
      const total = known.reduce((sum, row) => sum + row[field], 0);
      const caveat =
        known.length < rows.length
          ? " This total excludes products with missing data."
          : "";
      return (
        (kind === "stock" ? "Stock on hand" : "Tomorrow’s forecast") +
        area +
        " is " +
        units(total) +
        "." +
        caveat
      );
    }
    const field = kind === "surplus" ? "surplus" : "order";
    const known = rows.filter((r) => r.order != null);
    if (!known.length)
      return (
        "There is not enough sales or inventory data to calculate a recommendation" +
        area +
        "."
      );
    const sorted = known
      .filter((r) => r[field] > 0)
      .sort((a, b) => b[field] - a[field] || a.name.localeCompare(b.name));
    const caveat =
      known.length < rows.length ? " Some products still need data." : "";
    if (!sorted.length)
      return (
        (field === "order"
          ? "No products with a forecast need a refill"
          : "No products with a forecast have spare stock") +
        area +
        "." +
        caveat
      );
    const top = sorted.slice(0, 3).map((r) => r.name + ", " + units(r[field]));
    const total = sorted.reduce((sum, row) => sum + row[field], 0);
    return (
      sorted.length +
      (sorted.length === 1 ? " product" : " products") +
      area +
      (field === "order"
        ? sorted.length === 1
          ? " needs a refill"
          : " need a refill"
        : sorted.length === 1
          ? " has surplus stock"
          : " have surplus stock") +
      ", totaling " +
      units(total) +
      ". " +
      (sorted.length > 3 ? "The top three are " : "") +
      listed(top) +
      "." +
      caveat
    );
  }

  function answer(question, { analysis, scenario } = {}) {
    const q = words(question).join(" ");
    if (!q || /^(hi|hello|help|what can you do|help me)$/.test(q)) return guide;
    if (!analysis?.rows?.length)
      return "Load your sales and inventory data to ask about products and refill quantities.";
    if (
      /\b(next week|next month|yesterday|last (?:week|month|year)|revenue|profit|price|cost|weather|who won)\b/.test(
        q,
      )
    )
      return (
        "I can answer inventory questions for the next forecast day. " + guide
      );
    const scope = scopeFor(q, analysis.rows);
    const switching =
      /\b(substitut\w*|alternativ\w*|switch\w*|swap\w*|scenario|rescue pair\w*|instead)\b/.test(
        q,
      );
    const kind = intent(q);
    const subject =
      scope.kind === "store"
        ? []
        : scope.rows
            .flatMap((r) => [r.name, r.category, r.id])
            .flatMap(words)
            .map(stem);
    const vocabulary = new Set([...subject, ...smallNumbers, ...tens]);
    const unrecognized = words(q)
      .map(stem)
      .some(
        (t) => !neutralWords.has(t) && !vocabulary.has(t) && !/^\d+$/.test(t),
      );
    if (unrecognized)
      return "I couldn’t match that question to this inventory. " + guide;
    if (switching) {
      if (/%|\bpercent(?:age)?\b|[-−]\s*\d|\b\d+\.\d+\b/i.test(question))
        return "Use a whole number of shoppers, starting at zero, for the switch scenario.";
      return switchAnswer(q, scope, analysis, scenario);
    }
    if (scope.kind === "product" && scope.rows.length > 1)
      return (
        "Which product do you mean? " +
        listed(scope.rows.slice(0, 4).map((r) => r.name)) +
        "?"
      );
    if (scope.kind === "product") return single(scope.rows[0], kind || "order");
    if (kind === "why") {
      const row = scope.rows
        .filter((r) => r.order > 0)
        .sort((a, b) => b.order - a.order)[0];
      return row ? single(row, "why") : group(scope, "order");
    }
    return kind ? group(scope, kind) : guide;
  }

  globalThis.ShelfVoiceAnswers = Object.freeze({ answer });
})();
