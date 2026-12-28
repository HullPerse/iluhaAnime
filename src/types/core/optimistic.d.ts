import type { QueryKey } from "@tanstack/react-query";
import type {
  OptimisticControllerOptions,
  OptimisticMutationCache,
} from "@hullperse/hp_utils/optimistic";

export type OptimisticMutationOptions<Data extends object, Change extends object> = {
  queryKey: QueryKey;
  cache?: OptimisticMutationCache<Data>;
} & OptimisticControllerOptions<Data, Change>;
