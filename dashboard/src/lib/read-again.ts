import { errorStatus } from "./api";

const WAITS_MS = [1_000, 4_000];

/**
 * A read that is tried again after a short wait when it fails, for data the
 * page asks for only once. An answer that won't change (not signed in, not
 * allowed, not there) isn't asked for again.
 */
export async function readAgain<T>(read: () => Promise<T>): Promise<T> {
  for (const wait of WAITS_MS) {
    try {
      return await read();
    } catch (e) {
      const status = errorStatus(e);
      if (status !== undefined && status < 500 && status !== 408 && status !== 429) throw e;
    }
    await new Promise((r) => setTimeout(r, wait));
  }
  return read();
}
