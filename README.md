# Mason Carter Study Apps

Free study apps by Mason Carter | Author (authormasoncarter.com), served to
light Blogger shells via jsDelivr so the pages stay fast. Each app's card
grid is embedded in its page; clicking a card opens the reader full screen
within the browser window, and its X returns to the grid. Live search,
favourites and keyboard navigation. No sign up.

## Licence and credit

Free to use with attribution: keep the credit "by Mason Carter | Author
(authormasoncarter.com)" and link to https://www.authormasoncarter.com
wherever the apps or their data are used. Each data file carries the same
credit in its `_meta` block, and each app renders it in its footer, so reuse
carries the backlink with it.

## The apps

- **Critical Literary Theory** (`theory/`) - 40 critical approaches,
  from Formalism and New Criticism to Deconstruction, Anarchism, Social
  Ecology, Libertarian Municipalism, Ecocriticism and Postcritique. Each
  entry gives core questions, key thinkers with works and years, key terms
  defined in the app, key concepts, strengths, limitations, a step by step
  method, a worked example, an exam tip and suggested readings on this site.
  Live at https://www.authormasoncarter.com/p/critical-literary-theory.html
- **Literary Movements** (`movements/`) - 36 or more movements on a
  chronological timeline, from Classical Antiquity and Medieval Allegory to
  Afrofuturism and Cli-Fi, with philosophy, characteristics, key authors,
  major works, themes, legacy and a memory hook for each.
  Live at https://www.authormasoncarter.com/p/literary-movements.html
- **History of English Literature** (`history/`) - nine ages from
  Pre-Classical Old English to the Contemporary and Postmodern, expanded into
  36 or more sub-periods with key writers, language and context notes,
  mnemonics and did-you-know facts.
  Live at https://www.authormasoncarter.com/p/history-of-english-literature.html

## Structure

- `shared/apps.css` - the common design system (embedded panel, header,
  search, tabs, timeline, card grid, full screen reader, mobile views).
- `theory/`, `movements/`, `history/` - each holds `data.json` (content with
  `_meta` credit), `app.js` (engine and interface) and `widget.html` (the
  light Blogger shell: brief introduction, embedded grid, FAQ, lazy loader).
- `test_apps.js` - Node tests: counts, required fields, duplicates, credit
  blocks, dash scan and search helper sanity. Run `node test_apps.js`.

## How loading works

The Blogger page holds only the shell. When the embedded grid approaches
the screen, the shell lazy-loads `shared/apps.css` and the app script from
jsDelivr; the script fetches its `data.json` from the same repo and renders
the grid in place, with a simple loading line until the data arrive. To pin
a release, change the version constant in the shell from `main` to a tag or
commit.

Companion apps: the Literary Dictionary (700 terms) and the Academic Grinch
grammar checker live in their own repos and launch from
https://www.authormasoncarter.com/p/class-with-mason-school-of-literary.html
