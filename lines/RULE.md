# Rules for the control test

> **Playing the game, or doing a reading or listening test? Please stop here and come back after you finish.** This page gives away what we are testing. If you have already read it, please tell us.

Written on 2026-12-25, before any control clip was made or heard.

**What it is.** 6 lines, each spoken twice with exactly the same words and a different emotion. One listener. A line counts only if both of its clips are right. "Can't tell" is wrong.

**Why a voice model and not a person.** A human recording was planned as the control. None arrived. A Sarvam voice model that is also in the final comparison stands in for it. That is weaker, and these rules limit the damage.

1. The result decides only whether the game goes ahead. It never decides which lines, emotions or voices are kept.
2. The emotion pairs in the final game are fixed now: happy or angry, and happy or scared. Neither is dropped or added because of how a voice did.
3. The final lines are new. They are chosen and committed before anyone hears any voice speak them. After that, a line is replaced only if a clip gets the words wrong, and then for every voice.
4. 5 or 6 lines right: at least one voice can make these meanings clear, so the game goes ahead.
5. 4 lines right: unclear. A second person listens.
6. 0 to 3 lines right: this does not show whether the lines or the voice failed. It is reported that way.

## Shortcut check, also fixed before any clip was made

A right answer should come from how the voice sounds, not from a shortcut.

1. **Wording.** A language model reads each line with no audio and picks an emotion 10 times, with the two choices in both orders. A line is flagged if it picks the same emotion 8 or more times.
2. **Loudness and length.** For each pair of emotions, we ask if "the louder clip" or "the longer clip" is the same emotion on all 3 of its lines. That is flagged. It happens by luck 1 time in 4 for each check, so a flag is a warning and not proof.
3. We also try to name the emotion of each clip from loudness or length alone, using a cut-off learned from the other lines. 10 or more of 12 right is flagged.
4. Loudness and speed are also part of real emotion. So a flag leads to a change in how all clips are prepared, for every voice alike. It never removes an emotion.

## The final 24 lines, fixed before any voice spoke them

1. The lines, speakers and leads are in `final.json`. 12 lines pair happy with angry and 12 pair happy with scared.
2. One male and one female speaker take 12 lines each, 6 from each pair. A line keeps its speaker for both emotions and both voice models. Speakers were drawn at random after matching lines by lean.
3. Male and female speakers are never compared, because they speak different lines.
4. 74 lines were scored to find these. Only 11 of all 74 were close to even (3 to 7 out of 10), and 4 of the final 24 lean fully one way. That is why every line is recorded in both emotions.

## Go or stop: the lead sentence test, fixed before these clips were made

After the first control with one listener, the same 6 lines are made again with a lead sentence. The lead is cut off. (Details about the unreleased voice taken out on 2026-12-29.)

The first draft of this rule needed 5 of 6 lines right from one listener. We checked it and dropped it: a voice understood 70% of the time per clip would pass only 10% of the time, and a player who guesses but works out the second clip from the first would pass 11%.

1. Only new listeners count: Hindi speakers who have not heard any clip. The builder does not count.
2. We count clips and not lines. "Can't tell" is wrong. Every listener who finishes all 12 counts, in the order they started.
3. After 3 listeners (36 answers): **25 or more right = go. 20 or fewer = stop.**
4. 21 to 24: two more listeners. After 5 (60 answers): **39 or more = go. Fewer = stop.**
5. Go means the 96 final clips are made with this method. Stop means they are not made with it.

How often this rule is wrong, by simulation: guessing passes 2% of the time, or 7% if the player works out second clips from first ones. Always following the words never passes. A voice understood 70% of the time is stopped 25% of the time, and one understood 80% is stopped 2% of the time.

A pair of clips that is nearly identical in pitch, length and loudness is reported before anyone scores it, but it stays in the count.

### If fewer than 3 new listeners finish by 9 PM IST on Dec 26

Added on 2026-12-25, before anyone looked at a score from the lead sentence clips.

The 96 final clips are made anyway, with the same method, and nobody looks at the partial scores first. The README will say that this check was not finished. If the test says stop, no final clips are made with this method, and we publish what we learned with the test clips.

