# Does the fix step do anything? Rules for a first check

Written on 2026-12-27, before any of these clips was made.

**Question.** When the words of a line pull away from the feeling you want, can Sarvam 105B suggest a change that makes Bulbul v4 Flash sound more like that feeling?

**Clips.** 3 lines in [lines.json](lines.json), fixed before any voice spoke them. The words and the speaker are the same in both versions of a line.

- **Before:** the line alone, with Bulbul's default settings.
- **After:** 105B's first usable suggestion. It may add a sentence before the line (cut off afterwards) and set pace, pitch and temperature. It may also propose new words, but we only write those down, because different words would give the pair away.

Each version keeps its first take with exactly the right words, at most 3 takes. No take is chosen or redone because of how it sounds. All clips get the same trim and loudness.

**Listening.** One listener, the builder. The pairs come in random order, and so do the two clips in each pair. For each clip: which feeling do you hear? For each pair: which one is closer to the wanted feeling, or is there no difference? The listener does not see the suggestions first.

**What we do with it**

| "After" is closer in | Decision |
|---|---|
| 3 of 3 pairs | Build the fix step this way |
| 2 of 3 | Build it, but call it something to try, not a fix |
| 0 or 1 of 3 | Don't build it this way. The tool suggests new words or another voice |

"No difference" counts as not closer.

**What this can't show.** Coin flips would give 3 of 3 one time in 8. One listener and three lines are a reason to go on or to stop, and not a result. This check is never quoted as proof that the fix works.

## Changes made before anyone listened

- **Pause before the line (Dec 27).** On two of the three lines, 105B wrote its extra sentence without a full stop or exclamation mark. The voice then ran straight into the line and left no pause to cut at, so all 3 takes failed. The words were right each time. The script now adds the missing mark, and those two clips were made again from the same suggestions. The other clips were kept.
