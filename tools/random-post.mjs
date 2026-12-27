#!/usr/bin/env node
// Prints a random post, to try out the jokes in src/resources.js as they are now.
//
//   node tools/random-post.mjs            any resource, each equally likely
//   node tools/random-post.mjs monkey     that resource, for a random country, and how long
//                                         its list of applications can be

import { resources } from '../src/resources.js';
import { holdings } from '../src/holdings.js';
import { POST_LIMIT, applicationsOf, countGraphemes, writePost } from '../src/post.js';

const pickRandom = (items) => items[Math.floor(Math.random() * items.length)];
const holdingsOf = (resource) => resource.holdings ?? holdings.filter((holding) => holding.resource === resource.name);

const wantedName = process.argv.slice(2).join(' ');
const choices = resources.filter(({ name }) => !wantedName || name.toLowerCase() === wantedName.toLowerCase());
const resource = pickRandom(choices.filter((choice) => holdingsOf(choice).length));

if (resource) {
  const post = writePost(resource, pickRandom(holdingsOf(resource)), pickRandom(applicationsOf(resource)));
  console.log(`${post}\n\n(${countGraphemes(post)} of ${POST_LIMIT} characters)`);
  if (wantedName) {
    const longestWithout = Math.max(...holdingsOf(resource).map((holding) => countGraphemes(writePost(resource, holding, ''))));
    console.log(`(a list of up to ${POST_LIMIT - longestWithout} characters fits every country)`);
  }
} else {
  console.error(choices.length
    ? `No countries for “${wantedName}” yet: run tools/build-holdings.mjs.`
    : `No resource called “${wantedName}” in src/resources.js.`);
  process.exitCode = 1;
}
