export type ProxyScheme = "socks5" | "socks5h" | "http" | "https";

export type ProxyTestState =
  | { kind: "idle" }
  | { kind: "testing" }
  | { kind: "ok"; message: string }
  | { kind: "fail"; message: string };
