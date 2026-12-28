/** Checks for a primitive string. */
export const isString = (value: unknown) => typeof value === "string";

/** Checks for any primitive number, including NaN and infinities. */
export const isNumber = (value: unknown) => typeof value === "number";

/** Checks for either primitive boolean value. */
export const isBoolean = (value: unknown) => typeof value === "boolean";

/** Checks for values with the function typeof tag, including class constructors. */
export const isFunction = (value: unknown) => typeof value === "function";

/** Checks specifically for null. */
export const isNull = (value: unknown) => value === null;

/** Checks specifically for undefined. */
export const isUndefined = (value: unknown) => value === undefined;

/** Checks for null or undefined. */
export const isNullish = (value: unknown) => value === null || value === undefined;

/** Excludes null and undefined while preserving all other values and their types. */
export const isNonNullish = <T>(value: T): value is NonNullable<T> => !isNullish(value);

/** Checks for non-null objects, including arrays and class instances, excluding functions. */
export const isObject = (value: unknown) => value !== null && typeof value === "object";

/** Checks for an array and exposes its unvalidated elements as readonly unknown values. */
export const isArray = (value: unknown): value is readonly unknown[] => Array.isArray(value);

/** Checks for an array whose elements all satisfy the guard. */
export function isArrayOf(
  value: unknown,
  guard: (item: unknown) => boolean,
): value is readonly unknown[] {
  return isArray(value) && value.every(guard);
}

/** Checks for an own string key of the object. */
export function isKeyOf<T extends object>(value: unknown, object: T): value is keyof T & string {
  return isString(value) && Object.hasOwn(object, value);
}

/** Checks for a value strictly equal to one of the supplied values. */
export function isOneOf<T>(value: unknown, values: Iterable<T>): value is T {
  for (const item of values) {
    if (item === value) return true;
  }

  return false;
}

/** Narrows a value using the native instanceof operator and the supplied constructor. */
export function isInstanceOf<T extends object>(
  value: unknown,
  constructor: abstract new (...args: never[]) => T,
): value is T {
  return value instanceof constructor;
}

/** Checks for an Error instance, including subclasses. */
export const isError = (value: unknown) => isInstanceOf(value, Error);

/** Checks for a finite primitive number without narrowing the false branch. */
export const isFiniteNumber = (value: unknown): value is number => Number.isFinite(value);

/** Checks for the numeric NaN value without coercion. */
export const isNaN = (value: unknown): value is number => Number.isNaN(value);

/** Checks for an integer number, including integers outside the safe range. */
export const isInteger = (value: unknown): value is number => Number.isInteger(value);

/** Checks for an integer within JavaScript's safe integer range. */
export const isSafeInteger = (value: unknown): value is number => Number.isSafeInteger(value);

/** Checks for a safe integer strictly greater than zero. */
export const isSafePositiveInteger = (value: unknown): value is number =>
  isNumber(value) && isSafeInteger(value) && value > 0;

/** Checks for an integer between the inclusive bounds without coercion. */
export const isIntegerInRange = (value: unknown, min: number, max: number): value is number =>
  isNumber(value) && isInteger(value) && value >= min && value <= max;

/**
 * Reads an own or inherited property once and returns it if the guard accepts it.
 * @param value Candidate object.
 * @param key Own or inherited property to inspect.
 * @param guard Validator for the property's runtime value.
 * @returns The accepted value, or undefined when absent or rejected.
 * @throws Exceptions from property access or the guard propagate.
 */
export function readProperty<T>(
  value: unknown,
  key: PropertyKey,
  guard: (property: unknown) => property is T,
): T | undefined {
  if (!isObject(value) || !(key in value)) return undefined;
  const property: unknown = Reflect.get(value, key);

  return guard(property) ? property : undefined;
}
