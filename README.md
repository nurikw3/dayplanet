# DayPlanet

**Write your day in plain words. Watch a planet grow.**

DayPlanet is an [Obsidian](https://obsidian.md) plugin that turns your daily notes into a small pixel planet. You write a diary the way you always did. Claude reads the day, finds what you actually did and grades the effort. Your skills become continents, breakthroughs become landmarks, big goals become towers.

[![A 30 second film about DayPlanet](docs/promo.gif)](https://cdn.jsdelivr.net/gh/nurikw3/dayplanet@main/docs/dayplanet.mp4)

**[Watch it with sound](https://cdn.jsdelivr.net/gh/nurikw3/dayplanet@main/docs/dayplanet.mp4)** (30 seconds)

*The diary in these recordings is made up. The reviews and the new title are real answers from Claude.*

## What it does

**Claude reads, you write.** There are no forms to fill in. Write an ordinary note with a date in its title, press **Update**, and Claude lists what you did. Every item comes with the exact words from your note that prove it. If the quote is not in the note, the item is thrown away. You can correct any grade, and the next reviews follow your measure.

![Writing a note, pressing Update, and the planet changing](docs/write.gif)

**You are compared only with yourself.** XP depends on the depth of the effort, from a brief touch to a breakthrough, and is capped per day, so a long entry cannot outscore real work. There are no leaderboards. A skill you leave for a while goes under fog, and one new deed clears it.

![Your planet a month ago next to today](docs/chronicle.gif)

**Goals end with a title.** Set a goal for a month or three and add your own conditions. Only you decide when it is reached. Then Claude invents a title for it, like *Poet of the Homemade Machine* for finally understanding transformers.

![Closing a goal and getting a title](docs/title.gif)

**Awards fly around your planet.** Titles land there by themselves. Add what you reached elsewhere, a race, a diploma or a Kaggle rank, and it joins them, with everything on a shelf by year. Awards give no XP.

**A calendar in the colours of your skills.** It opens in a window of its own or stands in the sidebar. Every day shows what you did, and a click opens the note at those words.

**Six sets of colours.** The small coloured square at the top changes the sky, the planet and the skills at once: Plum, Graphite, Forest, Space, Sunset and the light Paper.

**Everything else a day needs.** Quests in plain words (`buy running shoes !! tomorrow`), daily habits with streaks that forgive a missed day, hours per skill, and chapters in which Claude shows what repeats over a week or a month.

![Today, Growth and Goals on one page](docs/scroll.gif)

## Install

You need Obsidian 1.8.7 or newer on a computer, and [Claude Code](https://claude.com/claude-code) installed and signed in.

1. Download `main.js`, `manifest.json` and `styles.css` from the latest release.
2. Put them into `.obsidian/plugins/dayplanet/` inside your vault.
3. In Obsidian open **Settings → Community plugins** and turn on **DayPlanet**.
4. Click the orbit icon on the left, write a note titled with today's date, for example `2027-01-01`, and press **Update**. Turn on **Date new notes** in the settings and every new note gets today's date by itself.

Skills, language (English or Russian) and the Claude model are in the plugin settings. DayPlanet is tested on macOS. Windows and Linux should work but have not been tried yet, and reports are welcome.

## What it costs

DayPlanet runs the Claude Code that is already on your computer, so it uses your own plan. Nothing is paid to us. Measured on short diary entries with Sonnet:

| What | Tokens in | Tokens out | The same through the API |
| --- | --- | --- | --- |
| Reading one day | about 3,300 | 400 to 1,200 | 1 to 3 cents |
| A chapter about a week | 3,000 to 6,000 | 600 to 1,300 | 2 to 3 cents |
| A title for a goal | about 2,000 | 200 | 1 cent |

A month of daily entries with weekly chapters comes to roughly 150,000 tokens. Long entries cost more.

## Privacy

- Claude runs only when you press a button. Nothing is read in the background.
- Only notes with a date in the title are read, and never the rest of your vault.
- The text of those notes goes to Anthropic through your own Claude Code, together with what the task needs: the names of past deeds, your corrections, quests and goals. There is no server of ours, no account and no analytics.
- Awards you add by hand are never sent to Claude.
- Reviews, quests, goals and awards are plain Markdown files in your vault. Delete the plugin and they stay yours.

## Development

```bash
npm install
npm test
npm run build
```

The build lands in `dist/`. It also makes `demo/index.html`, a self-contained page that shows the dashboard without Obsidian.

## License

[MIT](LICENSE). The fonts are [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) and [Press Start 2P](https://fonts.google.com/specimen/Press+Start+2P), both under the SIL Open Font License. DayPlanet is an independent project and is not affiliated with Anthropic or Obsidian.
