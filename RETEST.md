# How the retest works

You change how a line is spoken, and you want to know whether people now hear the feeling you meant. "2 of 6 friends got it, now 5 of 6" can't tell you that, for three reasons.

1. **Luck.** Even with 12 different people, a split of 2 of 6 against 5 of 6 comes up 24% of the time when nothing has changed.
2. **Memory.** If the same friends listen twice, they already know the line and may know the answer.
3. **Picking bad scores.** You fix the lines that scored low, and low scores often rise by themselves. Take a line that half of all people understand. If it scored 2 of 6, a second test of the *same* clip beats that score 66% of the time.

## The design

1. **Old and new are tested together, in one link.** The old version is tested again next to the new one. An earlier score is never used as the "before" number.
2. **Every listener is new.** Anyone who heard one of these lines before can listen, but isn't counted.
3. **Each person hears every line once,** half in the old version and half in the new one. The halves are drawn at random, and the next person gets the opposite halves. Nobody is told that there are two versions.
4. **The number of people is chosen before the link goes out.** No scores show until that many have finished, because stopping when the numbers look good gives false wins.
5. **Tries are counted.** If this is the third change you have tested on a line, the result says so. Try often enough and one will win by luck.

If you have few friends to ask, don't use them up on the old version alone. Go straight to old against new.

## How many people

The chance of finding a real improvement, from made-up listeners (`node scripts/retest-power.mjs`):

| Lines | People | Big jump, about 33% to 83% | Medium jump, about 50% to 80% |
|---|---|---|---|
| 1 | 8 | 10% | 3% |
| 1 | 36 | 84% | 36% |
| 4 | 8 | 66% | 26% |
| 4 | 10 | 80% | 36% |
| **6** | **8** | **90%** | **46%** |
| 8 | 12 | 100% | 85% |

**The standard test is 6 lines and 8 people.** It usually finds a big jump and misses about half of the medium ones. With one line, 8 people is the smallest number where luck can be ruled out at all, and only if 0 of 4 understood the old version and 4 of 4 the new one.

The made-up listeners differ from each other, and so do the lines. Real people may differ more, so treat these numbers as a guide.

## What the result screen may say

| Situation | Words on the screen |
|---|---|
| The chosen number isn't reached | "5 of 8 people have finished. Scores open at 8." |
| Closed early, or fewer than 8 people, or fewer than 4 lines | "New version: 7 of 9 answers right. Old version: 4 of 9. 3 people answered, which is too few to say if the change helped." |
| Enough people, clear gap | "People understood the new version more often: 20 of 24 answers, against 11 of 24 for the old one. Luck alone makes a gap this big less than 1 time in 20." |
| Enough people, no clear gap | "No clear difference: 16 of 24 for the new version, 13 of 24 for the old one. The change may still help a little. A test this small often misses that." |
| Enough people, old version ahead | "People understood the old version more often. Keep the old one." With the counts and the same luck sentence. |

Under every result: "This is about these lines and these listeners."

The screen never says "fixed" or "proven", never shows a percentage below 20 people, and never names a winner for a single line.
