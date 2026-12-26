import { SorterError, type SorterResult } from "./types";

/** Jobs in a row whose answers can't be read before it stops: the AI's format has probably changed. */
const MAX_BAD_IN_A_ROW = 3;

/**
 * Works through the jobs in batches. What was done is always kept. A problem with one job doesn't
 * stop the rest: a batch that holds it is cut in half until only that job is left out.
 */
export async function inBatches<J extends { id: string }, T>(
  jobs: J[],
  size: number,
  run: (batch: J[]) => Promise<Map<string, T | SorterError>>
): Promise<SorterResult<T>> {
  const result: SorterResult<T> = { done: new Map(), failed: new Map(), stopped: null };
  const queue: J[][] = [];
  for (let i = 0; i < jobs.length; i += size) queue.push(jobs.slice(i, i + size));

  let badInARow = 0;
  while (queue.length > 0) {
    const batch = queue.shift()!;
    let answers: Map<string, T | SorterError>;
    try {
      answers = await run(batch);
    } catch (err) {
      const error = err instanceof SorterError ? err : new SorterError("unavailable", (err as Error)?.message || String(err));
      if (!error.onlyThisJob) return { ...result, stopped: error };
      if (error.kind === "bad_answer" && batch.length === 1 && ++badInARow >= MAX_BAD_IN_A_ROW) {
        return { ...result, stopped: new SorterError("unavailable", `The answers can't be read: ${error.message}`) };
      }
      if (batch.length === 1) result.failed.set(batch[0].id, error);
      else {
        const half = Math.ceil(batch.length / 2);
        queue.unshift(batch.slice(0, half), batch.slice(half));
      }
      continue;
    }
    badInARow = 0;
    for (const { id } of batch) {
      const answer = answers.get(id) ?? new SorterError("bad_answer", "The AI left this job out.");
      if (answer instanceof SorterError) result.failed.set(id, answer);
      else result.done.set(id, answer);
    }
  }
  return result;
}
