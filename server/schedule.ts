// Each Stellar source account has its own sequence. Never start two writes
// with the same source in parallel. Urgent jobs jump ahead of queued jobs.
export function scheduler() {
  const queues = new Map<
    string,
    { urgent: (() => void)[]; normal: (() => void)[] }
  >();
  return function run<T>(
    key: string,
    fn: () => Promise<T>,
    urgent = false,
  ): Promise<T> {
    let queue = queues.get(key);
    const busy = !!queue;
    if (!queue) {
      queue = { urgent: [], normal: [] };
      queues.set(key, queue);
    }
    const current = queue;
    return new Promise<T>((resolve, reject) => {
      const job = () => {
        Promise.resolve()
          .then(fn)
          .then(resolve, reject)
          .finally(() => {
            const next = current.urgent.shift() ?? current.normal.shift();
            if (next) next();
            else queues.delete(key);
          });
      };
      if (!busy) job();
      else (urgent ? current.urgent : current.normal).push(job);
    });
  };
}
export const retrySeconds = (failures: number) =>
  Math.min(900, 5 * 2 ** Math.min(8, failures));
export function holdValid(hold: unknown, delivery: unknown) {
  return (
    typeof hold === "number" &&
    Number.isInteger(hold) &&
    hold >= 90 &&
    hold <= 2592000 &&
    typeof delivery === "boolean"
  );
}
