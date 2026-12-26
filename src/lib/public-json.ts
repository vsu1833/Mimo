import { postJson } from "./own-api";
import { BusyError } from "./suggester";

/** Wikimedia answers pages on other sites only when they say so. */
const NEEDS_ORIGIN = /\.(wikipedia|wikibooks|wikidata)\.org$/;

/**
 * Reads JSON from a public service straight from the browser, so everyone has
 * their own allowance there instead of sharing our server's. Nothing says who
 * is asking: no cookies, and not which page it's for.
 */
export function publicJson(signal: AbortSignal) {
  return async <T>(url: string, timeoutMs = 10_000): Promise<T> => {
    const target = new URL(url);
    if (NEEDS_ORIGIN.test(target.hostname)) target.searchParams.set("origin", "*");
    const response = await fetch(target, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
    });
    if (response.status === 429 || response.status === 503) throw new BusyError(target.hostname);
    if (!response.ok) throw new Error(`HTTP ${response.status} from ${target.hostname}`);
    return (await response.json()) as T;
  };
}

/** Worth another try from our server: blocked, unreachable, too slow or asked too often here. */
const worthAskingServer = (error: unknown) =>
  navigator.onLine !== false &&
  (error instanceof TypeError ||
    error instanceof BusyError ||
    (error instanceof DOMException && error.name === "TimeoutError"));

/** Most answer within half a second. By now our server may get an answer sooner. */
const PATIENCE_MS = 1500;
/** One that didn't answer lately isn't waited for much longer than between two letters. */
const SHORT_MS = 800;
const LATELY_MS = 2 * 60_000;
/** Services that gave this browser no answer, and until when that's remembered. */
const silent = new Map<string, number>();

/**
 * Asks a service directly. If this browser can't, or gets no answer for a
 * while, our server asks as well, and the first answer counts.
 */
export async function directOrServer<T, R>({
  service,
  signal,
  direct,
  path,
  body,
  pick,
}: {
  /** What's asked, to remember whether it answers. */
  service: string;
  signal: AbortSignal;
  direct: () => Promise<T>;
  /** Where our server does the same, with this. */
  path: string;
  body: unknown;
  pick: (answer: R) => T;
}): Promise<T> {
  let askServer = () => {};
  let dontAsk: (why: unknown) => void = () => {};
  const turn = new Promise<void>((resolve, reject) => {
    askServer = resolve;
    dontAsk = reject;
  });
  const giveUp = () => {
    silent.set(service, Date.now() + LATELY_MS);
    askServer();
  };
  const timer = setTimeout(
    giveUp,
    (silent.get(service) ?? 0) > Date.now() ? SHORT_MS : PATIENCE_MS,
  );
  const own = direct().then(
    (answer) => {
      silent.delete(service);
      return answer;
    },
    (error: unknown) => {
      if (signal.aborted || !worthAskingServer(error)) dontAsk(error);
      else giveUp();
      throw error;
    },
  );
  const ours = turn.then(async () => pick(await postJson<R>(path, body, signal)));
  try {
    return await Promise.any([own, ours]);
  } catch (error) {
    // Neither answered; why the service itself didn't is what matters.
    throw error instanceof AggregateError ? error.errors[0] : error;
  } finally {
    clearTimeout(timer);
  }
}
