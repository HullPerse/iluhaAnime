(function initTheme() {
  const FALLBACK_FONTS = '"MS Sans Serif", "Microsoft Sans Serif", "Segoe UI", system-ui';
  const WINDOW_EFFECTS = ["none", "acrylic", "mica", "tabbed"];
  const RETRO_STYLES = ["classic", "soft", "high-contrast"];
  const UI_DENSITIES = ["comfortable", "compact"];

  const root = document.documentElement;

  function setVar(name, value) {
    if (typeof value === "string" && value.length > 0) {
      root.style.setProperty(name, value, "important");
    }
  }

  function setColor(name, value) {
    if (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)) {
      root.style.setProperty(name, value, "important");
    }
  }

  function stored(key) {
    const data = localStorage.getItem(key);

    if (!data) return null;

    return data;
  }

  function safeJsonParse(raw) {
    let index = 0;

    function skipWhitespace() {
      while (index < raw.length && " \t\n\r".includes(raw[index])) index += 1;
    }

    function parseString() {
      if (raw[index] !== '"') return undefined;
      index += 1;
      let out = "";

      while (index < raw.length) {
        const ch = raw[index];

        if (ch === '"') {
          index += 1;

          return out;
        }

        if (ch === "\\") {
          index += 1;
          const esc = raw[index];
          const escapes = {
            '"': '"',
            "\\": "\\",
            "/": "/",
            b: "\b",
            f: "\f",
            n: "\n",
            r: "\r",
            t: "\t",
          };

          if (Object.hasOwn(escapes, esc)) {
            out += escapes[esc];
            index += 1;
            continue;
          }

          if (esc === "u") {
            const hex = raw.slice(index + 1, index + 5);

            if (!/^[0-9a-fA-F]{4}$/.test(hex)) return undefined;
            out += String.fromCharCode(Number.parseInt(hex, 16));
            index += 5;
            continue;
          }

          return undefined;
        }

        if (raw.charCodeAt(index) < 32) return undefined;
        out += ch;
        index += 1;
      }

      return undefined;
    }

    function parseNumber() {
      const match = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(raw.slice(index));

      if (!match) return undefined;
      index += match[0].length;

      return Number(match[0]);
    }

    function parseArray(depth) {
      index += 1;
      skipWhitespace();
      const out = [];

      if (raw[index] === "]") {
        index += 1;

        return out;
      }

      while (true) {
        const value = parseValue(depth + 1);

        if (value === undefined) return undefined;
        out.push(value);
        skipWhitespace();

        if (raw[index] === ",") {
          index += 1;
          continue;
        }

        if (raw[index] === "]") {
          index += 1;

          return out;
        }

        return undefined;
      }
    }

    function parseObject(depth) {
      index += 1;
      skipWhitespace();
      const out = {};

      if (raw[index] === "}") {
        index += 1;

        return out;
      }

      while (true) {
        skipWhitespace();
        const key = parseString();

        if (typeof key !== "string") return undefined;
        skipWhitespace();

        if (raw[index] !== ":") return undefined;
        index += 1;
        const value = parseValue(depth + 1);

        if (value === undefined) return undefined;
        out[key] = value;
        skipWhitespace();

        if (raw[index] === ",") {
          index += 1;
          continue;
        }

        if (raw[index] === "}") {
          index += 1;

          return out;
        }

        return undefined;
      }
    }

    function parseValue(depth) {
      if (depth > 64) return undefined;
      skipWhitespace();
      const ch = raw[index];

      if (ch === '"') return parseString();

      if (ch === "{") return parseObject(depth);

      if (ch === "[") return parseArray(depth);

      for (const [literal, value] of [
        ["true", true],
        ["false", false],
        ["null", null],
      ]) {
        if (raw.startsWith(literal, index)) {
          index += literal.length;

          return value;
        }
      }

      return parseNumber();
    }

    const value = parseValue(0);
    skipWhitespace();

    if (index !== raw.length) return null;

    return value === undefined ? null : value;
  }

  function readJson(key) {
    const raw = stored(key);

    if (!raw) return null;

    return safeJsonParse(raw);
  }

  function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  function oneOf(value, allowed) {
    return typeof value === "string" && allowed.includes(value);
  }

  function readStoredSettings() {
    const envelope = readJson("iluha.v1.settings");

    if (isRecord(envelope) && isRecord(envelope.data)) return envelope.data;
    const legacy = readJson("settings");

    if (!isRecord(legacy)) return null;

    return isRecord(legacy.state) ? legacy.state : legacy;
  }

  function applyVisualSettings(settings) {
    if (!isRecord(settings)) return "";

    if (oneOf(settings.windowEffect, WINDOW_EFFECTS)) {
      root.dataset.windowEffect = settings.windowEffect;
    }

    const condition =
      typeof settings.windowTintOpacity === "number" && Number.isFinite(settings.windowTintOpacity);

    if (condition) {
      const tint = Math.max(0, Math.min(1, settings.windowTintOpacity));
      setVar("--ui-window-opacity", `${Math.round(tint * 100)}%`);
    }

    if (oneOf(settings.retroStyle, RETRO_STYLES)) {
      root.dataset.retroStyle = settings.retroStyle;
    }

    if (oneOf(settings.uiDensity, UI_DENSITIES)) {
      root.dataset.uiDensity = settings.uiDensity;
    }

    if (typeof settings.yorhaScanlinesEnabled === "boolean") {
      root.dataset.yorhaScanlines = settings.yorhaScanlinesEnabled ? "on" : "off";
    }

    return typeof settings.appFont === "string" ? settings.appFont.trim() : "";
  }

  function applyAppFont(font) {
    if (typeof font !== "string" || font.trim().length === 0) return false;
    setVar("--font-family", `"${font.trim().replace(/"/g, '\\"')}", ${FALLBACK_FONTS}`);

    return true;
  }

  function applyPayloadV2(value) {
    const vars = value.vars;

    if (vars && typeof vars === "object") {
      for (const name of Object.keys(vars)) setVar(name, vars[name]);
    }

    const overrides = value.overrides;

    if (overrides && typeof overrides === "object") {
      for (const name of Object.keys(overrides)) setColor(name, overrides[name]);
    }

    const datasets = value.datasets;

    if (datasets && typeof datasets === "object") {
      for (const name of Object.keys(datasets)) {
        const entry = datasets[name];

        if (typeof entry === "string" && entry.length > 0 && root.dataset) {
          root.dataset[name] = entry;
        }
      }
    }
  }

  function applyPayloadV1(value) {
    setColor("--color-background", value.background);
    setColor("--color-primary", value.primary);
    setColor("--color-secondary", value.secondary);
    setColor("--color-text", value.text);
    setColor("--color-muted", value.muted);
    setColor("--color-autocomplete", value.autocomplete);
    setColor("--color-highlight", value.highlight);
    setColor("--color-destructive", value.destructive);
    setColor("--color-success", value.success);
    setColor("--color-link-hover", value.linkHover);
    setColor("--color-surface", value.surface);
    setColor("--color-field", value.field);
    setColor("--color-win-highlight", value.winHighlight);
    setColor("--color-win-shadow", value.winShadow);
    setColor("--color-title-text", value.titleText);

    const condition2 =
      typeof value.autocompleteOpacity === "number" && Number.isFinite(value.autocompleteOpacity);

    if (condition2) {
      setVar("--autocomplete-opacity", String(Math.max(0, Math.min(1, value.autocompleteOpacity))));
    }

    if (typeof value.windowAlpha === "string") setVar("--ui-window-alpha", value.windowAlpha);
  }

  function applyThemePayload(hasAppFont) {
    const value = readJson("themeVars");

    if (!isRecord(value)) return;

    if (value.schema === 2) applyPayloadV2(value);
    else applyPayloadV1(value);

    if (!hasAppFont) setVar("--font-family", value.fontFamily);

    const condition3 =
      typeof value.themeName === "string" && value.themeName.length > 0 && root.dataset;

    if (condition3) {
      root.dataset.theme = value.themeName;
    }
  }

  function applyThemeInit() {
    const settings = readStoredSettings();
    const settingsFont = applyVisualSettings(settings);
    const legacyFont = stored("appFont");
    const hasAppFont = applyAppFont(
      settingsFont.length > 0 ? settingsFont : (legacyFont || "").trim(),
    );
    applyThemePayload(hasAppFont);
  }

  window.themeInit = applyThemeInit;
  applyThemeInit();
})();
