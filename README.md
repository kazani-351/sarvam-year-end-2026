# Matlab Kya Tha?

**Can an AI voice beat its own words?** A blind listening test for AI voices in Hindi, and a tool that runs the same kind of test on your own lines.

**[Test your own line](https://matlab-kya-tha.kazani.workers.dev/tool/)** | **[Video](https://drive.google.com/file/d/15dwG1LsjEZlQBVgfslBmAd1iKN-0elhl/view?usp=sharing)** | [Feedback for Sarvam](FEEDBACK.md)

> **Did someone send you a listening test? Do that before you read on.** This page, `RETEST.md`, `FEEDBACK.md` and the `lines/` and `probe/` folders give away the lines and what we are testing.

You read a line, hear it spoken, and choose how the speaker felt. The words stay the same. Only the voice tells you what was meant. Built for the Sarvam Year-End Hackathon 2026, Beta Testers track.

## Result: no finding

5 of the 6 listeners we needed finished before counting closed. One of the 5 finished after another player had described the voices in public, and may have read it. Without them only 4 had finished. Both numbers are too few, so this repo has no finding about either voice.

| Bulbul v4 Flash (not a finding) | Understood |
| --- | --- |
| All lines | 34 of 60 |
| The words pointed the same way as the voice | 12 of 18 |
| The words pointed neither way | 13 of 27 |
| The words pointed the other way | 9 of 15 |

Guessing between the two emotions gets about half right. "Can't tell" counts as not understood. A language model's readings of each line decide which way its words point.

These are counts and not a finding. They are for Bulbul v4 Flash only. The other voice is not released yet, so its scores are held back until Sarvam says they may be public. We decided that on Dec 29 before counting closed and before anyone opened the results ([lines/RULE.md](lines/RULE.md)). Sarvam gets all the numbers with our submission.

Our own test in the tool has 2 of the 8 people it needs. Its scores stay hidden until then, from us too.

**Why you can't play the game here.** Half of its clips were made with Sarvam's latest TTS model, which is not released yet. We asked Sarvam if audio made with it may be public and had no answer when we submitted, so the game stays closed. For the same reason we took the game's 96 clips and 24 older test clips out of this repo on Dec 29. That includes the game's Bulbul v4 Flash clips, because taking out only the others would show which voice is which. Earlier versions in the project's history still have all of them, without saying which voice speaks in which game clip. The two clips in `public/clips/example` are Flash and were not in the game. The tool uses only Bulbul v4 Flash and is open.

**Who listened.** Our 5 finished listeners were 2 friends and 3 other hackathon builders. We offered the builders to try their projects in return. They knew they were helping a test, and they knew or could guess that the voices were AI, so they may have listened more carefully than a stranger would. We asked the builders not to read the code first. Nobody told us that they had, so nobody was left out for that. We can't detect anyone who didn't say so.

**What could have influenced them.** Four people finished on Dec 27. On Dec 28 three things happened: another builder described the tool in public, we posted one personal link in public by mistake, and a player wrote in the same channel how the voices sounded on some of the lines. None of the first 4 can have seen these before finishing. The fifth finished on Dec 28 at 4:43 PM, after all three, so any of them could have influenced that game. One more person finished all 24 lines on the public link. That game is not counted, because somebody else had used the link first. The first run on it stopped after 5 answers. Nobody confirmed that it was theirs, so it is left out too.

**Run it yourself in a minute.** You need Node 24 or newer, and no key: `FAKE=1 node scripts/dev.mjs`, then open http://127.0.0.1:8791/tool/.

The answer key is held back too, because it has the exact text we sent to the unreleased voice. Its fingerprint is in [lines/final-key.sha256](lines/final-key.sha256), saved before anyone heard a clip. When we can publish the key, you can check that it did not change.

## Test your own line

**[Open the tool](https://matlab-kya-tha.kazani.workers.dev/tool/)**. It is for anyone who writes lines for an AI voice: payment reminders, delivery calls, voiceovers.

1. **Write.** Type up to six lines and pick the feeling each one should have. Prism says what the words alone suggest.
2. **Reword.** Sarvam 105B offers new wording. Prism scores each version and warns when the meaning may have changed. You choose.
3. **Speak.** Bulbul says the old and the new version. Saaras checks that every word is right.
4. **Send one link.** People listen without knowing that there are two versions. Each person hears every line once.
5. **See the result.** You get an answer only when enough people have finished. Below that you get counts, and the page says so.

**The box at the top** takes one line and shows how its words read: kind, plain or unfriendly. We tried the box on 30 new lines. We wrote down the expected answers first. It was right on 23, unsure on 7 and wrong on none. But it was unsure on 5 of the 10 unfriendly lines, so don't use it to check if a message is safe to send.

We first tried to change *how* the voice says a line. That failed a small blind check (1 of 3 pairs, [probe/RULE.md](probe/RULE.md)), so the tool changes the words. How the test works and what it may say is in [RETEST.md](RETEST.md).

It works in Hindi, English, Bengali, Gujarati, Kannada, Malayalam, Marathi, Punjabi, Tamil and Telugu. On Dec 27 we tried each one with two voices and two sentences, and Saaras heard 38 of 40 clips word for word. You can repeat that with `node scripts/languages.mjs`, which needs a key. Nobody who speaks the other languages has checked the suggested wording yet.

People can make a test only while the day's credit limit lasts. A maker can delete a test at any time. The owner can close the tool at once by setting `TOOL_OFF` to 1.

To run it on your computer with a stand-in for Sarvam, so no key is needed, use `FAKE=1 node scripts/dev.mjs` and open http://127.0.0.1:8791/tool/. With `SARVAM_API_KEY` set and no `FAKE`, the calls are real. On Cloudflare the key is a secret with the same name, and `TOOL_RUPEES_A_DAY` limits the spending.

## First small check

Before the game, one listener (me, the builder) heard 12 test clips of Sarvam's latest TTS model. One person is a lead and not a result, and I am not a neutral listener. The numbers went to Sarvam and are held back here. Older versions of this page in the project's history still show them.

We then added a lead sentence before each line and planned to check those clips with 3 new listeners. **That check was not finished.** Everyone had the same link, so we could not tell which runs came from new listeners. Nobody looked at the scores. So no new listener has confirmed that the clips carry emotion, and the results page checks that first.

## How the full test works

- 24 lines, each recorded in both emotions and in two voices: 96 clips.
- Each player hears every line once, 12 per voice, and is never told which voice it is.
- Everyone gets a personal link, and only the first run on it counts.
- For each run of the game, the site saves a random ID, the link's code, the answers, if the two Hindi questions were right, a rough device type (such as "android browser" or "computer") and what happened when: page opened, game started, clip played (and how long it took to start) or failed, player left, came back or finished. The site saves no names and no network addresses. The builder keeps a private list of who got which link.
- The results page first checks whether a voice got any emotion across at all. If neither did, it says so before any other number.
- Each voice then gets its own answer to "Can an AI voice beat its own words?", with a likely range. A voice that does not pass that first check gets no verdict. The voices are compared once, at the end, and only if both pass. With about 12 listeners, only a big gap would show.
- If answers change when the voice changes, the voice did it. If they stay the same, the words did.
- Scores stay hidden until the test closes. For the unreleased voice they stay hidden until Sarvam says yes. Below 6 finished players nothing is compared, and below 20 emotions are shown as counts only.

## What this can't show

The result is about these 24 lines. The likely ranges cover differences between listeners, not between lines, so other lines could give another result.

No human recording was tested. We planned to check first that people can understand these lines from a human voice, but no recording arrived. One of the compared voice models did that check instead, so it was partly judging itself. The limits we set because of that are in [lines/RULE.md](lines/RULE.md), written before any clip was made.

Both voices spoke the same lines after the same lead sentence. Apart from that, each was used with the controls it offers, and those are not the same. A gap between them shows what each voice does with its own controls, not which voice is better at emotion by itself. Flash used its default expressiveness setting (0.6).

The lead sentence was added after that first small check. In the game each voice was used in one way only.

## Sarvam products used

- **Text to speech** speaks every line, once for each of its two emotions.
- **Saaras speech to text** checks that every clip says exactly the right words. A clip that fails is made again, at most 3 times.
- **Sarvam 105B** read the candidate lines with no sound and guessed the emotion, to find lines whose words do not give the answer away. In the tool, it writes new wording.
- **Sarvam Prism** gives the tool its scores: what the words alone suggest, and if a new version keeps the meaning.

## Run it

You need Node 24 or newer.

```bash
GAME_SET=lead ROUNDS=2 node scripts/dev.mjs   # the game, needs the lead clips (see below)
SAMPLE_PLAYERS=10 node scripts/dev.mjs        # then open /results.html to see made-up results
node --test test/*.test.mjs                   # the tests
node scripts/log.mjs                          # where each session stopped and how long it took
node scripts/people.mjs 20                    # personal links, kept in private/ and never committed
```

Both servers run on http://127.0.0.1:8791.

To make a set of clips you also need `ffmpeg` and a Sarvam API key:

```bash
export SARVAM_API_KEY=your-key
export TTS_MODEL=a-sarvam-tts-model
node scripts/render.mjs lines/lead.json --dry-run   # shows the character count, sends nothing
node scripts/render.mjs lines/lead.json             # makes the clips
node scripts/check.mjs lead                         # checks the finished clips before anyone hears them
```

`lines/final.json` names a speaker for every line, so each line is made in both emotions by two voices: 96 clips. Those need `CONFIRM=final` as well, so nobody makes them by accident. If a run stops, start it again and it continues. Both voices get the same lead sentence. `FIRST_VOICE_TEXT` changes the text that is sent to the `TTS_MODEL` voice. The default is `{lead} {words}`. The tests use a fake Sarvam, so they need `ffmpeg` but no key.

The answer key is written to `private/`, which is never committed. The script does not print answers, so the person who runs it can still play.