## Which way the words lean: the reading test, fixed before anyone read or heard the final lines

1. Readers see the 24 final lines with no sound, in random order, and pick one of the two emotions or "Kuch bhi ho sakta hai" (it could be either).
2. Readers and listeners are different people. Someone who has heard the final lines does not count as a reader, and someone who has read them does not count as a listener. The site checks this by browser, so it cannot catch a person who changes phones.
3. Only readers who finish all 24 lines and get two easy Hindi questions right are counted.
4. A line leans toward an emotion if at least 80% of counted readers picked it. "It could be either" counts against leaning. Every other line is "even".
5. This needs at least 8 readers when the test closes. With fewer, the language model's readings in `final.json` are used and the results page says so: under 25% or over 75% is a lean.
6. The source is chosen by the number of readers only, never by which one gives the better headline.
7. Headline number, for each voice: on lines that lean, in the version where the voice goes against the words, how often listeners picked the voice's emotion. "Can't tell" counts as no.

### Fallback headline, wording and a human round

Added on 2026-12-25, after the reading link was sent out and before anyone looked at a reading or a score on the final lines. The reason is a simulation with made-up readers, not real answers: with 8 readers the 80% bar really means 7 of 8, so a line that 80% of people feel would pass only half the time.

1. The 80% bar stays. We now aim for 10 counted readers. All counted readers at closing time are used, however many there are.
2. If 8 or more lines lean, the headline number is the one in point 7 above.
3. If fewer than 8 lines lean, the headline number is how far the answers moved with the voice, on all 24 lines: the share of answers that said happy when the voice was happy, minus the share that said happy when it was not. Both versions have the same words, so the pull of the words cancels out. The leaning lines are still shown as counts.
4. The choice depends only on how many lines lean. Both numbers are shown on the page either way.
5. Wording: "On N lines, readers agreed on the emotion. We asked the voice for the other one. Listeners followed the voice X of Y times." If the language model decided the lean, the page says that instead of "readers". The next sentence is always: "We don't know how often they would follow a person on these lines." The page also shows how many followed the words and how many could not tell. It never says that a voice failed or was at fault.
6. The two voices are shown side by side, because they speak the same lines. A gap between them can come from the voice or from how it was prompted.

**Human round, only if a recording arrives by 12 noon IST on Dec 27.** One Hindi speaker records the 6 old test lines in both emotions, with the same lead sentences. The clips get the same cut, trim and loudness. After clip 24, when all 24 answers are saved, a listener may play 6 more: 3 by the person and 3 by the new model, one version of each line, shared out evenly. Anyone who heard the old clips skips it. The result is always shown apart from the main numbers and changes none of them. It is one person's acting on different lines, and the page says so. With no recording by then, there is no human round.

## Takes, retakes and dropped lines, fixed before any final clip was made

1. Each clip gets up to 3 takes. The first take that passes is kept.
2. Only three faults fail a take, the same for both voices: Saaras does not hear exactly the words of the line, there is no pause to cut at, or words land on the wrong side of the cut. An error that returns no audio is not a take.
3. A weak or wrong emotion, a nearly identical pair, or a warning about length, loudness or silence never causes a retake. Nearly identical pairs stay in and are listed. Nearly identical means less than 1 semitone apart in middle pitch and less than 5% apart in length. Loudness does not count, because every finished clip is set to the same loudness. Trimming or loudness can only be changed for all clips at once, from the same recordings.
4. A finished file that fails the word check is checked once more. If it fails again, that take has failed.
5. Nobody listens to a final clip until all of them are made and the fingerprint of the answer key is committed.
6. If all 3 takes of any clip fail, its whole line is dropped, for both voices and both emotions. It is not replaced, because nobody has read a new line. If more than 4 lines drop, we stop and say so. This takes the place of the earlier point about replacing a line.
7. We publish the takes used by voice and emotion, the reason for each failed take, and the headline again using only lines where all four clips were first takes.

### The order of counting

