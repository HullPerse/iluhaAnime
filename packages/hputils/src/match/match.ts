import type {
  DispatchBuilder,
  Handler,
  InferredArgs,
  MatchBuilder,
  MatchByBuilder,
} from "../types/core/match.d.ts";
import { DEFAULT } from "./default.ts";

export { DEFAULT };
export type { DispatchBuilder, MatchBuilder, MatchByBuilder } from "../types/core/match.d.ts";

function missingCase(key: PropertyKey): never {
  throw new RangeError(`No match for ${String(key)}`);
}

function prepareLookup<Value>(
  cases: Readonly<Record<PropertyKey, Value>>,
  otherwise?: (key: PropertyKey) => Value,
) {
  const table: Record<PropertyKey, Value> = Object.assign({ __proto__: null }, cases);
  const fallback = table[DEFAULT];
  const onMiss = otherwise ?? (Object.hasOwn(table, DEFAULT) ? () => fallback : missingCase);
  delete table[DEFAULT];

  return (key: PropertyKey): Value => {
    const value = table[key];
    if (value !== undefined || Object.hasOwn(table, key)) return value;

    return onMiss(key);
  };
}

function prepareDispatch<Args extends unknown[]>(
  cases: Readonly<Record<PropertyKey, Handler<Args>>>,
  otherwise?: (key: PropertyKey) => Handler<Args>,
) {
  const lookup = prepareLookup(cases, otherwise);

  return (key: PropertyKey, ...args: Args) => lookup(key)(...args);
}

/**
 * Snapshots an own enumerable case table and selects a value by property key.
 * Numeric keys follow JavaScript property semantics, so 404 and "404" select the same case.
 * @param cases Values and the required symbol-keyed fallback. Explicit undefined is a valid case.
 * @returns A reusable lookup that returns the selected value or the fallback on a miss.
 * @throws A case getter can throw while the table is copied.
 * @example
 * const message = createMatch({ 404: "Page not found", [DEFAULT]: "Could not load the page" });
 * message(403); // "Could not load the page"
 */
export function createMatch<const Cases extends { [DEFAULT]: unknown }>(
  cases: Cases,
): (key: PropertyKey) => Cases[keyof Cases];
/**
 * Starts an exhaustive value lookup with an explicit closed key union.
 * @returns A builder whose exhaustive method requires a value for every declared key.
 */
export function createMatch<Keys extends PropertyKey>(): MatchBuilder<Keys>;
export function createMatch(cases?: Readonly<Record<PropertyKey, unknown>>): unknown {
  if (cases === undefined) {
    return {
      exhaustive: (entries: Readonly<Record<PropertyKey, unknown>>) =>
        prepareLookup(entries, missingCase),
    };
  }

  return prepareLookup(cases);
}

/**
 * Snapshots an own enumerable handler table. Calls only the selected handler without a receiver.
 * Keys follow JavaScript property semantics, so numeric keys share their string spelling.
 * @param cases Handlers that share a compatible argument tuple, including the fallback.
 * @returns A dispatch that forwards arguments and preserves sync results and promises.
 * @throws Case getters can throw during setup. The selected handler's exception propagates on dispatch.
 * @example
 * const boundary = createDispatch({ Home: () => 0, End: (count: number) => count - 1, [DEFAULT]: () => null });
 * boundary("End", 10); // 9
 */
export function createDispatch<
  const Cases extends { [Key in keyof Cases]-?: Handler } & { [DEFAULT]: Handler },
>(
  cases: Cases & ([InferredArgs<Cases[keyof Cases]>] extends [never] ? never : unknown),
): (key: PropertyKey, ...args: InferredArgs<Cases[keyof Cases]>) => ReturnType<Cases[keyof Cases]>;
/**
 * Starts dispatch with explicitly typed shared arguments, result and optional exhaustive key union.
 * @returns A builder for contextual typing of complex handlers.
 * @example
 * const renderMenu = createDispatch<[label: string], ReactNode>()
 *   .cases({
 *     profile: (label) => <ProfileMenu label={label} />,
 *     find: (label) => (
 *       <>
 *         <MenuCounter />
 *         {label}
 *       </>
 *     ),
 *   })
 *   .default((label) => label);
 * renderMenu("find", "Find a lobby");
 */
export function createDispatch<
  Args extends unknown[],
  Result,
  Expected extends PropertyKey = never,
>(): DispatchBuilder<Args, Result, Expected>;
export function createDispatch(cases?: Readonly<Record<PropertyKey, Handler>>): unknown {
  if (cases !== undefined) return prepareDispatch(cases);

  return {
    cases: (entries: Readonly<Record<PropertyKey, Handler>>) => ({
      default: (fallback: Handler) => prepareDispatch(entries, () => fallback),
      exhaustive: () => prepareDispatch(entries, missingCase),
    }),
  };
}

/**
 * Starts exhaustive dispatch for a discriminated union with optional shared arguments.
 * @returns A factory that binds a discriminant field to handlers typed for each variant.
 * @example
 * type Command = { kind: "begin"; sample: Float64Array } | { kind: "end" };
 * const transfers = matchBy<Command>()("kind", {
 *   begin: ({ sample }) => [sample.buffer],
 *   end: () => [],
 * });
 * transfers({ kind: "begin", sample: new Float64Array(2) });
 */
export function matchBy<Value extends object, Args extends unknown[] = []>(): MatchByBuilder<
  Value,
  Args
>;
export function matchBy(): unknown {
  return (
    field: PropertyKey,
    cases: Readonly<Record<PropertyKey, Handler<[Record<PropertyKey, PropertyKey>, ...never[]]>>>,
  ) => {
    const lookup = prepareLookup(cases, missingCase);

    return (value: Record<PropertyKey, PropertyKey>, ...args: never[]) =>
      lookup(value[field])(value, ...args);
  };
}
