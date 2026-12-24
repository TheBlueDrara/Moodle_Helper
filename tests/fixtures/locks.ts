/** happy-dom has no `navigator.locks`: one change at a time, like the browser. */
export function stubLocks() {
  let queue: Promise<unknown> = Promise.resolve();
  const request = (_: string, run: () => unknown) => {
    const result = queue.then(run);
    queue = result.catch(() => {});
    return result;
  };
  Object.defineProperty(navigator, 'locks', { configurable: true, value: { request } });
}
