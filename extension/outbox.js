import { keyOf, save, whoIsSignedIn } from "./save.js";
import { notify } from "./tell.js";

/**
 * What was pressed and hasn't reached Mimi yet. "Saved" is said right away, not
 * when Mimi has answered, so nothing may get lost in between: it's kept on this
 * computer until Mimi has it. When Mimi was slow, stopped or out of reach, it's
 * sent again by itself, also after the browser was closed.
 *
 * @typedef {object} Pressed
 * @property {import("./save.js").What} what
 * @property {string | null} account Who was signed in, if that was known. It's
 *   never saved for anyone else who signs in here later.
 *
 * @typedef {object} Waiting
 * @property {number} at When it was pressed.
 * @property {number} tries How often it didn't get there.
 * @property {number} troubles How often something went wrong in Mimi itself.
 * @property {"waits" | "sign-in" | null} told What they last heard about it.
 *
 * @typedef {Pressed & Waiting} Kept
 */

const ALARM = "outbox";
/** 30 days: then it's given up, for instance because they never signed in again. */
const KEEP = 30 * 24 * 60 * 60 * 1000;
/** After so many troubles it's what they saved, not Mimi having a bad day. */
const TROUBLES_MAX = 20;

const { local } = chrome.storage;

/** @param {Pressed} one */
const idOf = ({ what, account }) => `${account} ${keyOf(what)}`;
const others = (one) => (other) => idOf(other) !== idOf(one);

/** @returns {Promise<Kept[]>} */
async function kept() {
  const { outbox = [] } = await local.get("outbox");
  return outbox.filter(({ at }) => Date.now() - at < KEEP);
}

/** @returns {Promise<Kept>} As it's kept, or as it would be. */
async function find(one, list) {
  const start = { ...one, at: Date.now(), tries: 0, troubles: 0, told: null };
  return (list ?? (await kept())).find((other) => idOf(other) === idOf(one)) ?? start;
}

let turn = Promise.resolve(true);

/**
 * Changes the list, one change after the other so that none undoes another.
 * Says whether it worked: the disk can be full.
 */
function change(how) {
  turn = turn.then(async () => {
    try {
      const list = await how(await kept());
      await local.set({ outbox: list });
      await wakeFor(list);
      return true;
    } catch {
      return false;
    }
  });
  return turn;
}

/**
 * In half a minute, then later and later, up to an hour. Also when nothing went
 * wrong yet: the browser may stop the extension before Mimi answers.
 */
async function wakeFor(list) {
  if (!list.length) return chrome.alarms.clear(ALARM);
  const tries = Math.min(...list.map((one) => one.tries));
  const delayInMinutes = Math.min(2 ** Math.max(tries - 1, 0) / 2, 60);
  return chrome.alarms.create(ALARM, { delayInMinutes });
}

/** @param {Pressed} one */
export const keep = (one) =>
  change(async (list) => [...list.filter(others(one)), await find(one, list)]);

/** @param {Pressed} one */
export const forget = (one) => change((list) => list.filter(others(one)));

/** It goes to the end of the list, so that it can't keep the others from being sent. */
const missed = (one, told, trouble = false) =>
  change(async (list) => {
    const { tries, troubles, ...before } = await find(one, list);
    const now = {
      ...before,
      tries: tries + 1,
      troubles: troubles + (trouble ? 1 : 0),
      told: told ?? before.told,
    };
    return [...list.filter(others(one)), now];
  });

const stored = async () => (await local.get("account")).account;

/** Who's signed in to Mimi as far as the extension knows, or null. */
export const knownAccount = async () => (await stored()) ?? null;

/** @param {string | null | undefined} who Undefined: it has to be asked. */
export const remember = (who) =>
  (who === undefined ? local.remove("account") : local.set({ account: who })).catch(() => {});

/** Asks who's signed in unless that's known. A busy Mimi may need more than one try. */
export async function findOut() {
  for (let tries = 0; tries < 3 && (await stored()) === undefined; tries++) {
    const who = await whoIsSignedIn();
    if (who !== undefined) await remember(who);
  }
}

/** @type {Map<string, ReturnType<typeof send>>} */
const underWay = new Map();

/**
 * Sends what was just pressed. Pressing twice sends it once: the second press
 * gets the answer to the first.
 *
 * @param {Pressed} one
 */
export function deliver(one) {
  const id = idOf(one);
  const first = underWay.get(id);
  if (first) return first;
  const answer = send(one).finally(() => underWay.delete(id));
  underWay.set(id, answer);
  return answer;
}

/**
 * It's kept until Mimi has it or refuses it. What to do when they aren't signed
 * in is up to whoever sends it. `news` is whether they should hear that it was
 * missed.
 *
 * @param {Pressed} one
 * @param {string | null} [owner]
 * @returns {Promise<import("./save.js").Outcome & { news?: boolean }>}
 */
async function send(one, owner) {
  const outcome = await save(one.what, owner);
  const { state, why } = outcome;
  if (outcome.account !== undefined) await remember(outcome.account);
  if (state === "saved" || state === "existing" || state === "refused") await forget(one);
  if (state !== "missed") return outcome;

  const { tries, troubles } = await find(one);
  const trouble = why === "trouble";
  if (trouble && troubles + 1 >= TROUBLES_MAX) {
    await forget(one);
    return { state: "refused", message: "Not saved. Something keeps going wrong in Mimi." };
  }
  // Someone who was told it's saved needn't hear that Mimi was slow once.
  const news = one.account === null || why !== "slow" || tries > 0;
  const stays = await missed(one, news ? "waits" : null, trouble);
  if (!stays) return { state: "refused", message: "Not saved. Mimi isn't answering." };
  return { ...outcome, news };
}

let sending = null;

/** Sends everything that's still here. */
export function retry() {
  sending ??= sendAll().finally(() => {
    sending = null;
  });
  return sending;
}

async function sendAll() {
  const who = await knownAccount();
  // Someone else's waits until they're back.
  const list = (await kept()).filter(({ account }) => !who || !account || account === who);
  // They hear once that something waits, however much it is.
  const heard = new Set(list.map(({ told }) => told).filter(Boolean));
  let arrived = 0;
  for (const one of list) {
    // Just pressed: that answers for itself.
    if (underWay.has(idOf(one))) continue;
    const { state, message, why, news } = await send(one, one.account);
    if (state === "signed-out") {
      // Not the moment to open a page: they may be doing something else.
      if (!heard.has("sign-in")) notify("Sign in to Mimi to finish saving.");
      await missed(one, "sign-in");
      break;
    }
    // Someone else is signed in by now: not a word about it to them.
    if (state === "not-theirs") await missed(one, null);
    if (state === "refused" || (news && !heard.size)) notify(message);
    if (news) heard.add("waits");
    // The others wouldn't get there either.
    if (state === "missed" && why !== "trouble") break;
    if (one.told && (state === "saved" || state === "existing")) arrived++;
  }
  if (arrived) notify(arrived === 1 ? "Saved to Mimi" : `Saved ${arrived} things to Mimi`);
}
