Player guide: [ABOUT.en.md](ABOUT.en.md) · [ABOUT.tr.md](ABOUT.tr.md)

In Quiz Race the questions come fast: answer right, answer quickly, and keep your streak alive. There are over 200 questions in 8 categories, and you can play in English or Turkish.

## Game modes

- **Career:** 12 stages from easy to hard. Each stage has 10 questions; 6 right earns 1 star, 8 right 2 stars, 10 right 3 stars. The next stage unlocks once you earn at least 1 star on the previous one.
- **Quick play:** you pick the categories, difficulty, number of questions and time per question.
- **Survival:** 3 lives. Questions keep getting harder, and three wrong answers end the run.
- **Daily challenge:** the same 10 questions for everyone, every day. Days played in a row count as a streak.
- **Play with friends:** open a room and share the code or invite link. Up to 8 players answer the same question at the same time, and live standings show who scored what after every question. Everyone sees the questions in their own language, so English and Turkish players can race in the same room.

## Scoring

- A correct answer is worth 100, 150 or 200 base points depending on difficulty.
- **Speed bonus:** the faster you answer, the more you get, up to the base points again.
- **Streak multiplier:** answers in a row multiply your points, from ×1.25 up to ×2. A wrong answer resets the streak.

## Jokers

- **50:50:** removes two wrong answers.
- **Extra time:** adds 10 seconds to the question (single player).
- **Double points:** doubles your points if you get the question right.
- **Shield:** a wrong answer won't break your streak or cost a life in survival.
- **Skip:** skips the question with no penalty (single player).

You can use each joker once per game. The daily challenge has no jokers.

## Badges and leaderboards

There are 14 badges and 4 leaderboards: total correct answers, survival record, career stars and online wins. Sign in with your cayadev.com account and your progress, stars and stats follow you to every device.

## Your own questions

In **Write questions** you build your own question packs: 4 answers per question, one right answer, a category, a difficulty and an optional fun fact. You can edit or delete questions later. Your packs are kept in the cloud when you're signed in to cayadev.com, otherwise in your browser (up to 20 packs, 200 questions each).

- **On your own:** play a pack with "Play this pack", or pick it in quick play.
- **In a room, with the host's pack:** the host picks their pack under "Questions" and the questions go to everyone in the room.
- **Everyone brings questions:** each player in the room picks one of their packs and adds up to 5 questions. In the match the questions take turns; when your own question comes up you sit that round out and then see how many people got it. Used questions are removed from the room after the match.
- **Sharing:** copy your pack as JSON text with "Export"; a friend adds it with "Import" by pasting it or uploading the file.

Questions sent through a room are shortened (question 180, answer 70, fun fact 150 characters) because room state is limited to 64 KB. Questions players write are only visible in that room; there is no public pack gallery.

The JSON format, if you'd rather write it by hand or generate it with another tool:

```json
{
  "format": 1,
  "pack": "class-7b",
  "name": "Class 7B Science Review",
  "questions": [
    {
      "id": "water-cycle-1",
      "cat": "science",
      "diff": 1,
      "q": "Water evaporating and forming clouds is part of which cycle?",
      "choices": ["The water cycle", "The carbon cycle", "The nitrogen cycle", "The rock cycle"],
      "answer": 0,
      "fact": "Optional: a short fact shown after the answer."
    }
  ]
}
```

- `id`: lowercase letters, digits and hyphens; unique within the pack.
- `cat`: `science`, `history`, `geography`, `nature`, `arts`, `tech`, `sports`, `logic`, or a name of your own (shown with the "mixed" icon).
- `diff`: 1 easy, 2 medium, 3 hard.
- `choices`: exactly 4 different answers. `answer`: the position of the right one (0-3). Answers are shuffled in the game.
- Broken questions are skipped and the reason is shown; the file can be 1 MB at most.
- All your packs together can't exceed about 240 KB (the cloud save slot limit).

## For developers

The game is plain HTML, CSS and JavaScript with no build step and no dependencies.

| File | What it holds |
| --- | --- |
| `index.html`, `style.css` | Page and styling |
| `js/engine.js` | Rules: scoring, jokers, career, question picking, the multiplayer match, player questions (no DOM, fully tested) |
| `js/game.js` | Screens, question editor, game flow and the CaYaGame SDK connection |
| `js/audio.js` | Sound effects generated on the fly with WebAudio (no audio files) |
| `js/art.js`, `js/fx.js` | SVG icons, radar chart, background, confetti |
| `data/packs.json` | Which question packs load; add a line here to ship a new pack |
| `data/questions/tr.json`, `en.json` | Core pack: 209 questions, same ids in both languages |
| `locales/` | Interface text |
| `tools/make-art.py` | Redraws the icon, cover and default avatar (Pillow) |

**Adding questions:** add each one to both language files with the same `id`, `cat`, `diff` and `answer`. In multiplayer every player sees the question in their own language, so ids and the right answer's position must match across languages; the tests check this.

**Running locally:** serve the folder with any local server (`npx http-server`, `python -m http.server`). When the SDK can't find the site it switches to standalone mode; open the game in two tabs and press "Play with friends" in both to try multiplayer without a server. Add `?lang=tr` to the address for Turkish.

**Tests:** `npm test` (Node 22+). The rules tests run on their own. The `cayagame.json` check, SDK compatibility check and browserless smoke test need the GameCaYaDev-System repository next to this one, or `GAMECAYADEV_SYSTEM=<path>`.

**Adding it to game.cayadev.com:** admin panel → Add game → `CaYatur/CaYaGame-BilgiYarisi`.

## License

Code and questions are under the MIT license (`LICENSE`). The Geist typeface is by Vercel and is distributed under the SIL Open Font License 1.1 (`assets/fonts/OFL-Geist.txt`). The icon and cover are drawn in code by `tools/make-art.py`; the cover lettering is set in Inter Display (SIL OFL 1.1).
