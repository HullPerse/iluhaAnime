/// <reference types="vite/client" />

interface Window {
  __iluhaTransportStats?: () => import("@/types/core/transport").TransportStats[];
  __iluhaQueryClient?: import("@tanstack/react-query").QueryClient;
}