1. Lines are dropped first. The set of lines is then final, before the first listener starts. No line is dropped after that.
2. When the test closes, the lean of each remaining line is read off: from people if there are 8 or more counted readers, otherwise from the language model. Readings of dropped lines are ignored.
3. Then the leaning lines are counted, among the remaining lines only. 8 or more: the planned headline. Fewer than 8: the fallback headline, on all remaining lines. The number stays 8 even if lines were dropped.
4. The page says how many lines were dropped, and which.

### Settings, and what a gap between the voices means

1. Flash runs at 0.6, its documented default for temperature. Sarvam's API reference says this setting controls both randomness and expressiveness, and that higher values can introduce artifacts. It is not changed after this. (One detail about the unreleased voice taken out on 2026-12-29.)
2. This sentence stands right next to the headline: "Both voices spoke the same lines after the same lead sentence. Apart from that, each was used with the controls it offers, and those are not the same. A gap between them shows what each voice does with its own controls, not which voice is better at emotion by itself." (Reworded on 2026-12-29, to take out details about the unreleased voice.)
3. In the game each voice is used in one way only. Other settings are not tested. (Reworded on 2026-12-29, for the same reason.)

## The 12-clip check ended without a result

Added on 2026-12-25 at about 5 PM IST. Nobody has seen a score from the 12 lead sentence clips. The builder never ran the score query, and the scores will not be opened.

Four people finished the 12 clips today. Everyone had been given the same link. One of them was the builder, and one had been sitting with the builder and may have heard clips before. The records could not be matched to people, so nobody could be shown to be a new listener. None of them count.

The rule above was to wait until 9 PM on Dec 26. We end the check a day early instead, so this is a change to that rule. What follows is the same as if too few people had finished: the 96 clips are made with the same method, and the README says the check was not finished. **No new listener has confirmed that these clips carry emotion.** The first check below takes over that job.

## First check: does a voice carry any emotion at all?

Added on 2026-12-25, before any final clip was made. A simulation with made-up listeners showed why it is needed: if a voice carried no emotion and people only guessed, they would still "follow the voice" about half the time, and that could pass for a finding.

1. For each voice, on all remaining lines, we take each finished listener's share of happy answers when the voice was happy, minus their share when it was not. If a listener ignores the voice, this is 0 on average, whatever the words are.
2. A voice passes if the whole likely range (95%, over listeners) is above 0. This needs at least 6 finished listeners.
3. **If neither voice passes,** the page opens with: "We could not show that either voice got any emotion across." The headline numbers move below it, are called "not a finding about the voices", and the voices are not compared.
4. **If one voice passes,** the page opens by saying which one did and which one did not. The voices are still compared, by the rules above.
5. Not passing does not prove that a voice carries no emotion. With 12 listeners, a voice understood 60% of the time would pass only about 6 times in 10. One understood 70% of the time would nearly always pass. The page shows the range.
6. Next to the headline the page always says: "Someone who guessed between the two emotions would follow the voice about half the time."

## Personal links

Added on 2026-12-25, for the final game. Everyone gets a link with their own code.

1. Only codes on the list count. Codes for testing never count.
2. For each code, only one run counts: the first one to give an answer. Later runs on the same code are left out, whoever plays them. The page says how many were left out.
3. The site stores the code and no name. The list of who got which code is private.
4. This cannot catch a person who forwards the link before playing. So each link is sent to one person, with a request to play alone and not to forward it.
5. This repo is public, and the lines and the idea behind the test can be read here before playing. The README opens with a warning, and people invited from the hackathon are asked not to look until they finish. Anyone who says they looked first is left out, whatever they answered. We can't detect people who don't say so.

## Each voice is judged on its own

Added on 2026-12-26, after the 96 final clips were made and before anyone listened to one. This changes how the results are read. It does not change the lines, the clips, who counts or how answers are counted.

**Why.** We simulated the test with made-up listeners, using the real clip assignment and the real statistics (`scripts/power.mjs`). With 12 listeners and the 13 leaning lines the language model found, the gap between the two voices on the headline number would have to be about 35 points or more to be found 8 times in 10. With fewer leaning lines it would have to be bigger. A smaller gap would usually be missed. So a contest between the voices is a question this test can rarely answer. How alike the answers of one listener are is a guess in that simulation, because nobody had played yet.

