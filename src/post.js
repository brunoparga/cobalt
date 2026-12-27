// Turns a resource and one country's holding of it into the text of a post.

export const POST_LIMIT = 300; // Bluesky's, in graphemes

const RANK_WORDS = {
  4: 'fourth', 5: 'fifth', 6: 'sixth', 7: 'seventh', 8: 'eighth', 9: 'ninth', 10: 'tenth',
  11: 'eleventh', 12: 'twelfth', 13: 'thirteenth', 14: 'fourteenth', 15: 'fifteenth',
  16: 'sixteenth', 17: 'seventeenth', 18: 'eighteenth', 19: 'nineteenth', 20: 'twentieth',
};

const ORDINAL_SUFFIXES = { one: 'st', two: 'nd', few: 'rd', other: 'th' };
const ordinalRules = new Intl.PluralRules('en', { type: 'ordinal' });

/** Spelled out up to twentieth, in figures after that. */
const rankToText = (rank) => RANK_WORDS[rank] ?? `${rank}${ORDINAL_SUFFIXES[ordinalRules.select(rank)]}`;

const capitalize = (text) => text[0].toUpperCase() + text.slice(1);

/** Every list of applications a resource has; most have one, given as plain text. */
export const applicationsOf = (resource) => [resource.applications].flat();

/** Template tag: the pieces of the text in order, each marked as template or as a value filled in. */
const toPieces = (templates, ...values) => templates.flatMap((template, index) => [
  { text: template, isValue: false },
  { text: values[index] ?? '', isValue: true },
]).filter(({ text }) => text);

/** The post in pieces, so that the values can look different from the template. */
export function composePost(resource, { country, rank, amount }, applications) {
  const subject = resource.subject ?? `${capitalize(resource.name)} is`;
  const [, subjectName, verb] = subject.match(/^(.+)( is| are)$/);
  return [
    ...toPieces`${capitalize(country)} holds the world’s ${rankToText(rank)}-largest ${resource.name} reserves — some ${amount}.\n\n`,
    ...toPieces`${subjectName}`,
    { text: verb, isValue: false },
    ...toPieces` critical to ${applications}.\n\n`,
    ...toPieces`Would Trump be threatening ${country} with military action if it had no strategic ${resource.type} worth controlling?`,
  ];
}

export const writePost = (...details) => composePost(...details).map(({ text }) => text).join('');

const segmenter = new Intl.Segmenter('en');

export const countGraphemes = (text) => [...segmenter.segment(text)].length;
