export default function sumBy(arr, iteratee) {
  if (!Array.isArray(arr)) return 0;
  let total = 0;
  const fn = typeof iteratee === "function" ? iteratee : (item) => item?.[iteratee];
  for (const item of arr) {
    const v = fn(item);
    if (typeof v === "number") total += v;
  }
  return total;
}