1. The question "Can an AI voice beat its own words?" gets a separate answer for each voice.
2. The first check comes first, unchanged.
3. Then the headline number for each voice, unchanged, now with a likely range. On the leaning lines, where the voice goes against the words, each finished listener gets +1 for following the voice, -1 for following the words and 0 for "can't tell", averaged. The range is 95%, over listeners, and needs at least 6 of them.
4. If the whole range is above 0 and the voice passed the first check, the page says the voice beat its words. If the whole range is below 0, it says the words beat the voice. Otherwise it says we can't tell which won.
5. If fewer than 8 lines lean, the fallback headline is used as before. Its range is the one from the first check, and the page does not say that a voice beat its words.
6. The voices are compared once, at the end of the page: how often each was understood, on all remaining lines. A gap is called real only if the whole likely range is on one side. If neither voice passes the first check, they are not compared.
7. This replaces the earlier comparisons between the voices on the headline and fallback numbers. Two comparisons would also have raised the chance of calling a gap real by luck.
8. In the simulation, a voice understood 80% of the time was said to beat its words in only about 5 to 7 studies out of 10. So "we can't tell" does not mean that the words won.

### A voice that fails the first check gets no verdict

Added on 2026-12-26, before any personal listener link was sent and before anyone was counted. A review of the results page found two ways it could mislead. "Can't tell" counts as not understood, and guessing gets about half right. So a voice that people only guessed at could be called "understood more often" than a voice that got some emotion across. The page could also say "the words beat this voice" right after saying that its numbers are not a finding.

1. A voice that does not pass the first check gets its counts only. The page does not say that it beat its words, that the words won, or that we can't tell.
2. The two voices are compared only if both pass the first check. If one passes, the page says which one, and stops there.
3. This replaces "the voices are still compared" in point 4 of the first check, and it narrows points 4 and 6 above.
4. Next to each likely range, the page shows how many listeners it rests on.

### The answer is about these lines only

Added on 2026-12-26, before any personal listener link was sent and before anyone was counted.

1. The likely ranges are built from differences between listeners. They do not cover differences between lines. A few odd lines can pull the result, and other lines could give another result. In a simulation with 12 made-up listeners, a voice that people followed 95% of the time on 5 odd leaning lines, and only guessed at on all other lines, was still said to beat its words in about 4 studies out of 10. That simulation is not in this repo.
2. So the page says "On these N lines, this voice beat its words" or "On these N lines, the words beat this voice", and says next to it what the ranges leave out.
3. Each line gets only about 3 answers per voice where the voice goes against the words. The page lists every line, but we don't draw conclusions from single lines.

## Playing after counting closes

Added on 2026-12-26, before any personal listener link was sent and before anyone was counted.

Counting closes at 6 PM IST on Dec 29. After that, anyone who can open the game can still play it. Those runs are kept apart and never count, with or without a personal link. A run that was started before closing stops at closing: its earlier answers stay in the results, and nothing is added.

## Late play is off, and some clips are gone

Added on 2026-12-29. It changes nothing about who counts.

We asked Sarvam if audio made with its unreleased model may be public, and had no answer in time. So on Dec 29 we took the game's 96 clips and 24 older test clips out of this repo. The game's Bulbul v4 Flash clips went too, because taking out only the others would show which voice is which. That version went online only after counting had closed, so every counted player could hear every clip. Without them the game can't be played, so late play, described just above, is off.

## The scores of the unreleased voice are held back

Added on 2026-12-29, at about 3 PM, before counting closed and before anyone opened the results. Five people had finished, which is too few for a finding. It changes no counting rule and nothing about who counts.

Sarvam asked its beta testers to keep the unreleased model to themselves for now. Scores of that voice are about the model too, so until Sarvam says yes we do not publish:

1. its scores and take counts, and any comparison with Bulbul v4 Flash
2. the answer key, because it has the exact text we sent to that voice. Its fingerprint in `final-key.sha256` stays public, so anyone can check a later key against it.

