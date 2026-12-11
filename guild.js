if (document.documentElement.hasAttribute("data-landing-root")) {
  const previousLocale = new URLSearchParams(location.search).get("lang");
  if (previousLocale === "ru" || previousLocale === "en") {
    location.replace(new URL(`${previousLocale}/${location.hash}`, import.meta.url));
  }
}

const languageMenu = document.querySelector(".locale");
document.addEventListener("click", event => {
  if (!languageMenu.contains(event.target)) languageMenu.open = false;
});
languageMenu.addEventListener("keydown", event => {
  if (event.key === "Escape" && languageMenu.open) {
    languageMenu.open = false;
    languageMenu.querySelector("summary").focus();
  }
});

const trailer = document.querySelector(".trailer-dialog");
const player = trailer.querySelector("iframe");
document.querySelector(".trailer__poster").addEventListener("click", () => {
  trailer.showModal();
  player.src = "https://www.youtube-nocookie.com/embed/B69enUE1sBs?autoplay=1";
});
trailer.addEventListener("close", () => {
  player.removeAttribute("src");
});
trailer.addEventListener("click", event => {
  if (event.target === trailer) trailer.close();
});

let audio;
let loadingSounds;
let sounds;
let currentSound;
let pendingSoundFloor;

function unlockSounds() {
  if (audio?.state === "running" && sounds) return;
  audio ||= new AudioContext();
  const ready = audio.resume();
  loadingSounds ||= Promise.all(Array.from(document.querySelectorAll("[data-cue]"), async element => {
    const name = element.dataset.cue;
    const response = await fetch(new URL(`./assets/floor-${name}.mp3`, import.meta.url));
    if (!response.ok) throw new Error("Floor cue unavailable");
    return [name, await audio.decodeAudioData(await response.arrayBuffer())];
  })).catch(error => {
    loadingSounds = undefined;
    throw error;
  });
  Promise.all([ready, loadingSounds]).then(([, decoded]) => {
    sounds = Object.fromEntries(decoded);
    const pending = pendingSoundFloor;
    pendingSoundFloor = undefined;
    if (pending && isInView(pending)) playFloorSound(pending);
  }).catch(() => {});
}

for (const event of ["click", "pointerup", "touchend", "keydown"]) {
  document.addEventListener(event, unlockSounds, {capture: true, passive: true});
}

function stopFloorSound() {
  currentSound?.stop();
  currentSound = undefined;
  pendingSoundFloor = undefined;
}

function playFloorSound(floor) {
  const name = floor.element.dataset.cue;
  if (!name || document.hidden) return;
  if (!sounds || audio?.state !== "running") {
    pendingSoundFloor = floor;
    if (!loadingSounds) unlockSounds();
    return;
  }
  stopFloorSound();
  const cue = audio.createBufferSource();
  const volume = audio.createGain();
  cue.buffer = sounds[name];
  volume.gain.value = .55;
  cue.connect(volume).connect(audio.destination);
  cue.addEventListener("ended", () => {
    if (currentSound === cue) currentSound = undefined;
  }, {once: true});
  cue.start();
  currentSound = cue;
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopFloorSound();
});

const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
const floors = Array.from(document.querySelectorAll("[data-stop]"), element => ({
  element,
  landing: element.querySelector("[data-landing]"),
  video: element.querySelector("video"),
  proof: element.querySelector(".proof"),
}));
const bottom = floors.at(-1);
const lift = document.querySelector(".lift");
const rope = lift.querySelector(".lift__rope");
const cargo = lift.querySelector(".lift__cargo");
const cargoSprite = cargo.querySelector("img");
const marketButtons = bottom.element.querySelectorAll(".install__buttons a");
const pulseObserver = new IntersectionObserver(entries => {
  for (const {target, intersectionRatio} of entries) {
    target.toggleAttribute("data-pulse", intersectionRatio >= .15 && bottom.element.hasAttribute("data-open"));
  }
}, {threshold: .15});
let active;
let destination;
let movements = [];
let stopTimer;
let trip = 0;
let landingSoundPending = false;

function visibleFloor() {
  const {scrollHeight} = document.documentElement;
  if (window.scrollY > 0 && window.scrollY + window.innerHeight >= scrollHeight - 4) return bottom;
  const line = Math.min(window.innerHeight * .24, 128);
  return floors.findLast(floor => floor.element.getBoundingClientRect().top <= line) || floors[0];
}

function landingLine(floor) {
  const {top, height} = floor.landing.getBoundingClientRect();
  const line = top + height * .54;
  return floor === bottom
    ? Math.min(line, floor.element.getBoundingClientRect().top + window.innerHeight * .79)
    : line;
}

function isInView(floor) {
  if (visibleFloor() !== floor) return false;
  if (floor === bottom) return true;
  if (floor.video?.loop) {
    const {top, bottom: edge} = floor.landing.getBoundingClientRect();
    const visibleHeight = Math.min(edge, window.innerHeight) - Math.max(top, 0);
    return visibleHeight >= Math.min(96, window.innerHeight * .22);
  }
  const line = landingLine(floor);
  return line > 0 && line < window.innerHeight;
}

