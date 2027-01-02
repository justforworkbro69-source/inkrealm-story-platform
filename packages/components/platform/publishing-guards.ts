/**
 * Shared author-publishing guards and prominent review-submission copy.
 * Used by the reader/creator app, Writer's Studio, and their server functions so
 * every Publish / Schedule control gives the same unmistakable guidance.
 */

/** Exact notice displayed when an author tries to publish before submitting the story for review. */
export const SUBMIT_STORY_BEFORE_PUBLISH_NOTICE =
  'We are sorry, please submit your story for review before publishing the chapter.';

export const SUBMIT_FOR_REVIEW_BUTTON_LABEL = 'Submit Story for Review';

export const SUBMIT_FOR_REVIEW_HEADING =
  'Submit your story for review before publishing any chapter';

export const SUBMIT_FOR_REVIEW_COPY =
  'INKREALM reviews every story and its first chapter before they go public. ' +
  'Save your story details, cover, genres and Chapter 1, then press Submit Story for Review. ' +
  'Chapter publishing and scheduled releases stay locked until your story has been submitted for review and approved.';

export const SUBMIT_FOR_REVIEW_STEPS =
  'How it works: 1) Complete your story details and Chapter 1 → 2) Submit Story for Review → ' +
  '3) After approval and publication, use Publish Chapter or Schedule Chapter Publishing to release the rest of your chapters.';

const UNSUBMITTED_STORY_STATUSES = new Set(['Draft', 'Rejected', 'Archived']);

/**
 * True when a story has not yet been submitted for moderation review (or was
 * rejected and needs to be resubmitted). A permanent `storyId` is issued on
 * first submission, so an empty one also means the story was never submitted.
 */
export function storyNeedsReviewSubmission(
  status?: string | null,
  permanentStoryId?: string | null,
): boolean {
  if (permanentStoryId !== undefined && permanentStoryId !== null && !String(permanentStoryId).trim()) {
    return true;
  }
  if (!status) return true;
  return UNSUBMITTED_STORY_STATUSES.has(status);
}