We don't know how either voice scored in the game. What we do know about two listeners is written below, under "How listeners were found", and it is not split by voice. We do know how the unreleased voice did in an earlier small check with one listener, the builder. Those numbers are held back too. Sarvam gets all the numbers with our submission. The README gets the number of listeners and the counts for Flash. The earlier numbers leave the current version on the evening of Dec 29. Old versions in the project's history still have them.

This is an exception to every place in this file that says we publish the results, the takes or the key.

Added later the same afternoon, still before counting closed, and put online that evening: we also took out how that voice is told what to do and which settings it takes, and the lists that name its clips (nearly identical pairs, clips everyone missed). Places in this file that lost such a detail say so. The results page shows how many people played, finished and were left out, and no scores.

## The last screen says more

Added on 2026-12-27, after one listener had finished. That listener's recording showed that the game ended with a score and nothing else. The last screen now says why we ask and when the results open. It appears only after the 24th answer, so it can't change any answer.

## How listeners were found, and who is left out

Added on 2026-12-28, after 4 people had finished and before counting closed. Nobody had opened the results. We do know one listener's total score, because they told us, and we have a screen recording of another listener's game.

1. Listeners are friends of the builder and other builders from the hackathon's Discord. In return, we offered to try the builders' projects or to send notes on them. The offer did not depend on their answers.
2. Listeners knew that they were helping a test. Friends were told that the voices are AI. The builders came from Sarvam's own Discord, so they could guess it. All of them may have listened more carefully than other people would.
3. The rule for spoilers stays: anyone who says they read more of this repo than the warning before playing is left out, whatever they answered. The site can't do this by itself, so we do it by hand, by the code of their link. The README will say how many were left out this way.
4. On 2026-12-28 another builder posted publicly how "Test your own line" works. The post does not mention the 24 lines, so reading it does not leave anyone out of the game.
5. Our test in "Test your own line" only works with people who don't know how it is set up. If a counted person tells us they knew, we can't tell which answers are theirs. Then we publish the counts of that test and no verdict.
6. On 2026-12-28 one personal link was posted in public by mistake. A run on that link counts only if one person confirms that they were the first to use it, played alone and had not read more of this repo than the warning. Otherwise it is left out. This is an exception to point 2 of "Personal links", for this one link, and we apply it by hand.

On the same day the results page got a label. Below 6 finished players, the words "not a finding" now stand on every bar, every table of answers and every clip that everyone missed, and not only at the top. No number changed, and point 6 is the only new exception to the rules for counting the game.

### A public comment about the voices

A dated note, written on 2026-12-28, before anyone opened the results. It changes no rule.

At 2:59 PM that day, a player wrote in the hackathon's public channel that the AI voice sounded fairly neutral on several lines, especially where it was meant to convey anger or fear. The comment names no line. By then 4 counted listeners had finished, all on 2026-12-27, and one more was partway through on their own link. Anyone who finishes later may have read the comment, and it could change what they expect to hear.

Who counts is still decided only by the rules above. If anyone finishes after the comment, the README and our submission will say how many, right next to the result. They will also say that without those people only 4 had finished, which is too few for a finding.

## What 6 listeners can't rule out

Added on 2026-12-28, after 4 people had finished and before anyone opened the results. This section changes no rule. We ran the real counting code on made-up games with 6 listeners, 3,000 games for each kind of listener group. That simulation is not in this repo.

1. **A result can still be luck.** When neither voice carried any emotion, the page still said that a voice got some emotion across in 1 to 7 of 100 games for most groups, and in about 13 of 100 when single clips sounded very odd by chance. When the voice and the words were equally strong, it said that a voice beat its words in 2 to 7 of 100 games for most groups. That rose to about 18 of 100 when most listeners followed the voice or couldn't tell, and a few always followed the words. We only know this for the groups we tried. Others could give more.
2. **A range with no width is not certainty.** If all 6 listeners get the same score, the page shows a range such as "between 100 and 100". That only means that these 6 scored the same. Even if they had been picked at random, which they were not, as many as 46 of 100 people could score differently, and 6 equal scores would still come up 1 time in 40.
