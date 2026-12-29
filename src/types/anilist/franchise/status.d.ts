export interface FranchiseStatusProps {
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  hasData: boolean;
  onRetry: () => void;
}
