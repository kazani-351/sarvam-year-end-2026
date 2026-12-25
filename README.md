# Matlab Kya Tha?

The words stay the same. Only the voice tells you what was meant.

A blind listening game in Hindi, built for the Sarvam Year-End Hackathon 2026 (Beta Testers track). You read a line, hear it spoken, and guess whether the speaker was happy, angry or scared. It tests whether a text to speech voice can carry meaning, not only words.

**Status: day 1.** The clip player works. The clip maker has only been tested against a fake API so far. The public game and the results page are not built yet.

## What this can't show

No human recording was tested. We planned to check first that people can understand these lines from a human voice, but no recording arrived. One of the compared voice models did that check instead, so it was partly judging itself. The limits we set because of that are in [lines/RULE.md](lines/RULE.md), written before any clip was made.

## Sarvam products used

- **Text to speech** speaks every line. The emotion is set per clip.
- **Saaras speech to text** checks that every clip says exactly the right words. A clip that fails is made again, at most 3 times.

## Run it

You need Node 20 or newer, `ffmpeg`, and a Sarvam API key.

```bash
export SARVAM_API_KEY=your-key
export TTS_MODEL=a-sarvam-tts-model-that-supports-emotion-tags

node scripts/render.mjs lines/control.json --dry-run   # shows the character count, sends nothing
node scripts/render.mjs lines/control.json             # makes the clips
python3 -m http.server 8080 --directory public         # then open http://localhost:8080
```

At the end the game shows your answers as a short code. Score it with:

```bash
node scripts/score.mjs control "01a 02b 03x"
```

The script never prints the answers while making clips, so the person who runs it can still play.
