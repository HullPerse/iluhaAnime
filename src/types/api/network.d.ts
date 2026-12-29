export type NetworkVerdict =
  | "ok"
  | "dns_failed"
  | "tcp_failed"
  | "tls_failed"
  | "http_status"
  | "anti_bot"
  | "proxy_failed"
  | "request_failed";

export type NetworkDiagnoseMethod = "GET" | "HEAD" | "POST";

export interface NetworkDiagnoseOpts {
  method?: NetworkDiagnoseMethod;
  body?: string;
  expectedStatus?: number[];
}

interface NetworkDnsAnswer {
  address: string;
  family: "ipv4" | "ipv6";
}

interface NetworkTcpProbe {
  address: string;
  family: "ipv4" | "ipv6";
  ok: boolean;
  latencyMs: number;
  error: string | null;
}

interface NetworkHttpsProbe {
  ok: boolean;
  status: number | null;
  httpVersion: string | null;
  remoteAddress: string | null;
  latencyMs: number;
  challenge: boolean;
  errorStage: string | null;
  error: string | null;
}

export interface NetworkProxyProbe {
  host: string;
  port: number;
  ok: boolean;
  latencyMs: number;
  error: string | null;
}

export interface NetworkDiagnosis {
  host: string;
  port: number;
  proxy: string | null;
  proxyRoute: NetworkProxyProbe | null;
  dns: NetworkDnsAnswer[];
  dnsError: string | null;
  tcp: NetworkTcpProbe[];
  ipv6Reachable: boolean | null;
  https: NetworkHttpsProbe;
  verdict: NetworkVerdict;
}
