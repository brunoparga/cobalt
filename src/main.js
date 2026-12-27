import { resources } from './resources.js';
import { holdings } from './holdings.js';
import { POST_LIMIT, applicationsOf, composePost, countGraphemes } from './post.js';

const SLOT_COUNT = 12;
const SLOT_ANGLE = 360 / SLOT_COUNT;
const WHEEL_RADIUS = 196;
const HUB_RADIUS = 42;
const PEG_INSET = 7;
const LABEL_INSET = 26; // leaves room for the pointer
const FULL_TURNS = 6;
const SPIN_MILLISECONDS = 5000;
const POINTER_SWING = 24; // degrees
const POINTER_PUSH = 3.8; // how far the wheel turns while a peg pushes the pointer
const POINTER_RETURN = 0.6; // and while it snaps back
const CONFETTI_COUNT = 90;
const CONFETTI_COLORS = ['#e8203a', '#ffd21f', '#7a2fd6', '#2fd6cf', '#ff6db3', '#9be33d'];
const COPIED_MILLISECONDS = 2000;

const wheelFrame = document.getElementById('wheel-frame');
const wheel = document.getElementById('wheel');
const pointer = document.getElementById('pointer');
const countrySelect = document.getElementById('country');
const spinButton = document.getElementById('spin');
const spinAgainButton = document.getElementById('spin-again');
const copyButton = document.getElementById('copy');
const post = document.getElementById('post');
const actions = document.getElementById('actions');
const length = document.getElementById('length');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const resourcesByName = new Map(resources.map((resource) => [resource.name, resource]));
const holdingsByCountry = Map.groupBy(holdings, (holding) => holding.country);

let wheelAngle = 0;
let currentHolding = null;

const pickRandom = (items) => items[Math.floor(Math.random() * items.length)];

function shuffle(items) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const other = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

function fillCountrySelect() {
  const withoutArticle = (country) => country.replace(/^the /, '');
  const countries = [...holdingsByCountry.keys()]
    .sort((first, second) => withoutArticle(first).localeCompare(withoutArticle(second), 'en'));
  for (const country of countries) countrySelect.add(new Option(withoutArticle(country), country));
}

/** Picks the country before the resource, so that each country is equally likely. */
function pickHolding() {
  const country = countrySelect.value || pickRandom([...holdingsByCountry.keys()]);
  const choices = holdingsByCountry.get(country);
  const newChoices = choices.filter((holding) => holding !== currentHolding);
  return pickRandom(newChoices.length ? newChoices : choices);
}

/** The country's own resources come first; those of other countries fill the slots left over. */
function pickLabels(country, winner) {
  const own = holdingsByCountry.get(country).map((holding) => holding.resource);
  const candidates = new Set([...shuffle(own), ...shuffle([...resourcesByName.keys()])]);
  candidates.delete(winner);
  return shuffle([winner, ...[...candidates].slice(0, SLOT_COUNT - 1)]);
}

function createSvgElement(name, attributes) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [attribute, value] of Object.entries(attributes)) element.setAttribute(attribute, value);
  return element;
}

/** Draws the slots clockwise, the first one centered at the top, with a peg where each one ends. */
function drawWheel(labels) {
  const halfAngle = (SLOT_ANGLE / 2) * (Math.PI / 180);
  const edgeX = WHEEL_RADIUS * Math.sin(halfAngle);
  const edgeY = -WHEEL_RADIUS * Math.cos(halfAngle);
  const slots = labels.map((label, index) => {
    const slot = createSvgElement('g', { class: 'slot', transform: `rotate(${index * SLOT_ANGLE})` });
    const wedge = createSvgElement('path', {
      d: `M0 0L${-edgeX} ${edgeY}A${WHEEL_RADIUS} ${WHEEL_RADIUS} 0 0 1 ${edgeX} ${edgeY}Z`,
    });
    const text = createSvgElement('text', { x: WHEEL_RADIUS - LABEL_INSET, transform: 'rotate(-90)' });
    text.textContent = label;
    slot.append(wedge, text);
    return slot;
  });
  const pegs = labels.map((label, index) => createSvgElement('circle', {
    class: 'peg', r: 4.5, cy: PEG_INSET - WHEEL_RADIUS, transform: `rotate(${(index + 0.5) * SLOT_ANGLE})`,
  }));
  wheel.replaceChildren(...slots, ...pegs);
  shrinkLongLabels();
}

function shrinkLongLabels() {
  const available = WHEEL_RADIUS - LABEL_INSET - HUB_RADIUS - 8;
  for (const text of wheel.querySelectorAll('text')) {
    const width = text.getComputedTextLength();
    if (width > available) text.style.fontSize = `${(parseFloat(getComputedStyle(text).fontSize) * available) / width}px`;
  }
}

