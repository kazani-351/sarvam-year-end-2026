# Hands-on feedback for Sarvam

> **Playing the game, or doing a reading or listening test? Please stop here and come back after you finish.** This page gives away what we are testing. If you have already read it, please tell us.

From building "Matlab Kya Tha?", a blind Hindi listening test, and "Test your own line", between Dec 25 and 27, 2026. Our listener results are not in here. They open on Dec 29 at 6 PM.

## Sarvam's latest TTS model
1. **An emotion tag alone was hard to hear.** In our first small check, one listener (me, the builder) heard 12 clips with a tag and nothing else, and understood 5 of them. When the words suggested a different emotion, I got 1 of 6. One person is a hint and not a result.
2. **Please add a field for context that is not spoken.** We put a sentence before each line to set the mood, and then cut it off. The voice sometimes ran straight into the line and left no pause to cut at. That happened in 4 of 54 takes, and in 1 of 51 with Bulbul v4 Flash.
3. **The words were almost always right.** Saaras heard a wrong word in 2 of 54 takes, and in 2 of 51 with Flash.

## Bulbul v4 Flash
4. **There is no setting for emotion.** We let Sarvam 105B choose a lead sentence, pace, pitch and temperature for 3 lines. One listener (me again) found the new version closer to the wanted feeling in 1 of 3. A simple "warm" or "firm" setting would help people who write payment and delivery calls.

## Sarvam 105B
5. **The docs and the API disagree about turning thinking off.** The chat completions page says `reasoning_effort: null` turns it off. On `/v2/chat/completions` it still thought for 498 tokens. `"none"` does turn it off, and `null` works on `/v1`. Request IDs from Dec 27: 20261227_1a344c5f-4fba-422b-acd4-4394a9b8ff5c (null) and 20261227_e703720a-d604-4e53-9f70-fdd3ea7a0748 ("none").
6. **When thinking uses up `max_tokens`, `content` is null.** `finish_reason` says "length", but nothing says that thinking took all the tokens. A short warning would have saved us a failed run.
7. **Rewording Hindi needs thinking.** With thinking off, the new lines were almost the same as the old ones. With it on they were useful, but took 10 to 15 seconds.

## Prism
8. **It is fast and useful.** An answer took about 0.1 seconds, so we use it when people check a line.
9. **As a safety check it was good, but strict once.** It stopped all 5 bad lines we tried. It let 7 of 8 normal lines through, and refused "आपका खाता आज बंद हो रहा है, शाखा में आइए।"

## Saaras
10. **It is good enough to check a voice automatically.** In ten languages it heard 38 of 40 short clips word for word.
