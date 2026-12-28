# Does the fix step do anything? Rules for a first check

> **Playing the game, or doing a reading or listening test? Please stop here and come back after you finish.** This page gives away what we are testing. If you have already read it, please tell us.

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

- **Room for 105B to answer (Dec 27).** The first run got no usable suggestion, because 105B used all of its 500 tokens to think. We gave it 4,000 tokens, asked for low effort, left its temperature at the default, and said more clearly that the extra sentence is removed. We also raised the spending cap from Rs 4.20 to Rs 20. No clip existed yet.
- **Pause before the line (Dec 27).** On two of the three lines, 105B wrote its extra sentence without a full stop or exclamation mark. The voice then ran straight into the line and left no pause to cut at, so all 3 takes failed. The words were right each time. The script now adds the missing mark, and those two clips were made again from the same suggestions. The other clips were kept.

Prism also read each line without sound. That was not in the rule and decided nothing.

## Result (Dec 27)

| Line | Wanted | Before: heard as | After: heard as | Closer to the wanted feeling |
|---|---|---|---|---|
| उसने मुझे सब बता दिया! | happy | angry | **happy** | after |
| देखो कौन आया है! | angry | happy | can't tell | no difference |
| गाड़ी चल पड़ी! | scared | **scared** | can't tell | no difference |

"After" was closer in 1 of 3 pairs. By the rule, **we don't build the fix step this way.** Each version got its feeling across once. If every pair were a coin flip, 0 or 1 of 3 would come up half the time, so this doesn't show that the method can't work.

- In the one pair where "after" was closer, Prism did not see a clash: it read the words as happy (64%). 105B had read them as angry. We noticed this afterwards, and it is one line.
- **The test was not perfectly blind.** Every "after" clip starts with about 0.1 s of silence, and every "before" clip starts at once. We measured this only after the answers were in. The listener was not told.
- The page showed the wanted feeling below the two clips, and offered only two feelings and "can't tell".
- This was Bulbul v4 Flash, which has no emotion setting. It says nothing about voices that have one.
