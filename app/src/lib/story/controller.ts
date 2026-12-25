/**
 * The story controller: the only motion clock of the page.
 *
 *  - The page scrolls natively. The controller follows `scrollY` with one critically damped spring and takes
 *    everything that moves from that single eased position (track.ts): camera, time, light, the cross-fade between
 *    the engines, age numeral, opening title.
 *    A wheel step therefore becomes a glide, and a reversal turns round without a jerk. The loop stops when
 *    the spring has settled.
 *  - A card is at its reading position when its top is `scroll-margin-top` below the top of the screen. The
 *    same CSS value places native `#chapter-…` links, so jumps, links and the track agree.
 *  - Whoever scrolls sees the film run, however hard the wheel or the finger throws the page: the camera only runs
 *    faster. Jumps of up to six screens fly. Longer ones, and scrollbar drags, Home or End, cut through ink.
 *  - A source note makes the page longer, not the film: from where it was opened the film rests until the reader has
 *    scrolled as far as the note is long. `y` and the track count in film, `scrollY` in page (`filmOf`, `pageOf`).
 *  - A turned phone or a new window size makes the page longer or shorter: the reader keeps the place in the
 *    story, not the scroll position. A browser bar that folds changes neither the stage nor the cards.
 *  - The hash follows the chapter (`replaceState`), so the language links keep the place.
 */
import type { EngineStatus, SceneState, ViewPadding } from '../scene-api';
import type { CardArea } from '../terrain/labels';
import { createEngineManager, type EngineManager, type Health } from './engineManager';
import { coverOf, createCloseSlot, needOf, type CloseSlot, type Next, type RockState } from './closeSlot';
import { buildTrack, type Frame, type Place, type Track, type View } from './track';
import type { ClientChapter } from './types';

export interface StoryState {
  chapter: number;
  /** index of the card whose map state is shown, across the whole story */
  frame: Frame;
  /** the opening is still on screen: no rail, no key */
  opening: boolean;
  /** what the age numeral reads, Ma */
  shownMa: number;
  loading: boolean;
  /** the picture stands: finer tiles that come while it moves are nothing to wait for */
  resting: boolean;
  /** the close scene: not there yet, or live, or only its still picture */
  rock: RockState;
  attributions: string[];
  health: Health;
  /** the live map covers the opening's still picture */
  live: boolean;
  /** the ink curtain of a long jump */
  ink: boolean;
  /** "Back to the mountain" is possible */
  canReturn: boolean;
}

export interface StoryController {
  /** null in the still version of the page */
  engines: EngineManager | null;
  /** the same; for the still pictures (QA) */
  close: CloseSlot | null;
  subscribe(cb: (s: StoryState) => void): void;
  goToChapter(index: number): void;
  step(delta: number): void;
  /** what the film shows at this scroll position (QA) */
  sample(y: number): Frame;
  /** Jump to where the story is at this age; false when it does not reach it. */
  goToTime(ma: number): boolean;
  /** Return to where goToTime was called. */
  goBack(): void;
  setAgeMap(on: boolean): void;
  destroy(): void;
}

interface StartOptions {
  chapters: ClientChapter[];
  narrative: HTMLElement;
  stage: HTMLElement;
  globeEl: HTMLElement;
  terrainEl: HTMLElement;
  closeEl: HTMLElement;
  /** false: no engines, the stage shows still pictures */
  threeD: boolean;
  /** passed to the engine factories (strings, locale, ICS intervals) */
  engineOptions: Record<string, unknown>;
}

