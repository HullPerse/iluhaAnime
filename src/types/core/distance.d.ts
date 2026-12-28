export type DistanceToken =
  | "lessThanXMinutes"
  | "xMinutes"
  | "aboutXHours"
  | "xDays"
  | "aboutXMonths"
  | "xMonths"
  | "aboutXYears"
  | "overXYears"
  | "almostXYears";

export interface RuScheme {
  one?: string;
  singularNominative: string;
  singularGenitive: string;
  pluralGenitive: string;
}

export interface RuToken {
  regular: RuScheme;
  past?: RuScheme;
  future?: RuScheme;
}

export interface DistanceResolution {
  token: DistanceToken;
  count: number;
}

export interface DistanceBucket {
  limit: number;
  resolve: (minutes: number) => DistanceResolution;
}