function showProof(floor) {
  if (!floor.proofPending || !isInView(floor)) return;
  floor.proofPending = false;
  floor.proof.hidden = false;
  setTimeout(() => {
    if (!motionPreference.matches) floor.proof.hidden = true;
  }, 2200);
}

for (const floor of floors) {
  if (!floor.proof) continue;
  floor.video.addEventListener("ended", () => {
    if (motionPreference.matches) return;
    floor.proofPending = true;
    showProof(floor);
  }, {once: true});
}

function resetDock() {
  for (const button of marketButtons) {
    pulseObserver.unobserve(button);
    button.removeAttribute("data-pulse");
  }
  delete lift.dataset.unhooked;
  delete bottom.element.dataset.arriving;
  delete bottom.element.dataset.open;
}

function cancelMove() {
  movements.forEach(movement => movement.cancel());
  movements = [];
}

function lowerTo(offset, start, duration) {
  const from = `${start}px`;
  const to = `${offset}px`;
  const position = value => `translate(-50%, ${value})`;
  rope.style.height = to;
  cargo.style.transform = position(to);
  if (!duration) return;

  const timing = {duration, easing: "cubic-bezier(.27,.12,.25,1)"};
  movements = [
    rope.animate([{height: from}, {height: to}], timing),
    cargo.animate([{transform: position(from)}, {transform: position(to)}], timing),
  ];
  return Promise.all(movements.map(movement => movement.finished));
}

async function openDock(currentTrip) {
  const from = cargoSprite.getBoundingClientRect();
  const to = bottom.landing.getBoundingClientRect();
  const x = from.x + from.width / 2 - to.x - to.width / 2;
  const y = from.y + from.height / 2 - to.y - to.height / 2;
  bottom.element.dataset.arriving = "";
  lift.dataset.unhooked = "";
  const arrival = bottom.landing.animate([
    {transform: `translate(calc(-50% + ${x}px), ${y}px) scale(${from.width / to.width})`},
    {transform: "translateX(-50%) scale(1)"},
  ], {duration: 380, easing: "cubic-bezier(.24,.7,.25,1)"});
  movements = [arrival];
  await arrival.finished;
  if (trip !== currentTrip) return;
  if (isInView(bottom)) {
    delete bottom.element.dataset.arriving;
    bottom.element.dataset.open = "";
    playFloorSound(bottom);
    marketButtons.forEach(button => pulseObserver.observe(button));
    queueFloor();
  } else {
    resetDock();
    destination = undefined;
  }
}

async function settleFloor() {
  const next = visibleFloor();
  if (!isInView(next)) return;
  if (motionPreference.matches) {
    if (active && active !== next) {
      stopFloorSound();
      playFloorSound(next);
    }
    active = next;
    return;
  }
  const target = Math.round(Math.max(0, landingLine(next) - rope.getBoundingClientRect().top - cargo.offsetHeight / 2));
  if (active === next && next === bottom && bottom.element.hasAttribute("data-arriving")) return;
  if (active === next && destination === target) {
    if (!movements.some(movement => movement.playState === "running")) {
      showProof(next);
      if (next.video?.paused && !next.video.ended) next.video.play().catch(() => {});
    }
    return;
  }

  const start = rope.getBoundingClientRect().height;
  const duration = active ? Math.min(740, Math.max(430, Math.abs(target - start) * .8)) : 0;
  const changedFloor = Boolean(active && active !== next);
  const currentTrip = ++trip;
  cancelMove();
  if (active !== next) {
    active?.video?.pause();
    resetDock();
    active?.element.removeAttribute("data-current");
    next.element.dataset.current = "";
  }
  active = next;
  destination = target;

  try {
    if (changedFloor) {
      landingSoundPending = true;
      stopFloorSound();
    }
    await lowerTo(target, start, duration);
    if (trip !== currentTrip) return;
    if (!isInView(next)) {
      destination = undefined;
      return;
    }
    if (landingSoundPending) {
      landingSoundPending = false;
      if (next !== bottom) playFloorSound(next);
    }
    if (next === bottom && !bottom.element.hasAttribute("data-open")) {
      await openDock(currentTrip);
    } else {
      showProof(next);
      if (next.video && !next.video.ended) await next.video.play();
    }
  } catch {
    // A new floor or a motion preference change can cancel work in progress.
  }
}

function queueFloor() {
  clearTimeout(stopTimer);
  if (active && !isInView(active)) {
    active.video?.pause();
    stopFloorSound();
  }
  stopTimer = setTimeout(settleFloor, 135);
}

function syncMotion() {
  ++trip;
  landingSoundPending = false;
  stopFloorSound();
  cancelMove();
  resetDock();
  active?.element.removeAttribute("data-current");
  active = undefined;
  document.documentElement.toggleAttribute("data-lift", !motionPreference.matches);
  for (const {video, proof} of floors) {
    if (proof) proof.hidden = !motionPreference.matches;
    if (!video || !motionPreference.matches) continue;
    video.pause();
    if (video.dataset.still) video.poster = video.dataset.still;
    if (!video.loop && video.currentTime > 0) video.currentTime = video.duration;
  }
  settleFloor();
}

motionPreference.addEventListener("change", syncMotion);
window.addEventListener("scroll", queueFloor, {passive: true});
window.addEventListener("resize", queueFloor);
document.fonts.ready.then(queueFloor);
syncMotion();