/** Has every peg that goes by push the pointer aside and let it snap back. */
function swingPointer(startAngle, targetAngle, timing) {
  const swingAt = (angle, degrees) => ({
    offset: (angle - startAngle) / (targetAngle - startAngle),
    transform: `rotate(${degrees}deg)`,
  });
  const swings = [swingAt(startAngle, 0)];
  const firstPegAngle = (Math.ceil(startAngle / SLOT_ANGLE - 0.5) + 0.5) * SLOT_ANGLE;
  for (let pegAngle = firstPegAngle; pegAngle < targetAngle; pegAngle += SLOT_ANGLE) {
    const releaseAngle = pegAngle + POINTER_PUSH;
    swings.push(swingAt(pegAngle, 0), swingAt(releaseAngle, -POINTER_SWING), swingAt(releaseAngle + POINTER_RETURN, 0));
  }
  pointer.animate([...swings, swingAt(targetAngle, 0)], timing);
}

async function turnWheelTo(slotIndex) {
  const offCenter = (Math.random() - 0.5) * SLOT_ANGLE * 0.7;
  const restingAngle = offCenter - slotIndex * SLOT_ANGLE;
  const remainder = (((restingAngle - wheelAngle) % 360) + 360) % 360;
  const targetAngle = wheelAngle + FULL_TURNS * 360 + remainder;
  if (!reducedMotion.matches) {
    const timing = { duration: SPIN_MILLISECONDS, easing: 'cubic-bezier(0.15, 0.7, 0.15, 1)' };
    swingPointer(wheelAngle, targetAngle, timing);
    await wheel.animate([{ transform: `rotate(${wheelAngle}deg)` }, { transform: `rotate(${targetAngle}deg)` }], timing).finished;
  }
  wheelAngle = targetAngle % 360;
  wheel.style.transform = `rotate(${wheelAngle}deg)`;
}

/** Throws paper from the middle of the wheel all over the window. */
async function throwConfetti() {
  if (reducedMotion.matches) return;
  const { left, top, width, height } = wheel.getBoundingClientRect();
  const confetti = document.createElement('div');
  confetti.className = 'confetti';
  document.body.append(confetti);
  const falls = Array.from({ length: CONFETTI_COUNT }, () => {
    const piece = document.createElement('span');
    piece.style.cssText = `left: ${left + width / 2}px; top: ${top + height / 2}px; background: ${pickRandom(CONFETTI_COLORS)}`;
    confetti.append(piece);
    const sideways = (Math.random() - 0.5) * 2.4 * width;
    const upwards = (0.2 + Math.random()) * height;
    const turns = (Math.random() - 0.5) * 6;
    return piece.animate([
      { transform: 'translate(0, 0) rotate(0turn)', easing: 'cubic-bezier(0.1, 0.7, 0.4, 1)' },
      { transform: `translate(${sideways * 0.8}px, ${-upwards}px) rotate(${turns / 2}turn)`, easing: 'ease-in', offset: 0.3 },
      { transform: `translate(${sideways}px, ${innerHeight}px) rotate(${turns}turn)` },
    ], { duration: 1800 + Math.random() * 1400, fill: 'forwards' }).finished;
  });
  await Promise.all(falls);
  confetti.remove();
}

function setSpinning(spinning) {
  wheelFrame.classList.toggle('wheel-frame--spinning', spinning);
  for (const control of [spinButton, spinAgainButton, copyButton, countrySelect]) control.disabled = spinning;
}

function showPost(holding) {
  const resource = resourcesByName.get(holding.resource);
  const pieces = composePost(resource, holding, pickRandom(applicationsOf(resource)));
  post.replaceChildren(...pieces.map(({ text, isValue }) => {
    if (!isValue) return text;
    const value = document.createElement('span');
    value.className = 'post__value';
    value.textContent = text;
    return value;
  }));
  post.classList.add('post--written');
  length.textContent = `${countGraphemes(post.textContent)} of ${POST_LIMIT} characters`;
  actions.hidden = false;
  post.parentElement.scrollIntoView({ block: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
}

async function spin() {
  if (spinButton.disabled) return; // the wheel can still be clicked while it turns
  const focused = document.activeElement;
  setSpinning(true);
  currentHolding = pickHolding();
  const labels = pickLabels(currentHolding.country, currentHolding.resource);
  drawWheel(labels);
  wheelFrame.scrollIntoView({ block: 'nearest' });
  const winner = labels.indexOf(currentHolding.resource);
  await turnWheelTo(winner);
  wheel.querySelectorAll('.slot')[winner].classList.add('slot--won');
  throwConfetti();
  showPost(currentHolding);
  setSpinning(false);
  focused.focus({ preventScroll: true }); // disabling the button dropped the focus
}

async function copyPost() {
  try {
    await navigator.clipboard.writeText(post.textContent);
    copyButton.textContent = 'Copied';
  } catch {
    getSelection().selectAllChildren(post);
    copyButton.textContent = 'Selected, now copy it';
  }
  setTimeout(() => { copyButton.textContent = 'Copy'; }, COPIED_MILLISECONDS);
}

fillCountrySelect();
drawWheel(shuffle([...resourcesByName.keys()]).slice(0, SLOT_COUNT));
wheelFrame.addEventListener('click', spin);
spinButton.addEventListener('click', spin);
spinAgainButton.addEventListener('click', spin);
copyButton.addEventListener('click', copyPost);
