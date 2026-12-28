# How the retest works

> **Playing the game, or doing a reading or listening test? Please stop here and come back after you finish.** This page gives away what we are testing. If you have already read it, please tell us.

This is the design behind **Test your own line**, at [/tool/](https://matlab-kya-tha.kazani.workers.dev/tool/). The code is in [src/retest.js](src/retest.js) and [src/tool.js](src/tool.js).

You change how a line is spoken, and you want to know whether people now hear the feeling you meant. "2 of 6 friends got it, now 5 of 6" can't tell you that, for three reasons.

1. **Luck.** Even with 12 different people, a split of 2 of 6 against 5 of 6 comes up 24% of the time when nothing has changed.
2. **Memory.** If the same friends listen twice, they already know the line and may know the answer.
3. **Picking bad scores.** You fix the lines that scored low, and low scores often rise by themselves. Take a line that half of all people understand. If it scored 2 of 6, a second test of the *same* clip beats that score 66% of the time.

## The design

1. **Old and new are tested together, in one link.** The old version is tested again next to the new one. An earlier score is never used as the "before" number.
2. **Every listener is new.** Anyone who heard one of these lines before can listen, but isn't counted.
3. **Each person hears every line once,** half in the old version and half in the new one. The halves are drawn at random, and the next person gets the opposite halves. Nobody is told that there are two versions. When every place is taken but someone hasn't finished, the next new person gets the same halves as them, and the first of the two to finish counts. Only complete pairs of people are counted. Otherwise some lines would be heard more often in one version.
4. **The number of people is chosen before the link goes out.** No scores show until that many are counted, because stopping when the numbers look good gives false wins.
5. **Tries are counted.** If this is the third change you have tested on a line, the result says so. Try often enough and one will win by luck.

If you have few friends to ask, don't use them up on the old version alone. Go straight to old against new.

## How many people

The chance of finding a real improvement, from made-up listeners (`node scripts/retest-power.mjs`):

| Lines | People | Big jump, about 33% to 83% | Medium jump, about 50% to 80% |
|---|---|---|---|
| 1 | 8 | 10% | 3% |
| 1 | 36 | 84% | 36% |
| 4 | 8 | 64% | 26% |
| 4 | 10 | 78% | 36% |
| **6** | **8** | **90%** | **47%** |
| 8 | 12 | 100% | 86% |

**The standard test is 6 lines and 8 people.** It usually finds a big jump and misses about half of the medium ones. One line is never enough for a verdict. Split 8 people into two equal groups, and luck can be ruled out only if 0 of 4 understood the old version and 4 of 4 the new one.

In the rows with 4 or more lines, the made-up listeners differ from each other, and so do the lines. In the one-line rows everyone is the same. Real people may differ more, so treat these numbers as a guide.

## What the result screen may say

| Situation | Words on the screen |
|---|---|
| The chosen number isn't reached | "4 of 8 people counted so far. Scores open at 8." |
| Closed early, or fewer than 8 people | "New version: 9 of 12 answers right. Old version: 5 of 12. 4 people counted, which is too few to say if the change helped." |
| Fewer than 4 lines | The same counts, then "With so few lines, this can't show if the change helped." |
| Enough people, clear gap | "People understood the new version more often. 20 of 24 answers right, against 11 of 24 for the old one. Luck alone makes a gap this big less than 1 time in 20." |
| Enough people, no clear gap | "No clear difference: 16 of 24 for the new version, 13 of 24 for the old one. The change may still help a little. A test this small often misses that." |
| Enough people, old version ahead | "People understood the old version more often. Keep the old one." With the counts and the same luck sentence. |

Under every result: "This is about these lines and these listeners. The tool can't tell if one person answered twice from two devices."

That is a real limit. The tool takes people at their word when they say they are new. Someone who wants to spoil a test can.

The screen never says "fixed" or "proven", never shows a percentage below 20 people, and never names a winner for a single line.