/** Spring rate per second. A wheel sends steps that need smoothing; a finger already moves smoothly. */
const SPRING_WHEEL = 8;
const SPRING_TOUCH = 13;
/** The browser scrolls to a chapter in under a second, the camera takes about two. */
const SPRING_FLIGHT = 4;
/** A page that nobody scrolls by hand and that is further ahead than this many screens has jumped: the camera cuts. */
const CUT_SCREENS = 2.2;
/** A jump up to this long is a flight. */
const FLY_SCREENS = 6.5;
/** These keys scroll like the wheel. */
const SCROLL_KEYS = [' ', 'PageUp', 'PageDown', 'ArrowUp', 'ArrowDown'];
const INK_MS = 200;
/** The opening's camera turns this far, once, starting from the still picture. */
const DRIFT_DEG = 5;
const DRIFT_MS = 9000;
const NAMES_ON_PHONES = 4;
/** kept free of names above and below a card, px: its shade reaches that far */
const CARD_FREE = 64;
/** on phones the names make room this long before a card is read, px: it comes in 50 px before (NarrativeSection.astro). Beside the picture it is seen from half way on. */
const CARD_AHEAD = 60;
/** On the way back a close scene is made this many cards before its first one, and given back further away than that. */
const CLOSE_AHEAD = 6;
const CLOSE_FAR = 4;
/** Whoever has not scrolled for this long is reading: what takes long is done then. The globe waits for that no longer than `GLOBE_WAIT_MS`. */
const READING_MS = 200;
const GLOBE_WAIT_MS = 1500;
/** Who never pauses gets a close scene this long before the film comes to it, at the pace of the last seconds. The rock of the find needs up to 8 s the first time. */
const MAKE_MS = 9000;
const PACE_MS = 2000;
/** The first movement of the page is the first impression: down to here nothing is made while it lasts, px, and nothing big after a rest shorter than `OPENING_REST_MS`. */
const OPENING_PX = 400;
const OPENING_REST_MS = 3000;
/** Closer than this the map has no more detail, zoom: it waits there for a close scene that is late. Then it goes on, levels per second. */
const SHARPEST = 13.3;
const CATCH_UP = 4;
/** The start runs through the flight into space in this time, unless the reader takes over. */
const RIDE_MS = 8000;

const PORTRAIT = '(max-width: 900px)';
const LANDSCAPE_PHONE = '(orientation: landscape) and (max-height: 500px)';

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const smooth = (t: number) => t * t * (3 - 2 * t);
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const whenIdle = (cb: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(cb, { timeout: 1500 }) : setTimeout(cb, 200));

