// Starter lists: a dozen well-loved books per kind of reading, so a new library doesn't start empty.
// Our own picks (titles, authors and first years are facts, not anyone's list). Each list fills one shelf.
// Interface:
//   STARTERS                        [{ id, name, shelf, blurb, books: [{ title, author, year, series?, seriesIndex? }] }]
//   starterBooks(ids) -> books      the chosen lists' books, ready for library.act("import", null, { books }):
//                                   on your wishlist, on the list's shelf. Pages and the rest: Fill in the gaps.
const L = (id, name, shelf, blurb, rows) => ({
  id, name, shelf, blurb,
  books: rows.map(([title, author, year, series, seriesIndex]) => ({ title, author, year, ...(series ? { series, seriesIndex } : {}) })),
});

export const STARTERS = [
  L("classics", "Classics", "Classics", "The ones everyone means to read", [
    ["Don Quixote", "Miguel de Cervantes", 1605], ["Pride and Prejudice", "Jane Austen", 1813],
    ["Jane Eyre", "Charlotte Brontë", 1847], ["Wuthering Heights", "Emily Brontë", 1847],
    ["Moby-Dick", "Herman Melville", 1851], ["Madame Bovary", "Gustave Flaubert", 1857],
    ["Great Expectations", "Charles Dickens", 1861], ["Crime and Punishment", "Fyodor Dostoevsky", 1866],
    ["Anna Karenina", "Leo Tolstoy", 1878], ["The Great Gatsby", "F. Scott Fitzgerald", 1925],
    ["Nineteen Eighty-Four", "George Orwell", 1949], ["To Kill a Mockingbird", "Harper Lee", 1960],
  ]),
  L("modern", "Modern fiction", "Contemporary Fiction", "Novels people still talk about", [
    ["Norwegian Wood", "Haruki Murakami", 1987], ["The Remains of the Day", "Kazuo Ishiguro", 1989],
    ["Life of Pi", "Yann Martel", 2001], ["Atonement", "Ian McEwan", 2001],
    ["The Kite Runner", "Khaled Hosseini", 2003], ["Never Let Me Go", "Kazuo Ishiguro", 2005],
    ["The Book Thief", "Markus Zusak", 2005], ["The Road", "Cormac McCarthy", 2006],
    ["A Little Life", "Hanya Yanagihara", 2015], ["Normal People", "Sally Rooney", 2018],
    ["The Midnight Library", "Matt Haig", 2020], ["Tomorrow, and Tomorrow, and Tomorrow", "Gabrielle Zevin", 2022],
  ]),
  L("adventure", "Adventure", "Adventure & Historical Fiction", "Ships, swords and long journeys", [
    ["Robinson Crusoe", "Daniel Defoe", 1719], ["The Three Musketeers", "Alexandre Dumas", 1844],
    ["The Count of Monte Cristo", "Alexandre Dumas", 1844], ["Twenty Thousand Leagues Under the Sea", "Jules Verne", 1870],
    ["Around the World in Eighty Days", "Jules Verne", 1872], ["Treasure Island", "Robert Louis Stevenson", 1883],
    ["King Solomon's Mines", "H. Rider Haggard", 1885], ["The Call of the Wild", "Jack London", 1903],
    ["Master and Commander", "Patrick O'Brian", 1969, "Aubrey–Maturin", 1], ["Shōgun", "James Clavell", 1975],
    ["Lonesome Dove", "Larry McMurtry", 1985], ["The Pillars of the Earth", "Ken Follett", 1989],
  ]),
  L("fantasy", "Fantasy", "Epic Fantasy", "First books of the great series", [
    ["The Hobbit", "J.R.R. Tolkien", 1937], ["The Fellowship of the Ring", "J.R.R. Tolkien", 1954, "The Lord of the Rings", 1],
    ["A Wizard of Earthsea", "Ursula K. Le Guin", 1968, "Earthsea", 1], ["The Eye of the World", "Robert Jordan", 1990, "The Wheel of Time", 1],
    ["Assassin's Apprentice", "Robin Hobb", 1995, "The Farseer Trilogy", 1], ["A Game of Thrones", "George R.R. Martin", 1996, "A Song of Ice and Fire", 1],
    ["Harry Potter and the Philosopher's Stone", "J.K. Rowling", 1997, "Harry Potter", 1], ["Mistborn: The Final Empire", "Brandon Sanderson", 2006, "Mistborn", 1],
    ["The Lies of Locke Lamora", "Scott Lynch", 2006, "Gentleman Bastard", 1], ["The Name of the Wind", "Patrick Rothfuss", 2007, "The Kingkiller Chronicle", 1],
    ["The Way of Kings", "Brandon Sanderson", 2010, "The Stormlight Archive", 1], ["The Fifth Season", "N.K. Jemisin", 2015, "The Broken Earth", 1],
  ]),
  L("scifi", "Science fiction", "Science Fiction", "Futures, worlds and big questions", [
    ["Brave New World", "Aldous Huxley", 1932], ["Foundation", "Isaac Asimov", 1951, "Foundation", 1],
    ["Fahrenheit 451", "Ray Bradbury", 1953], ["Dune", "Frank Herbert", 1965, "Dune", 1],
    ["Do Androids Dream of Electric Sheep?", "Philip K. Dick", 1968], ["The Left Hand of Darkness", "Ursula K. Le Guin", 1969],
    ["The Hitchhiker's Guide to the Galaxy", "Douglas Adams", 1979, "The Hitchhiker's Guide to the Galaxy", 1], ["Neuromancer", "William Gibson", 1984],
    ["Ender's Game", "Orson Scott Card", 1985, "Ender's Saga", 1], ["Hyperion", "Dan Simmons", 1989, "Hyperion Cantos", 1],
    ["The Three-Body Problem", "Liu Cixin", 2008, "Remembrance of Earth's Past", 1], ["Project Hail Mary", "Andy Weir", 2021],
  ]),
  L("romance", "Romance", "Romance", "From Austen to now", [
    ["Persuasion", "Jane Austen", 1817], ["North and South", "Elizabeth Gaskell", 1855],
    ["Rebecca", "Daphne du Maurier", 1938], ["Outlander", "Diana Gabaldon", 1991, "Outlander", 1],
    ["The Notebook", "Nicholas Sparks", 1996], ["The Duke and I", "Julia Quinn", 2000, "Bridgerton", 1],
    ["The Time Traveler's Wife", "Audrey Niffenegger", 2003], ["One Day", "David Nicholls", 2009],
    ["Me Before You", "Jojo Moyes", 2012], ["The Seven Husbands of Evelyn Hugo", "Taylor Jenkins Reid", 2017],
    ["Red, White & Royal Blue", "Casey McQuiston", 2019], ["Beach Read", "Emily Henry", 2020],
  ]),
  L("mystery", "Mystery & thriller", "Detective & Mystery", "Whodunits and page-turners", [
    ["The Hound of the Baskervilles", "Arthur Conan Doyle", 1902], ["The Maltese Falcon", "Dashiell Hammett", 1930],
    ["And Then There Were None", "Agatha Christie", 1939], ["The Big Sleep", "Raymond Chandler", 1939, "Philip Marlowe", 1],
    ["The Talented Mr. Ripley", "Patricia Highsmith", 1955, "Ripliad", 1], ["The Name of the Rose", "Umberto Eco", 1980],
    ["The Silence of the Lambs", "Thomas Harris", 1988], ["The Secret History", "Donna Tartt", 1992],
    ["The Girl with the Dragon Tattoo", "Stieg Larsson", 2005, "Millennium", 1], ["In the Woods", "Tana French", 2007, "Dublin Murder Squad", 1],
    ["Gone Girl", "Gillian Flynn", 2012], ["The Thursday Murder Club", "Richard Osman", 2020, "Thursday Murder Club", 1],
  ]),
  L("horror", "Horror", "Horror", "Read with the lights on", [
    ["Frankenstein", "Mary Shelley", 1818], ["Strange Case of Dr Jekyll and Mr Hyde", "Robert Louis Stevenson", 1886],
    ["Dracula", "Bram Stoker", 1897], ["The Turn of the Screw", "Henry James", 1898],
    ["The Haunting of Hill House", "Shirley Jackson", 1959], ["Rosemary's Baby", "Ira Levin", 1967],
    ["The Exorcist", "William Peter Blatty", 1971], ["Interview with the Vampire", "Anne Rice", 1976],
    ["The Shining", "Stephen King", 1977], ["House of Leaves", "Mark Z. Danielewski", 2000],
    ["Bird Box", "Josh Malerman", 2014], ["Mexican Gothic", "Silvia Moreno-Garcia", 2020],
  ]),
  L("ideas", "Big ideas", "Science & Ideas", "Non-fiction that changes how you see things", [
    ["Man's Search for Meaning", "Viktor E. Frankl", 1946], ["Silent Spring", "Rachel Carson", 1962],
    ["The Selfish Gene", "Richard Dawkins", 1976], ["Cosmos", "Carl Sagan", 1980],
    ["A Brief History of Time", "Stephen Hawking", 1988], ["Guns, Germs, and Steel", "Jared Diamond", 1997],
    ["Freakonomics", "Steven D. Levitt", 2005], ["Sapiens: A Brief History of Humankind", "Yuval Noah Harari", 2011],
    ["Thinking, Fast and Slow", "Daniel Kahneman", 2011], ["Quiet", "Susan Cain", 2012],
    ["The Gene: An Intimate History", "Siddhartha Mukherjee", 2016], ["Atomic Habits", "James Clear", 2018],
  ]),
  L("history", "History & lives", "History & Biography", "True stories, near and far", [
    ["The Diary of a Young Girl", "Anne Frank", 1947], ["The Rise and Fall of the Third Reich", "William L. Shirer", 1960],
    ["The Guns of August", "Barbara W. Tuchman", 1962], ["I Know Why the Caged Bird Sings", "Maya Angelou", 1969],
    ["Long Walk to Freedom", "Nelson Mandela", 1994], ["Into Thin Air", "Jon Krakauer", 1997],
    ["Team of Rivals", "Doris Kearns Goodwin", 2005], ["Postwar", "Tony Judt", 2005],
    ["Steve Jobs", "Walter Isaacson", 2011], ["SPQR: A History of Ancient Rome", "Mary Beard", 2015],
    ["The Silk Roads", "Peter Frankopan", 2015], ["Educated", "Tara Westover", 2018],
  ]),
];

export function starterBooks(ids) {
  const chosen = new Set(ids);
  return STARTERS.filter(l => chosen.has(l.id)).flatMap(l => l.books.map(b => ({ ...b, status: "recommended", category: l.shelf })));
}
