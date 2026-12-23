# Lucubra

A home library you can walk around in: your books on cloth-bound spines, shelved by genre, with filters that read like a sentence ("Show me books I've read on the Science Fiction shelf, newest finished first"), a reading desk for the book you're on, and a year-in-books summary at the end.

**Try it:** open the site and you'll find Zoidpool's library (the author's own) as a sample to look around in. Changes to the sample aren't saved.

## Bring your own library

Press **Bring your own library** and choose an export file:

- **Goodreads:** My Books, then Import and export, then Export library
- **StoryGraph:** your profile picture, Manage account, then Export StoryGraph library
- **LibraryThing:** More, then Import/Export, then export as CSV or tab-delimited
- **Libib:** Settings, then Export your library
- **Anywhere else:** a spreadsheet saved as CSV with a Title and an Author column

The file is read in your browser and never uploaded. Your library is kept in this browser only (its own storage); clearing the site's data removes it. Use **Download** in the app to keep a copy, and choose that file under **Bring my library** to restore it.

## Feedback

Something broken, missing or confusing? [Tell me here](https://github.com/Zoidpool/Lucubra/issues/new?template=feedback.yml). It's public, and you need a free GitHub account.

## What's here

- `index.html`: the library
- `wrapped.html`: the year in books, as story cards you can save as pictures
- `js/`: the app (plain JavaScript modules, no build step)
- `data/stacks.json`: a list of well-known books, authors and series, from Open Library and Wikidata (both CC0), used to suggest books and fill in details
- `data/sample.json`: the sample library
- `preview.png`: the picture shown when a link to the site is shared
- `fonts/`: the typefaces (SIL Open Font License, see `fonts/OFL.txt`)

See [PRIVACY.md](PRIVACY.md) for what, if anything, leaves your browser.

## Licence

The code is under the [PolyForm Noncommercial License 1.0.0](LICENSE): you may use, change and share it for any noncommercial purpose (personal use, study, research, hobby projects, charities, schools). Commercial use needs permission. The fonts keep their own licence (SIL Open Font License), and the book data in `data/stacks.json` comes from Open Library and Wikidata (CC0).

Not affiliated with Goodreads, StoryGraph, LibraryThing or Libib.