export function startStory(opts: StartOptions): StoryController {
  const { chapters, narrative, stage } = opts;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const coarse = window.matchMedia('(pointer: coarse)');
  const sections = [...narrative.querySelectorAll<HTMLElement>('[data-chapter]')];
  const cards = sections.map((s) => [...s.querySelectorAll<HTMLElement>('[data-shot]')]);
  const flat = cards.flat();
  /** title and shade of the opening, and the shade at the edges that comes as they go */
  const title = document.querySelectorAll<HTMLElement>('[data-opening-text]');
  const edges = stage.querySelector<HTMLElement>('[data-edges]')!;

  const em = opts.threeD
    ? createEngineManager({ globe: opts.globeEl, terrain: opts.terrainEl }, { reduceMotion: reduced.matches, busy, engineOptions: opts.engineOptions })
    : null;
  const close = em && createCloseSlot(opts.closeEl, { light: coarse.matches, reduced: reduced.matches, onState: (rock) => { state.rock = rock; emit(); schedule(); } });

  // ---- layout ----------------------------------------------------------------------------
  let screen = 1;
  let phone = false;
  /** each card with its shade, where it is read */
  let boxes: CardArea[] = [];
  let width = 0;
  let pageEnd = 0;
  let track: Track;
  let padding: ViewPadding = { top: 0, right: 0, bottom: 0, left: 0 };

  /** An open source note: its card, the place in the film where it was opened, and how much longer it makes the page. */
  interface Note { card: number; at: number; extra: number }
  let notes: Note[] = [];
  const filmOf = (top: number) => notes.reduce((film, n) => film - Math.min(n.extra, Math.max(0, film - n.at)), top);
  const pageOf = (film: number) => notes.reduce((top, n) => top + (n.at < film ? n.extra : 0), film);

  /** Measure the cards. True when the framing changed, not only the length of the page. */
  function layout(): boolean {
    const place = filmOf(window.scrollY);
    const before = notes.map((n) => ({ ...n, mark: anchorAt(n.at) }));
    const open = flat.flatMap((el, card) => (el.querySelector('.source[open]') ? [card] : []));
    if (!open.length) { notes = []; return measure(); }
    // the track is that of the page with all notes closed
    const nextTop = () => open.map((card) => flat[card + 1]?.offsetTop ?? narrative.offsetHeight);
    const [top, long] = [window.scrollY, nextTop()];
    narrative.classList.add('no-notes');
    const changed = measure();
    const short = nextTop();
    narrative.classList.remove('no-notes');
    // the shorter page may have cut it
    if (window.scrollY !== top) window.scrollTo({ top, behavior: 'instant' });
    notes = open.map((card, i) => {
      const known = before.find((n) => n.card === card);
      const [from, to] = [stopY(card - 1), stopY(card + 1)];
      return {
        card, extra: long[i] - short[i] - (i ? long[i - 1] - short[i - 1] : 0),
        // one that was opened from afar (search in the page) rests at its card
        at: known ? topOf(known.mark) : place > from && place < to ? place : stopY(card),
      };
    });
    return changed;
  }

  function measure(): boolean {
    const before = JSON.stringify([phone, padding]);
    screen = stage.offsetHeight;
    width = stage.offsetWidth;
    pageEnd = document.documentElement.scrollHeight - window.innerHeight;
    const landscape = window.matchMedia(LANDSCAPE_PHONE).matches;
    const portrait = !landscape && window.matchMedia(PORTRAIT).matches;
    phone = landscape || portrait;
    const top = window.scrollY + narrative.getBoundingClientRect().top;
    const places = cards.map((list) => list.map((el): Place => {
      const reading = parseFloat(getComputedStyle(el).scrollMarginTop);
      // offsetTop, because a leaving card on a phone is shifted by a transform
      return [Math.max(0, Math.round(el.offsetTop + top - reading)), Math.max(0, Math.round(reading + el.offsetHeight + 60 - screen))];
    }));
    // the opening fills the screen and leaves at the first touch of the wheel
    places[0][0][1] = 0;
    boxes = flat.map((el) => {
      const [at, h] = [parseFloat(getComputedStyle(el).scrollMarginTop), el.offsetHeight];
      if (portrait) return { top: at - CARD_FREE, bottom: at + h + CARD_FREE };
      // the ellipse of .card::before
      const more = 0.4 * h + Math.min(280, 0.31 * screen);
      return { top: at - more, bottom: at + h + more, reach: el.getBoundingClientRect().right + 0.33 * width - 36 };
    });
    // the camera centres in what the card column and the rail leave free
    const card = cards.at(-1)!.at(-1)!;
    const column = card.getBoundingClientRect();
    padding = portrait
      ? { top: 72, right: 0, bottom: Math.round(screen - parseFloat(getComputedStyle(card).scrollMarginTop)), left: 0 }
      : { top: landscape ? 44 : 48, right: 0, bottom: landscape ? 0 : 44, left: Math.round(column.right + (landscape ? 8 : 26)) };
    // a portrait tablet has room for the framing of the desktop. Not innerWidth: on a phone it can read far too wide while the page starts
    track = buildTrack(chapters, places, { width, height: screen, phone: landscape || (portrait && width <= 600), padding });
    return before !== JSON.stringify([phone, padding]);
  }

  /** A place in the story that survives a new layout: the last card passed, and the share of the way to the next one or to the end of the page. */
  interface Anchor { stop: number; way: number }
  const stopY = (i: number) => track.stops[i]?.y ?? pageEnd;
  function anchorAt(top: number): Anchor {
    const stop = Math.max(0, track.stops.findLastIndex((s) => s.y <= top));
    return { stop, way: (top - stopY(stop)) / Math.max(1, stopY(stop + 1) - stopY(stop)) };
  }
  const topOf = ({ stop, way }: Anchor) => stopY(stop) + way * (stopY(stop + 1) - stopY(stop));

  /** A note was opened or closed: the film stays at `place`. A card that was read on before its note closed glides back. */
  function keepFilm(place: number, before: Note[]) {
    const by = window.scrollY - pageOf(place);
    if (Math.abs(filmOf(window.scrollY) - place) < 1) return;
    window.scrollTo({ top: pageOf(place), behavior: 'instant' });
    const closed = before.find((n) => !notes.some((m) => m.card === n.card));
    if (closed && !reduced.matches) flat[closed.card].animate([{ transform: `translateY(${-by}px)` }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
  }

  // ---- state -----------------------------------------------------------------------------
  /** place in the film */
  let y = window.scrollY;
  let velocity = 0;
  /** the reader scrolls by hand, or a jump is flown: the camera follows and never cuts, until it has caught up */
  let follow: 'hand' | 'flight' | null = null;
  let lastT = 0;
  let scheduled = false;
  let destroyed = false;
  /** the ink is closing: the old picture stays until it is covered */
  let hold = false;
  /** the card whose state each engine has */
  let shown: Record<View, number> = { globe: -1, terrain: -1 };
  let titleGone = false;
  let ageMap = false;
  let driftStart = 0;
  let returnTo: Anchor | null = null;
  /** the chapter that goTo led to */
  let landed = -1;
  /** the way the reader goes through the cards */
  let heading = 1;
  let movedAt = 0;
  /** the globe is there: the opening is done with its own work */
  let opened = false;
  /** px per second, with the pauses */
  let pace = 0;
  /** how close the map may come */
  let nearest = Infinity;
  /** the start's own scroll */
  let ride: { to: number; since: number } | null = null;
  /** the stage changed its size and the cards are not measured yet: `scrollY` means nothing until then */
  let anchor: Anchor | null = null;
  /** chapter a jump is on its way to */
  let pending: number | null = null;
  /** chapter named in the address */
  let placed = -1;
  let applied: Promise<void> = Promise.resolve();

  layout();
  const state: StoryState = {
    chapter: 0, frame: track!.sample(y), opening: true, shownMa: 0, loading: false, resting: true, rock: 'wait', attributions: [], health: 'ok',
    live: false, ink: false, canReturn: false,
  };
  const subs: ((s: StoryState) => void)[] = [];
  const emit = () => subs.forEach((cb) => cb(state));

  em?.onStatus((s: EngineStatus) => {
    if (s.loading === state.loading && s.attributions.join() === state.attributions.join()) return;
    state.loading = s.loading;
    state.attributions = s.attributions;
    emit();
  });
  em?.onHealth((h) => { state.health = h; emit(); });

  function sceneState(f: Frame, view: View = f.view): SceneState {
    const { chapter, shot } = track.stops[f.stops[view]!];
    return {
      view,
      // in a flight between the views both show today
      time: view === f.view ? f.time : { unit: 'ma', value: 0 },
      camera: f.cameras,
      layers: shot.layers,
      look: shot.look ?? undefined,
      highlight: shot.highlight,
      labels: phone ? shot.labels.slice(0, NAMES_ON_PHONES) : shot.labels,
      ageMap: ageMap && view === 'terrain' && chapter === f.chapter,
      padding,
    };
  }

  /** Starting an engine and giving one back takes long frames: in a pause of the reader, or after `most` ms. */
  function whenReading(job: () => void, most: number) {
    const since = performance.now();
    const look = () => {
      if (destroyed) return;
      const now = performance.now();
      if (now - movedAt > READING_MS || now - since > most) whenIdle(job);
      else setTimeout(look, 100);
    };
    look();
  }

  /** What the reader meets next: the next card, and the globe when a chapter of it is near. */
  function prepare(f: Frame) {
    if (!em) return;
    const next = track.stops[f.stop + heading];
    if (next) em.preload(sceneState(track.sample(next.y)));
    // the opening warms the globe itself, while its picture stands still
    if (f.chapter === 0) return;
    const near = globeNear(f.chapter);
    if (near < 0) return;
    const cards = track.stops.filter((s) => s.chapter === near && !s.shot.swimmer);
    whenReading(() => { void em.warm('globe').then(() => { if (near !== state.frame.chapter) em.preload(sceneState(track.sample(cards.at(heading > 0 ? 0 : -1)!.y))); }); }, GLOBE_WAIT_MS);
  }
  /** The chapter of the globe that the reader is in or comes to next, or -1. */
  const globeNear = (chapter: number) => [chapter, chapter + heading].find((c) => chapters[c]?.view === 'globe') ?? -1;

  /**
   * The close scene to make next: the first one on the reader's way that is not there, as long as none of the other kind
   * is still to come before it. Down the film the animal stays from its first scene to its last. On the way back the
   * globe and more of the map are in memory, and it is given back in between.
   */
  function closeNext(): { next: Next; y: number } | null {
    const from = state.frame.stop;
    let kept: Next['kind'] | null = null;
    for (let i = from; track.stops[i] && (heading > 0 || from - i <= CLOSE_AHEAD); i += heading) {
      const { shot, y } = track.stops[i];
      const next = needOf(shot);
      if (!next) continue;
      if (kept && next.kind !== kept) return null;
      if (!close!.has(next)) return { next, y };
      kept = next.kind;
    }
    return null;
  }
  const closeFar = (from: number) => !track.stops.some((s, i) => needOf(s.shot) && Math.abs(i - from) <= CLOSE_FAR);
  let keeping = false;
  /** Makes the close scenes and gives them back: in the pauses of the reader, or when there is no more time to wait for one. Looks while the reader moves, and until nothing is left to do. */
  function keepClose() {
    if (keeping || !close || !opened) return;
    keeping = true;
    let [at, from] = [performance.now(), y];
    const look = () => {
      if (destroyed) return;
      const now = performance.now();
      pace += (Math.abs(y - from) / Math.max(1, now - at) * 1000 - pace) * (1 - Math.exp((at - now) / PACE_MS));
      [at, from] = [now, y];
      const rest = now - movedAt;
      const paused = rest > (y < OPENING_PX ? OPENING_REST_MS : READING_MS);
      const next = closeNext();
      if (next && (paused || Math.abs(next.y - y) < (pace * MAKE_MS) / 1000)) {
        void close.warm(next.next).then(() => { if (!keeping) keepClose(); });
        keeping = false;
        return;
      }
      if (paused && heading < 0 && closeFar(state.frame.stop)) whenIdle(() => { if (closeFar(state.frame.stop)) close.release(); });
      keeping = !!next || rest <= READING_MS;
      if (keeping) setTimeout(look, 100);
    };
    setTimeout(look, 100);
  }
  /** Is this a moment in which nothing may be made at all? */
  function busy() { return y < OPENING_PX && performance.now() - movedAt < READING_MS; }

  // ---- one frame ---------------------------------------------------------------------------
  let heldAt = 0;
  /** On the way into the rock the map stops where it is still sharp until the scene there is ready, and then catches up. */
  function waitForClose({ hollow, swimmer, cameras: { terrain } }: Frame, instant: boolean, now: number) {
    const way = hollow || swimmer?.act === 'find';
    if (!way || instant) nearest = Infinity;
    else if (state.rock !== 'live') nearest = SHARPEST;
    else if (terrain && nearest < terrain.zoom) nearest += (CATCH_UP * Math.min(64, now - heldAt)) / 1000;
    else nearest = Infinity;
    heldAt = now;
    if (terrain) terrain.zoom = Math.min(terrain.zoom, nearest);
  }

  function render(now: number, instant = false) {
    const f = track.sample(y, reduced.matches);
    waitForClose(f, instant, now);
    if (f.chapter === 0 && driftStart) {
      // it eases out on the way up, so that both engines have the same heading in the cross-fade
      const turn = DRIFT_DEG * smooth(clamp01((now - driftStart) / DRIFT_MS)) * (1 - f.strengths.space);
      if (f.cameras.terrain) f.cameras.terrain.bearing += turn;
    }
    if (f.chapter !== state.frame.chapter) ageMap = false;
    if (em) {
      if (instant) em.cut();
      // the card on screen, not that of the picture: a title is still there when the next names come
      const on = boxes.findLastIndex((b, i) => y > track.stops[i].y - (b.reach && i ? (track.stops[i].y - track.stops[i - 1].y) / 2 : CARD_AHEAD));
      const by = on > 0 ? y - track.stops[on].y : 0;
      em.card(on > 0 ? { ...boxes[on], top: boxes[on].top - by, bottom: boxes[on].bottom - by } : null);
      em.frame(f, coverOf(f) === 1 && state.rock === 'live');
      close!.frame(f, instant);
      for (const view of ['globe', 'terrain'] as const) {
        if (f.stops[view] === undefined || f.stops[view] === shown[view]) continue;
        if (view !== f.view && !state.live) continue; // the first picture comes first
        shown[view] = f.stops[view];
        const job = em.apply(sceneState(f, view));
        if (view !== f.view) continue;
        const need = needOf(f);
        applied = need ? Promise.all([job, close!.warm(need)]).then(() => {}) : job;
        whenIdle(() => { if (f.stop === state.frame.stop) prepare(f); });
      }
    }

    const gone = clamp01(y / (0.4 * screen));
    if (gone < 1 || !titleGone) {
      for (const el of title) {
        el.style.opacity = String(1 - gone);
        el.style.visibility = gone === 1 ? 'hidden' : '';
      }
      // never less shade than either has alone
      edges.style.opacity = String(Math.min(1, 1.5 * gone));
      titleGone = gone === 1;
    }
    if (f.chapter !== placed) keepPlace(f.chapter);
    if (state.canReturn && f.chapter !== landed && !state.ink) { returnTo = null; state.canReturn = false; }
    const moved = instant || f.stop !== state.frame.stop;
    if (instant) heading = 1;
    else if (moved) heading = Math.sign(f.stop - state.frame.stop);
    state.chapter = f.chapter;
    state.frame = f;
    state.shownMa = f.shownMa;
    state.resting = !ride && Math.abs(filmOf(window.scrollY) - y) < 1;
    state.opening = f.chapter === 0 && y < 0.4 * screen;
    emit();
  }

  function tick(now: number) {
    scheduled = false;
    if (destroyed) return;
    const dt = lastT ? Math.min(0.064, (now - lastT) / 1000) : 1 / 60;
    lastT = now;
    if (ride) stepRide(now);
    const target = ride ? y : filmOf(window.scrollY);
    if (!hold && !anchor && !ride) {
      if (!follow && Math.abs(target - y) > CUT_SCREENS * screen) void cut(null);
      else if (reduced.matches) { y = target; follow = null; }
      else if (y !== target) {
        movedAt = now;
        keepClose();
        // critically damped spring, solved exactly for this time step
        const w = follow === 'flight' ? SPRING_FLIGHT : coarse.matches ? SPRING_TOUCH : SPRING_WHEEL;
        const x = y - target;
        const k = (velocity + w * x) * dt;
        const e = Math.exp(-w * dt);
        velocity = (velocity - w * k) * e;
        y = target + (x + k) * e;
        // more than a screen behind it gains on the page by the spring's rate once more
        y += Math.sign(target - y) * Math.max(0, Math.abs(target - y) - screen) * (1 - e);
        if (Math.abs(y - target) < 0.2 && Math.abs(velocity) < 2) { y = target; velocity = 0; follow = null; }
      }
    }
    if (!hold) render(now);
    const drifting = driftStart > 0 && now - driftStart < DRIFT_MS && state.frame.chapter === 0;
    if (y !== target || drifting || ride || (nearest !== Infinity && state.rock === 'live')) schedule();
    else lastT = 0;
  }

  function schedule() {
    if (scheduled || destroyed) return;
    scheduled = true;
    requestAnimationFrame(tick);
  }

  // ---- jumps -------------------------------------------------------------------------------
  let cutId = 0;
  async function cut(to: number | null) {
    const id = ++cutId;
    hold = true;
    state.ink = true;
    emit();
    await wait(reduced.matches ? 0 : INK_MS);
    if (id !== cutId || destroyed) return;
    if (to !== null) window.scrollTo({ top: to, behavior: 'instant' });
    y = filmOf(window.scrollY);
    velocity = 0;
    hold = false;
    render(performance.now(), true);
    schedule();
    await Promise.race([applied, wait(900)]);
    if (id !== cutId || destroyed) return;
    state.ink = false;
    render(performance.now());
  }

  function goTo(top: number) {
    if (reduced.matches || Math.abs(top - window.scrollY) > FLY_SCREENS * screen) void cut(top);
    else { follow = 'flight'; window.scrollTo({ top, behavior: 'smooth' }); }
  }

  /** The way from the opening into space, in its own time. */
  function startRide(to: number) {
    if (reduced.matches || y > 0.5 * screen) return goTo(pageOf(to));
    follow = 'hand';
    ride = { to: to - y, since: performance.now() };
    rideFrom = y;
    schedule();
  }
  let rideFrom = 0;
  function stepRide(now: number) {
    const { to, since } = ride!;
    const t = clamp01((now - since) / RIDE_MS);
    y = rideFrom + (to * (1 - Math.cos(Math.PI * t))) / 2;
    velocity = (to * Math.PI * Math.sin(Math.PI * t)) / 2 / (RIDE_MS / 1000);
    window.scrollTo({ top: y, behavior: 'instant' });
    if (t === 1) ride = null;
  }
  /** The reader takes over: the picture glides on a little way and comes to rest. */
  function endRide() {
    if (!ride) return;
    ride = null;
    window.scrollTo({ top: y + velocity / (coarse.matches ? SPRING_TOUCH : SPRING_WHEEL), behavior: 'instant' });
    schedule();
  }

  function goToChapter(index: number) {
    const i = Math.max(0, Math.min(chapters.length - 1, index));
    const top = pageOf(track.stops.find((s) => s.chapter === i)!.y);
    pending = Math.abs(top - window.scrollY) < 1 ? null : i;
    goTo(top);
  }

  function keepPlace(chapter: number) {
    // chapters passed on the way to a jump's target are not the place
    if (pending !== null && chapter !== pending) return;
    // below the story the hash belongs to the sources
    if (filmOf(window.scrollY) > track.stops.at(-1)!.y + 1.5 * screen) return;
    placed = chapter;
    history.replaceState(null, '', chapter === 0 ? location.pathname + location.search : `#${cards[chapter][0].id}`);
  }

  // ---- events ------------------------------------------------------------------------------
  const events = new AbortController();
  const { signal } = events;
  window.addEventListener('scroll', schedule, { passive: true, signal });
  window.addEventListener('scrollend', () => { pending = null; }, { signal });
  // another jump, link or finger takes over from the one in progress
  for (const type of ['wheel', 'touchstart']) window.addEventListener(type, () => { pending = null; }, { passive: true, signal });
  for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) window.addEventListener(type, endRide, { passive: true, signal });
  for (const type of ['wheel', 'touchmove']) window.addEventListener(type, () => { follow = 'hand'; }, { passive: true, signal });
  // the page follows the finger a few frames later: nothing long may begin in between
  for (const type of ['wheel', 'touchstart', 'touchmove']) window.addEventListener(type, () => { movedAt = performance.now(); }, { passive: true, signal });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Home' || e.key === 'End') follow = null;
    else if (SCROLL_KEYS.includes(e.key) && !e.ctrlKey && !e.metaKey) follow = 'hand';
  }, { signal });
  document.addEventListener('click', (e) => {
    const link = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#chapter-"]');
    if (!link || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const i = cards.findIndex((list) => list[0].id === link.hash.slice(1));
    if (i < 0) return;
    e.preventDefault();
    if (link.hasAttribute('data-start')) startRide(track.stops.find((s) => s.chapter === i)!.y);
    else goToChapter(i);
    // the reading order continues at the chapter, as after a native link
    cards[i][0].focus({ preventScroll: true });
  }, { signal });
  // From the eased position and the old track: the browser may already have cut scrollY to the length of the new page.
  // Only when the stage changed, so that the observer below is sure to run. A phone may turn in two steps.
  window.addEventListener('resize', () => {
    if (stage.offsetWidth !== width || stage.offsetHeight !== screen) anchor ??= anchorAt(y);
  }, { signal });
  const ro = new ResizeObserver(() => {
    const [place, before] = [filmOf(window.scrollY), notes];
    if (layout()) shown = { globe: -1, terrain: -1 };
    if (anchor) {
      window.scrollTo({ top: pageOf(topOf(anchor)), behavior: 'instant' });
      anchor = null;
      y = filmOf(window.scrollY);
      velocity = 0;
    } else keepFilm(place, before);
    em?.resize();
    close?.resize();
    schedule();
  });
  ro.observe(narrative);
  ro.observe(stage);
  ro.observe(document.body); // the folded sources change the length of the page

  // ---- start -------------------------------------------------------------------------------
  render(performance.now(), true);
  void applied.then(async () => {
    if (destroyed) return;
    state.live = true;
    emit();
    if (!em || state.frame.chapter !== 0 || state.health !== 'ok') { opened = true; keepClose(); return; }
    // The live map now equals the still picture. Start the second engine under this standstill, then move.
    await new Promise<void>((r) => whenIdle(r));
    const globe = chapters.findIndex((c) => c.view === 'globe');
    if (globe >= 0) {
      await em.warm('globe');
      em.preload(sceneState(track.sample(track.stops.find((s) => s.chapter === globe)!.y)));
    }
    opened = true;
    keepClose();
    if (reduced.matches) return;
    await em.rehearsal();
    driftStart = performance.now();
    schedule();
  });

  return {
    engines: em,
    close,
    subscribe(cb) { subs.push(cb); cb(state); },
    goToChapter,
    sample: (at) => track.sample(filmOf(at)),
    step(delta) { goToChapter((pending ?? state.chapter) + delta); },
    goToTime(ma) {
      const top = track.yAt(ma);
      if (top === null) return false;
      returnTo = anchorAt(filmOf(window.scrollY));
      landed = track.sample(top).chapter;
      void cut(Math.round(pageOf(top))).then(() => { state.canReturn = returnTo !== null; emit(); });
      return true;
    },
    goBack() {
      if (returnTo === null) return;
      const top = Math.round(pageOf(topOf(returnTo)));
      returnTo = null;
      state.canReturn = false;
      void cut(top);
    },
    setAgeMap(on) {
      if (ageMap === on) return;
      ageMap = on;
      shown.terrain = -1;
      schedule();
    },
    destroy() {
      destroyed = true;
      events.abort();
      ro.disconnect();
      em?.destroy();
      close?.release();
    },
  };
}
