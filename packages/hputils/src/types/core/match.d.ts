import type { DEFAULT } from "../../match/default.ts";

export type Handler<Args extends unknown[] = never[], Result = unknown> = (
  this: void,
  ...args: Args
) => Result;

type FiniteKey<Key> = Key extends PropertyKey
  ? {} extends Record<Key, never>
    ? never
    : Key extends typeof DEFAULT
      ? never
      : Key
  : never;

type DeclaredKeys<Cases> = keyof { [Key in keyof Cases as FiniteKey<Key>]: Cases[Key] };

export type Coverage<Key> = [Key] extends [FiniteKey<Key>] ? unknown : never;

type DiscriminantCoverage<Key> =
  Extract<`${Extract<Key, number>}`, Extract<Key, string>> extends never ? Coverage<Key> : never;

type Candidates<Branch extends Handler, All extends Handler = Branch> =
  Branch extends Handler<infer Args>
    ? Exclude<All, Handler<Args>> extends never
      ? Args
      : never
    : never;

export type InferredArgs<Branch extends Handler> = Candidates<Branch>;

type DispatchCases<Cases, Args extends unknown[], Result> = {
  [Key in keyof Cases]-?: Handler<Args, Result>;
} & { [DEFAULT]?: never };

export interface DispatchBuilder<Args extends unknown[], Result, Expected extends PropertyKey> {
  /**
   * Registers the handlers and contextually types their parameters.
   * @param cases Own enumerable handlers keyed by the dispatch input.
   * @returns A builder that can finalize the dispatch with a fallback or exhaustive coverage.
   */
  cases<const Cases>(
    cases: Cases & DispatchCases<Cases, Args, Result>,
  ): DispatchFinalizer<Args, Result, DeclaredKeys<Cases>, Expected>;
}

interface DispatchFinalizer<
  Args extends unknown[],
  Result,
  Keys extends PropertyKey,
  Expected extends PropertyKey,
> {
  /**
   * Finalizes dispatch with a handler for unregistered keys.
   * @param fallback Receives the same arguments as a registered handler.
   * @returns A reusable function that returns the selected handler's result.
   * @throws Case getters can throw during setup. The returned function propagates the handler's synchronous exception.
   */
  default(fallback: Handler<Args, Result>): (key: PropertyKey, ...args: Args) => Result;

  /**
   * Finalizes dispatch for a closed key union. Every expected key must have a handler.
   * @returns A reusable dispatch limited to the expected keys, or the registered keys if inferred.
   * @throws Case getters can throw during setup. The returned function throws RangeError for an unregistered key or propagates a handler exception.
   * @example
   * const run = createDispatch<[], string, "undo" | "redo">()
   *   .cases({ undo: () => "Undo", redo: () => "Redo" })
   *   .exhaustive();
   * run("redo");
   */
  exhaustive: [Exclude<Expected, Keys>] extends [never]
    ? Coverage<[Expected] extends [never] ? Keys : Expected> &
        (() => (key: [Expected] extends [never] ? Keys : Expected, ...args: Args) => Result)
    : never;
}

export interface MatchBuilder<Keys extends PropertyKey> {
  /**
   * Snapshots a value for every key of the declared union.
   * @param cases Own enumerable values, including explicit undefined where needed.
   * @returns A reusable lookup restricted to the declared keys.
   * @throws Case getters can throw during setup. The returned lookup throws RangeError for an unregistered key.
   * @example
   * const label = createMatch<"open" | "closed">().exhaustive({ open: "Open", closed: "Closed" });
   * label("open"); // "Open"
   */
  exhaustive<const Cases extends Record<Keys, unknown>>(
    cases: Cases & Coverage<Keys> & { [DEFAULT]?: never },
  ): (key: Keys) => Cases[Keys];
}

type Variant<Value, Field extends PropertyKey, Key extends PropertyKey> = Field extends PropertyKey
  ? Value extends Record<Field, PropertyKey>
    ? Extract<Key, Value[Field]> extends never
      ? never
      : Value & Record<Field, Key>
    : never
  : never;

export interface MatchByBuilder<Value extends object, Args extends unknown[]> {
  /**
   * Builds exhaustive dispatch on a discriminant. Each handler receives its narrowed variant.
   * @param field Discriminant shared by every variant.
   * @param cases Handlers keyed by each possible discriminant value.
   * @returns A function that accepts the whole union value followed by any shared arguments.
   * @throws Case getters can throw during setup. The returned function throws RangeError for an unregistered discriminant or propagates a handler exception.
   */
  <
    Field extends keyof Value,
    const Cases extends {
      [Key in Value[Field] & PropertyKey]: Handler<[Variant<Value, Field, Key>, ...Args]>;
    },
  >(
    field: Field &
      ([Value] extends [Record<Field, PropertyKey>] ? DiscriminantCoverage<Value[Field]> : never),
    cases: Cases & { [DEFAULT]?: never },
  ): (value: Value, ...args: Args) => ReturnType<Cases[Value[Field] & PropertyKey]>;
}
