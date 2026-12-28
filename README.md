# Matlab Kya Tha?

> **Playing the game, or doing a reading or listening test? Please stop here and come back after you finish.** This page, `RETEST.md`, `FEEDBACK.md` and the `lines/` and `probe/` folders give away the lines and what we are testing. If you have already read them, please tell us.

The words stay the same. Only the voice tells you what was meant.

A blind listening game in Hindi, built for the Sarvam Year-End Hackathon 2026 (Beta Testers track). You read a line, hear it spoken, and guess whether the speaker was happy, angry or scared. It tests whether a text to speech voice can carry meaning, not only words.

**Status: day 3 (Dec 27).** All 96 final clips of the game are made and checked, and no line was dropped. Listeners are playing now, by personal link. The game opens to everybody after counting closes on Dec 29. The tool below is new today.

The answer key stays private until counting closes on Dec 29. Its fingerprint is in [lines/final-key.sha256](lines/final-key.sha256), saved before anyone heard a clip. When the key is published, you can check that it did not change.

## Test your own line

**[Open the tool](https://matlab-kya-tha.kazani.workers.dev/tool/)**. It is for anyone who writes lines for an AI voice: payment reminders, delivery calls, voiceovers.

1. **Write.** Type up to six lines and pick the feeling each one should have. Prism says what the words alone suggest.
2. **Reword.** Sarvam 105B offers new wording. Prism scores each version and warns when the meaning may have changed. You choose.
3. **Speak.** Bulbul says the old and the new version. Saaras checks that every word is right.
4. **Send one link.** People listen without knowing that there are two versions. Each person hears every line once.
5. **See the result.** You get an answer only when enough people have finished. Below that you get counts, and the page says so.

We first tried to change *how* the voice says a line. That failed a small blind check (1 of 3 pairs, [probe/RULE.md](probe/RULE.md)), so the tool changes the words. How the test works and what it may say is in [RETEST.md](RETEST.md).

It works in Hindi, English, Bengali, Gujarati, Kannada, Malayalam, Marathi, Punjabi, Tamil and Telugu. On Dec 27 we tried each one with two voices and two sentences, and Saaras heard 38 of 40 clips word for word. You can repeat that with `node scripts/languages.mjs`, which needs a key. Nobody who speaks the other languages has checked the suggested wording yet.

People can make a test only while the day's credit limit lasts. A maker can delete a test at any time. The owner can close the tool at once by setting `TOOL_OFF` to 1.

To run it on your computer with a stand-in for Sarvam, so no key is needed, use `FAKE=1 node scripts/dev.mjs` and open http://127.0.0.1:8791/tool/. With `SARVAM_API_KEY` set and no `FAKE`, the calls are real. On Cloudflare the key is a secret with the same name, and `TOOL_RUPEES_A_DAY` limits the spending.

## First finding

One listener (me, the builder), 12 test clips of Sarvam's latest TTS model, 6 lines each spoken in two emotions with the same words. I understood 5 of 12 clips. When the voice agreed with what the words suggest, I got 4 of 6. When the voice went against the words, I got 1 of 6. One person is a lead and not a result, and I am not a neutral listener.

We then added a lead sentence before each line and planned to check those clips with 3 new listeners. **That check was not finished.** Everyone had the same link, so we could not tell which runs came from new listeners. Nobody looked at the scores. So no new listener has confirmed that the clips carry emotion, and the results page checks that first.

## How the full test works

- 24 lines, each recorded in both emotions and in two voices: 96 clips.
- Each player hears every line once, 12 per voice, and is never told which voice it is.
- Everyone gets a personal link, and only the first run on it counts.
- For each run of the game, the site saves a random ID, the link's code, the answers, if the two Hindi questions were right, a rough device type (such as "android browser" or "computer") and what happened when: page opened, game started, clip played (and how long it took to start) or failed, player left, came back or finished. The site saves no names and no network addresses. The builder keeps a private list of who got which link.
- The results page first checks whether a voice got any emotion across at all. If neither did, it says so before any other number.
- Each voice then gets its own answer to "Can an AI voice beat its own words?", with a likely range. A voice that does not pass that first check gets no verdict. The voices are compared once, at the end, and only if both pass. With about 12 listeners, only a big gap would show.
- If answers change when the voice changes, the voice did it. If they stay the same, the words did.
- Scores stay hidden until the test closes. Below 6 finished players nothing is compared, and below 20 emotions are shown as counts only.

## What this can't show

The result is about these 24 lines. The likely ranges cover differences between listeners, not between lines, so other lines could give another result.

No human recording was tested. We planned to check first that people can understand these lines from a human voice, but no recording arrived. One of the compared voice models did that check instead, so it was partly judging itself. The limits we set because of that are in [lines/RULE.md](lines/RULE.md), written before any clip was made.

Both voices spoke the same lines after the same lead sentence, but only Sarvam's latest TTS model was also given an emotion tag, because Bulbul v4 Flash has no documented emotion tags. Flash used its default expressiveness setting (0.6), which the latest model ignores. A gap between them shows what each voice does with the controls it offers, not which voice is better at emotion by itself.

The lead sentence was added after the latest model scored 1 of 6 lines with the tag alone. Flash was not tested at different settings.

## Sarvam products used

- **Text to speech** speaks every line. The emotion is set per clip.
- **Saaras speech to text** checks that every clip says exactly the right words. A clip that fails is made again, at most 3 times.
- **Sarvam 105B** read the candidate lines with no sound and guessed the emotion, to find lines whose words do not give the answer away. In the tool, it writes new wording.
- **Sarvam Prism** gives the tool its scores: what the words alone suggest, and if a new version keeps the meaning.

## Run it

You need Node 24 or newer.

```bash
ROUNDS=2 node scripts/dev.mjs                 # the game, needs a rendered set (see below)
SAMPLE_PLAYERS=10 node scripts/dev.mjs        # then open /results.html to see made-up results
node --test test/*.test.mjs                   # the tests
node scripts/log.mjs                          # where each session stopped and how long it took
node scripts/people.mjs 20                    # personal links, kept in private/ and never committed
```

Both servers run on http://127.0.0.1:8791.

To make a set of clips you also need `ffmpeg` and a Sarvam API key:

```bash
export SARVAM_API_KEY=your-key
export TTS_MODEL=a-sarvam-tts-model-that-supports-emotion-tags
node scripts/render.mjs lines/control.json --dry-run   # shows the character count, sends nothing
node scripts/render.mjs lines/control.json             # makes the clips
node scripts/check.mjs control                         # checks the finished clips before anyone hears them
```

`lines/final.json` names a speaker for every line, so each line is made in both emotions by two voices: 96 clips. Those need `CONFIRM=final` as well, so nobody makes them by accident. If a run stops, start it again and it continues. The older voice gets the lead sentence, and the newer one gets the same lead sentence plus an emotion tag, because only the newer one understands tags. The tests use a fake Sarvam, so they need `ffmpeg` but no key.

The answer key is written to `private/`, which is never committed. The script does not print answers, so the person who runs it can still play.
