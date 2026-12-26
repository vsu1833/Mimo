/** A list in parts of at most `size`: a hundred ids is what fits well in a request's address. */
export function inBatches<T>(list: T[], size = 100): T[][] {
  return Array.from({ length: Math.ceil(list.length / size) }, (_, index) =>
    list.slice(index * size, (index + 1) * size),
  );
}
