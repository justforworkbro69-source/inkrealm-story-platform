#!/usr/bin/env node
/**
 * Regression guard for the author review-to-publish controls:
 * - Publish Chapter and Schedule Chapter Publishing are rendered side by side
 * - Submit Story for Review is prominent with clear explanatory copy
 * - Clicking Publish/Schedule before submitting the story shows the exact notice,
 *   and the server functions enforce the same guard
 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const guards = read('packages/components/platform/publishing-guards.ts');
const studioRoute = read('apps/inkrealm-writer-s-studio/src/routes/novel.$storyId.tsx');
const studioFunctions = read('apps/inkrealm-writer-s-studio/src/lib/studio.functions.ts');
const readerRoute = read('apps/inkrealm-read-create/src/routes/index.tsx');
const readerFunctions = read('apps/inkrealm-read-create/src/lib/stories.functions.ts');
const has = (source, pattern, message) => assert.match(source, pattern, message);

has(
  guards,
  /We are sorry, please submit your story for review before publishing the chapter\./,
  'Shared notice must match the required submit-before-publish message',
);
has(guards, /storyNeedsReviewSubmission/, 'Shared guard must detect stories not yet submitted for review');

for (const [name, source] of [['Writer Studio', studioRoute], ['Reader/Creator app', readerRoute]]) {
  has(source, /Publish Chapter/, `${name} must show a Publish Chapter button`);
  has(source, /Schedule Chapter Publishing/, `${name} must show a Schedule Chapter Publishing button`);
  has(
    source,
    /Publish Chapter[\s\S]{0,400}Schedule Chapter Publishing/,
    `${name} must place Schedule Chapter Publishing next to Publish Chapter`,
  );
  has(source, /SUBMIT_STORY_BEFORE_PUBLISH_NOTICE/, `${name} must use the shared notice on publish`);
  has(source, /toast\.error\(SUBMIT_STORY_BEFORE_PUBLISH_NOTICE\)/, `${name} must show the notice as a notification`);
  has(source, /SUBMIT_FOR_REVIEW_HEADING/, `${name} must show clear review-submission copy`);
  has(source, /SUBMIT_FOR_REVIEW_COPY/, `${name} must explain why submission is required`);
  has(source, /SUBMIT_FOR_REVIEW_STEPS/, `${name} must show step-by-step submission guidance`);
  has(source, /blockIfNotSubmitted/, `${name} must guard publish and schedule actions before submission`);
}

for (const [name, source] of [['studio.functions', studioFunctions], ['stories.functions', readerFunctions]]) {
  has(source, /SUBMIT_STORY_BEFORE_PUBLISH_NOTICE/, `${name} must import the shared notice`);
  has(
    source,
    /storyNeedsReviewSubmission\([^)]*\)[^\n]*SUBMIT_STORY_BEFORE_PUBLISH_NOTICE/,
    `${name} must reject chapter publishing/scheduling before the story is submitted for review`,
  );
}

console.log('Publish/schedule and submit-for-review control checks passed.');
