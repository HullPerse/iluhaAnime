export const themes: readonly ["light", "dark", "graphite", "sepia"] = [
  "light",
  "dark",
  "graphite",
  "sepia",
];

export const backgrounds: readonly [
  "black",
  "charcoal",
  "white",
  "sepia",
  "custom",
  "paper",
  "app",
  "page",
] = ["black", "charcoal", "white", "sepia", "custom", "paper", "app", "page"];

export const fonts: readonly ["serif", "sans", "verdana", "arial", "times"] = [
  "serif",
  "sans",
  "verdana",
  "arial",
  "times",
];

export const novelPage = {
  light: { color: "#000", backgroundColor: "#fff", colorScheme: "light" },
  dark: { color: "#fff", backgroundColor: "#000", colorScheme: "dark" },
  graphite: { color: "#ddd", backgroundColor: "#141414", colorScheme: "dark" },
  sepia: { color: "#372a19", backgroundColor: "#f6ead1", colorScheme: "light" },
};

export const novelFonts = {
  serif: 'Georgia, "Times New Roman", serif',
  sans: '"Segoe UI", Arial, sans-serif',
  verdana: 'Verdana, "Segoe UI", sans-serif',
  arial: "Arial, sans-serif",
  times: '"Times New Roman", Georgia, serif',
};
