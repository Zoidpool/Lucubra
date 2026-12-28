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

## Install it as an app

Lucubra can sit on your home screen or in your apps, in its own window, and open without internet. Open **Your profile** (the round button at the top right; on a phone, under **More**) or:

- **Android:** open the site in Chrome, then its menu, then Install or Add to Home screen
- **iPhone and iPad:** open it in Safari, press Share, then Add to Home Screen. The app there has its own shelves: download a copy in Safari first if you already have some, and restore it in the app
- **Windows, Mac, Linux:** in Chrome or Edge, use the install icon in the address bar

Your books are only on that device, so download a copy now and then; Lucubra reminds you.

## Feedback

Something broken, missing or confusing? [Tell me here](https://github.com/Zoidpool/Lucubra/issues/new?template=feedback.yml). It's public, and you need a free GitHub account.

## What's here

- `index.html`: the library
- `wrapped.html`: the year in books, as story cards you can save as pictures
- `js/`: the app (plain JavaScript modules, no build step)
- `data/stacks.json`: a list of well-known books, authors and series, from [Open Library](https://openlibrary.org/developers/licensing) (its data is open for reuse) and Wikidata (CC0), used to suggest books and fill in details
- `data/isbns.bin`: one ISBN for each of those books, from Open Library
- `data/sample.json`: the sample library
- `preview.png`: the picture shown when a link to the site is shared
- `manifest.webmanifest`, `icons/`, `sw.js`: what makes it installable, and able to open without internet
- `fonts/`: the typefaces (SIL Open Font License, see `fonts/OFL.txt`)

See [PRIVACY.md](PRIVACY.md) for what, if anything, leaves your browser.

## Licence

The code is under the [PolyForm Noncommercial License 1.0.0](LICENSE): you may use, change and share it for any noncommercial purpose (personal use, study, research, hobby projects, charities, schools). Commercial use needs permission. The fonts keep their own licence (SIL Open Font License), and the book data in `data/stacks.json` and `data/isbns.bin` comes from Open Library (open for reuse) and Wikidata (CC0).

Not affiliated with Goodreads, StoryGraph, LibraryThing or Libib.
