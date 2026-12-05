/** Recovery polls read state only; they never repeat an answer submission. */
export function pollDelay(attempt) {
  return Math.min(5000, 1000 * 2 ** Math.min(Math.max(0, attempt), 3));
}
