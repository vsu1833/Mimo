# Testing report, 24 December 2026

Every feature was used in the real app, one at a time, with a real browser and the local database. Each result was
checked on screen, in the database and after a reload. Bugs were fixed, got an automatic test where that makes sense,
and were tested again.

## Totals

|                                            |                                                       |
| ------------------------------------------ | ----------------------------------------------------- |
| Features tested                            | 189                                                   |
| Passed straight away                       | 160                                                   |
| Failed first, fixed and passed again       | 23                                                    |
| Still failing                              | 0                                                     |
| Blocked (no key, network or administrator) | 6                                                     |
| Different bugs fixed                       | 19, plus two unclear wordings                         |
| Unit tests                                 | 602 of 602 passed (69 files)                          |
| Integration tests                          | 321 passed. 25 need an administrator and were not run |
| Types, lint, formatting                    | Clean for the whole project                           |

## 1. Sidebar and navigation

| Feature                          | Test performed                                                                                                            | Result        | Bug found                                   | Fix applied                             |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------- | ------------------------------------------- | --------------------------------------- |
| Four sidebar icons               | Clicked All saves, Favorites, Collections and Recipes; each opens its page                                                | Passed        | –                                           | –                                       |
| Active-page highlight            | Checked on every library page, on Map, and after Back                                                                     | Passed        | –                                           | –                                       |
| Names on hover                   | Moved over each icon; the right name appears beside it                                                                    | Passed        | –                                           | –                                       |
| Keyboard focus                   | Tab through the sidebar; the name shows and Enter opens the page                                                          | Passed        | –                                           | –                                       |
| Content-type menu in the Library | Opened Places, Movies, TV shows, Books, Games, Notes & quotes and the rest from it; counts right; search and filters stay | Fixed, passes | The menu was cut off on touch screens (Low) | Made it taller; it now shows every type |
| Map through Places               | From Places to the map and back                                                                                           | Passed        | –                                           | –                                       |
| Existing addresses               | Opened 27 addresses directly on desktop, tablet and phone                                                                 | Passed        | –                                           | –                                       |
| Unused sidebar space             | Sidebar measured: 68 px wide, no gaps where entries used to be                                                            | Passed        | –                                           | –                                       |
| Phone navigation                 | Bottom tabs and the row of sections, by touch                                                                             | Passed        | –                                           | –                                       |

## 2. Accounts and onboarding

| Feature                                | Test performed                                                                                                    | Result        | Bug found                                                                                      | Fix applied                                                 |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Sign up                                | New account with wrong and right input                                                                            | Fixed, passes | When the connection dropped, the whole page was replaced and the typed address was lost (High) | The form stays, says what happened and keeps what was typed |
| Email verification                     | Opened the mailed link, a used one and a broken one                                                               | Passed        | –                                                                                              | –                                                           |
| Login                                  | Empty form, wrong password, unknown address, right password                                                       | Fixed, passes | Same as Sign up (High)                                                                         | Same fix                                                    |
| Logout                                 | From the account menu; Back shows nothing private; other tabs follow                                              | Fixed, passes | Logging out after the session had ended crashed (Medium)                                       | It now simply leads to the login page                       |
| Password reset                         | Asked for a link, used it, refused weak and repeated passwords, old password stops working                        | Fixed, passes | Same as Sign up (High)                                                                         | Same fix                                                    |
| Session persistence                    | Reload, new tab, browser closed and opened again                                                                  | Passed        | –                                                                                              | –                                                           |
| Expired session                        | Ended the session while a page was open, then saved something                                                     | Fixed, passes | It said “couldn't reach Keepsake” although the connection was fine (Medium)                    | It now says you were logged out, and keeps what was typed   |
| Profile creation and onboarding        | All steps, skipping the optional ones, then on to the page asked for                                              | Passed        | –                                                                                              | –                                                           |
| Profile editing                        | Every field saves and shows on the public page; wrong input is explained; leaving with unsaved changes asks first | Passed        | –                                                                                              | –                                                           |
| Username availability                  | Too short, odd characters, reserved, taken, then free                                                             | Fixed, passes | “Already taken” stayed under a new, free name (Low)                                            | The message belongs to the refused name only                |
| Profile picture upload and replacement | Uploaded, replaced and removed a picture and a cover                                                              | Passed        | –                                                                                              | –                                                           |
| Route protection                       | Every app page asks signed-out visitors to log in                                                                 | Passed        | –                                                                                              | –                                                           |
| Redirects after login                  | Back to the page asked for, filters included; never to another site                                               | Passed        | –                                                                                              | –                                                           |
| Private information                    | Searched 24 public pages and 33 tables for emails, notes and storage paths: nothing exposed                       | Passed        | –                                                                                              | –                                                           |

## 3. Home and library

| Feature                | Test performed                                                         | Result        | Bug found                                           | Fix applied                         |
| ---------------------- | ---------------------------------------------------------------------- | ------------- | --------------------------------------------------- | ----------------------------------- |
| Home dashboard         | Empty and full library, every “Find a …” button                        | Passed        | –                                                   | –                                   |
| Get Started checklist  | Ticks off by itself and goes away when done                            | Passed        | –                                                   | –                                   |
| Quick Save             | Link, image and PDF from Home                                          | Passed        | –                                                   | –                                   |
| Quick Notes            | Note and quote; text comes back when it can't be saved                 | Passed        | –                                                   | –                                   |
| Recent saves           | Newest first, still there after a reload                               | Passed        | –                                                   | –                                   |
| All saves              | 64 saves with known order compared one by one                          | Passed        | –                                                   | –                                   |
| Favorites              | Added and removed from the menu                                        | Passed        | –                                                   | –                                   |
| Collections (private)  | Create, rename, cover, order, add and remove saves, delete             | Passed        | –                                                   | –                                   |
| Recipes                | Right saves, status filters and counts                                 | Passed        | –                                                   | –                                   |
| Places                 | Right saves, status filters and counts                                 | Passed        | –                                                   | –                                   |
| Movies                 | Right saves, status filters and counts                                 | Passed        | –                                                   | –                                   |
| TV shows               | Right saves, status filters and counts                                 | Passed        | –                                                   | –                                   |
| Books                  | Right saves, status filters and counts                                 | Passed        | –                                                   | –                                   |
| Games                  | Right saves, status filters and counts                                 | Passed        | –                                                   | –                                   |
| Notes and quotes       | Right saves, status filters and counts                                 | Passed        | –                                                   | –                                   |
| Archive                | Archive, Undo, find it there, take it out                              | Passed        | –                                                   | –                                   |
| Trash and restore      | To Trash, Undo, restore                                                | Passed        | –                                                   | –                                   |
| Permanent deletion     | Asks first; Cancel keeps it                                            | Passed        | –                                                   | –                                   |
| Bulk deletion          | Empty trash removes what's in Trash and nothing else                   | Passed        | –                                                   | –                                   |
| Tags                   | Create, rename, delete, no doubles                                     | Fixed, passes | “#gift” became “##gift” and couldn't be found (Low) | The # is no longer part of the name |
| Smart collections      | Fills itself by its conditions and follows changes                     | Passed        | –                                                   | –                                   |
| Library search         | While typing, capitals, accents, words in notes, tags and authors      | Passed        | –                                                   | –                                   |
| Filters                | Favorites, tags, dates, status, genre, rating, together and one by one | Passed        | –                                                   | –                                   |
| Sorting                | Newest, oldest, A–Z, rating, year                                      | Passed        | –                                                   | –                                   |
| Pagination             | 30 at a time to the end, nothing twice                                 | Passed        | –                                                   | –                                   |
| Grid, masonry and list | Each shows every save; the choice is remembered                        | Passed        | –                                                   | –                                   |

## 4. Saving

| Feature                       | Test performed                                              | Result        | Bug found                                                       | Fix applied                                    |
| ----------------------------- | ----------------------------------------------------------- | ------------- | --------------------------------------------------------------- | ---------------------------------------------- |
| Paste a link                  | Title and picture appear before saving                      | Fixed, passes | After pasting, keyboard focus was lost (Medium)                 | Focus moves to the right field                 |
| Save an image                 | Pasted a screenshot                                         | Passed        | –                                                               | –                                              |
| Upload an image               | Preview, own title, stored privately                        | Fixed, passes | Replacing the file with a wrong one said nothing (Low)          | It now says why                                |
| Upload a PDF                  | Stored, opened and downloaded as the same file              | Passed        | –                                                               | –                                              |
| Create a note                 | With and without a title                                    | Passed        | –                                                               | –                                              |
| Create a quote                | Who said it, source and private note                        | Passed        | –                                                               | –                                              |
| Save manually                 | Movie, show, book, game, recipe and place that nobody lists | Passed        | –                                                               | –                                              |
| Save from suggestions         | 18 named titles, see section 5                              | Fixed, passes | Focus was lost after choosing, so Enter did nothing (Medium)    | Focus moves to the Save button                 |
| Preview information           | Compared with what was stored                               | Passed        | –                                                               | –                                              |
| Title and description editing | Emptied and typed again                                     | Fixed, passes | An emptied title came straight back (Medium)                    | An emptied field stays empty                   |
| Duplicate detection           | Same link again: says so and leads to the first one         | Passed        | –                                                               | –                                              |
| Upload progress               | Slow upload counts up and finishes                          | Passed        | –                                                               | –                                              |
| Invalid files                 | Wrong kinds, renamed, empty and HEIC files                  | Passed        | –                                                               | –                                              |
| Maximum file size             | Over 20 MB (image) and 25 MB (PDF)                          | Fixed, passes | It said “That file is 20 MB. The limit is 20 MB.” (Low)         | Shows the exact size                           |
| Failed upload recovery        | Connection dropped half way; saving again works             | Fixed, passes | The broken-off file stayed in private storage for good (Medium) | It's removed as soon as the connection is back |
| Cancel                        | Nothing is saved; typed text is still there when reopened   | Passed        | –                                                               | –                                              |
| Success message               | Names what was saved and leads there                        | Passed        | –                                                               | –                                              |
| Right section after saving    | Every type checked in its section                           | Passed        | –                                                               | –                                              |

## 5. Search suggestions

| Feature           | Test performed                                                     | Result        | Bug found                                                                         | Fix applied                                                            |
| ----------------- | ------------------------------------------------------------------ | ------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Movies            | 3 Idiots, Inception, The Alchemist: typed, chosen, saved, reloaded | Passed        | –                                                                                 | –                                                                      |
| TV shows          | Breaking Bad, Money Heist, The Crown                               | Passed        | –                                                                                 | –                                                                      |
| Books             | Project Hail Mary, Circe, Harry Potter                             | Passed        | –                                                                                 | –                                                                      |
| Games             | Hollow Knight, God of War, Stardew Valley                          | Passed        | –                                                                                 | –                                                                      |
| Recipes           | Indian Butter Chicken, Masala Dosa, Pancakes                       | Passed        | –                                                                                 | –                                                                      |
| Places            | Eater's Den Vasco da Gama, Taj Mahal, Eiffel Tower                 | Fixed, passes | A saved place showed no photo until a reload (Medium)                             | The photo appears by itself                                            |
| Partial words     | Unfinished names find the film, show, book and game                | Passed        | –                                                                                 | –                                                                      |
| Misspellings      | “masla dosa”, “panckaes”, “eifel tower”, “colloseum”               | Fixed, passes | Recipes found nothing; places offered copies and clothes shops (Medium, two bugs) | Swapped and doubled letters are forgiven; the famous place comes first |
| Capitals          | All upper and all lower case                                       | Passed        | –                                                                                 | –                                                                      |
| Missing accents   | Accents may be left out                                            | Passed        | –                                                                                 | –                                                                      |
| No results        | Says so and offers saving by hand                                  | Passed        | –                                                                                 | –                                                                      |
| Slow services     | Shows it's searching, then the results                             | Passed        | –                                                                                 | –                                                                      |
| Service failures  | Down, busy, blocked, offline: says so, by-hand saving still works  | Passed        | –                                                                                 | –                                                                      |
| Outdated results  | An older answer never replaces a newer one                         | Passed        | –                                                                                 | –                                                                      |
| Double results    | The same title appears once                                        | Passed        | –                                                                                 | –                                                                      |
| Keyboard          | Arrows, Enter, Escape                                              | Passed        | –                                                                                 | –                                                                      |
| Phone suggestions | 390 px, light and dark                                             | Passed        | –                                                                                 | –                                                                      |

## 6. Link details and AI

| Feature                         | Test performed                                                                                   | Result        | Bug found                                                                                   | Fix applied                                        |
| ------------------------------- | ------------------------------------------------------------------------------------------------ | ------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Link details                    | Articles, GitHub, recipe page, gone page, address that doesn't exist, web PDF, private addresses | Fixed, passes | Unreachable sites were reported as “doesn't allow automated access”, with no retry (Medium) | Says it couldn't be reached and offers another try |
| Social links                    | YouTube, X, Reddit, Instagram, Vimeo, Pinterest                                                  | Fixed, passes | X titles contained the signature line; Reddit communities were treated as posts (Low)       | Both read correctly                                |
| TikTok links                    | TikTok can't be reached from this network. The app says so and offers another try                | Blocked       | –                                                                                           | –                                                  |
| Open Graph pictures             | Picture fetched and stored privately                                                             | Passed        | –                                                                                           | –                                                  |
| PDF text                        | Text read, shown and found by search                                                             | Passed        | –                                                                                           | –                                                  |
| Background processing           | Status goes from waiting to reading to ready by itself                                           | Passed        | –                                                                                           | –                                                  |
| Retry and failed extraction     | Says why; the retry brings title and picture                                                     | Passed        | –                                                                                           | –                                                  |
| Your own edits stay             | Title and description survive reading again                                                      | Passed        | –                                                                                           | –                                                  |
| No double processing            | Two windows at once: read once                                                                   | Passed        | –                                                                                           | –                                                  |
| AI summaries and classification | No AI key is set up, so this could not be tested. Without one, nothing pretends to be AI         | Blocked       | –                                                                                           | –                                                  |

## 7. Trackers

| Feature                                | Test performed                                                                                   | Result        | Bug found                                                      | Fix applied                      |
| -------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------- | -------------------------------------------------------------- | -------------------------------- |
| Recipes: create and edit               | Ingredients typed, pasted and removed, steps moved, picture replaced                             | Passed        | –                                                              | –                                |
| Recipes: serving sizes                 | From 4 to 6 people: amounts change, words don't                                                  | Passed        | –                                                              | –                                |
| Recipes: Cook Mode                     | Steps by button and arrow keys, ingredients ticked, amounts for six; finishing marks it as tried | Passed        | –                                                              | –                                |
| Recipes: timers                        | Found in the text; count down, pause, resume, cancel and ring                                    | Fixed, passes | The button's words were unclear (wording)                      | Now “Set a timer for 10 minutes” |
| Recipes: rating, favorite, completion  | Stored and shown on the card                                                                     | Passed        | –                                                              | –                                |
| Places: create and edit                | Address, phone, website, notes                                                                   | Passed        | –                                                              | –                                |
| Places: photos                         | Own photo and free photos                                                                        | Passed        | –                                                              | –                                |
| Places: pin on the map                 | By name or by moving the map, never by numbers                                                   | Passed        | –                                                              | –                                |
| Places: personal map                   | Pins, list, filters                                                                              | Fixed, passes | On phones a tapped pin's card opened below the screen (Medium) | The card comes into view         |
| Places: want to visit, visited, rating | Stored with the date                                                                             | Passed        | –                                                              | –                                |
| Movies: create, edit, poster           | By search and by hand                                                                            | Passed        | –                                                              | –                                |
| Movies: status, dates, rating          | Stored and filtered                                                                              | Passed        | –                                                              | –                                |
| TV shows: create, edit, poster         | By search and by hand                                                                            | Passed        | –                                                              | –                                |
| TV shows: season and episode           | Counts on, refuses impossible numbers                                                            | Passed        | –                                                              | –                                |
| TV shows: status, dates, rating        | Stored and filtered                                                                              | Passed        | –                                                              | –                                |
| Books: create, edit, author, cover     | By search and by hand                                                                            | Passed        | –                                                              | –                                |
| Books: pages and progress              | Page and percent agree                                                                           | Passed        | –                                                              | –                                |
| Books: status, rating                  | Stored and filtered                                                                              | Passed        | –                                                              | –                                |
| Games: create, edit, cover             | By search and by hand                                                                            | Passed        | –                                                              | –                                |
| Games: platform and genre              | Several platforms, one taken away again                                                          | Passed        | –                                                              | –                                |
| Games: status, rating                  | Stored and filtered. Games have no numeric progress by design                                    | Passed        | –                                                              | –                                |

## 8. Social

| Feature                       | Test performed                                              | Result | Bug found | Fix applied |
| ----------------------------- | ----------------------------------------------------------- | ------ | --------- | ----------- |
| Follow                        | Button and count change at once; ten quick clicks end right | Passed | –         | –           |
| Unfollow and Undo             | Kept after a reload                                         | Passed | –         | –           |
| Followers and following lists | Real people, each with a button                             | Passed | –         | –           |
| Public profile                | Only public things, for visitors and members                | Passed | –         | –           |
| Taste Board                   | Add, remove, reorder, Cancel                                | Passed | –         | –           |
| Publish a recommendation      | Only what's chosen is shared                                | Passed | –         | –           |
| Edit a recommendation         | The saved item doesn't change                               | Passed | –         | –           |
| Unpublish and publish again   | Page and picture disappear and return                       | Passed | –         | –           |
| Delete a recommendation       | Keeps the saved item                                        | Passed | –         | –           |
| Like and unlike               | Counts once, also with a double click                       | Passed | –         | –           |
| Comment, edit, delete         | Too long refused; marked as edited; count follows           | Passed | –         | –           |
| Comment permissions           | Others can't edit; the owner can remove                     | Passed | –         | –           |
| Recommendation page           | Picture, details, comments                                  | Passed | –         | –           |
| Following feed                | Only followed people, newest first                          | Passed | –         | –           |
| New recommendation notice     | Appears without a reload                                    | Passed | –         | –           |

## 9. Public collections and guides

| Feature                          | Test performed                                       | Result | Bug found | Fix applied |
| -------------------------------- | ---------------------------------------------------- | ------ | --------- | ----------- |
| Create from a private collection | Starts hidden, with its own title                    | Passed | –         | –           |
| Title and description            | Kept until saved                                     | Passed | –         | –           |
| Cover upload                     | Upload, choose, reset, wrong file                    | Passed | –         | –           |
| Add and remove recommendations   | Private saves can't go in                            | Passed | –         | –           |
| Sections and order               | Create, move, reorder, remove                        | Passed | –         | –           |
| Editorial notes                  | Stored and shown                                     | Passed | –         | –           |
| Preview                          | Is the real page                                     | Passed | –         | –           |
| Publish, unpublish, republish    | Same address again                                   | Passed | –         | –           |
| Delete                           | Private collection stays                             | Passed | –         | –           |
| Copy link and open signed out    | Readable by anyone, in order                         | Passed | –         | –           |
| Private content                  | Nothing of the private collection in the public page | Passed | –         | –           |
| Two windows                      | The second save is told; nothing is overwritten      | Passed | –         | –           |

## 10. Explore

| Feature               | Test performed                                 | Result        | Bug found                                            | Fix applied                 |
| --------------------- | ---------------------------------------------- | ------------- | ---------------------------------------------------- | --------------------------- |
| For you               | Only real, published things; nothing twice     | Passed        | –                                                    | –                           |
| Trending              | Only recent likes count                        | Passed        | –                                                    | –                           |
| Popular               | Ordered by real likes                          | Passed        | –                                                    | –                           |
| Recently shared       | All of them, newest first                      | Passed        | –                                                    | –                           |
| Categories and topics | One, two together, and Back                    | Passed        | –                                                    | –                           |
| Combined filters      | Shareable address                              | Passed        | –                                                    | –                           |
| People                | By interest and name; follow from the list     | Passed        | –                                                    | –                           |
| Collections and maps  | Published ones only                            | Passed        | –                                                    | –                           |
| Search                | Partial, other case, no accents, nothing found | Passed        | –                                                    | –                           |
| Pagination            | 68 recommendations without doubles             | Passed        | –                                                    | –                           |
| Related content       | Similar ones, more by the same person          | Passed        | –                                                    | –                           |
| Signed out            | Every login link comes back                    | Passed        | –                                                    | –                           |
| Chosen filter visible | Phone rows                                     | Fixed, passes | The chosen tab or filter could be out of sight (Low) | The row brings it into view |

## 11. Community Maps

| Feature                             | Test performed                                                                             | Result        | Bug found                                                                       | Fix applied          |
| ----------------------------------- | ------------------------------------------------------------------------------------------ | ------------- | ------------------------------------------------------------------------------- | -------------------- |
| Create and edit                     | Title, kind, destination                                                                   | Passed        | –                                                                               | –                    |
| Cover                               | Upload, choose, wrong file                                                                 | Passed        | –                                                                               | –                    |
| Add and remove places               | Nothing private, nothing twice                                                             | Passed        | –                                                                               | –                    |
| Groups and order                    | Create, move, reorder                                                                      | Passed        | –                                                                               | –                    |
| Notes                               | Stored and shown                                                                           | Passed        | –                                                                               | –                    |
| Preview, publish, unpublish, delete | Same address again; places stay                                                            | Passed        | –                                                                               | –                    |
| Save and unsave                     | Visitors are asked to log in and come back                                                 | Passed        | –                                                                               | –                    |
| Public sharing                      | Copies the public address                                                                  | Passed        | –                                                                               | –                    |
| Profile Maps tab                    | Visible to visitors                                                                        | Passed        | –                                                                               | –                    |
| Explore Maps                        | By kind, destination, most saved                                                           | Passed        | –                                                                               | –                    |
| Pins and cards                      | Numbered pins, next and previous                                                           | Fixed, passes | On phones and tablets the card opened below the screen, 12 of 12 times (Medium) | 18 of 18 now visible |
| Zoom and pan                        | Scrolling the page isn't caught                                                            | Passed        | –                                                                               | –                    |
| Phone map and list                  | Take turns                                                                                 | Passed        | –                                                                               | –                    |
| Location permission                 | Off until shared; someone else's can't be shared by you; no hidden coordinates in the page | Passed        | –                                                                               | –                    |

## 12. Notifications and safety

| Feature                                 | Test performed                                                           | Result  | Bug found | Fix applied |
| --------------------------------------- | ------------------------------------------------------------------------ | ------- | --------- | ----------- |
| New follower, like and comment          | Arrive in plain words and lead to the right place                        | Passed  | –         | –           |
| Preferences                             | Each kind on and off                                                     | Passed  | –         | –           |
| Mark read, mark all, dismiss, clear all | Kept after a reload                                                      | Passed  | –         | –           |
| Pagination                              | 20 at a time                                                             | Passed  | –         | –           |
| Blocking and unblocking                 | Both sides checked, also signed out                                      | Passed  | –         | –           |
| Blocked list                            | Shows and unblocks                                                       | Passed  | –         | –           |
| Reporting                               | Profile, recommendation, comment, collection and map                     | Passed  | –         | –           |
| Report privacy                          | Only your own reports, never who reported you                            | Passed  | –         | –           |
| Rate limits                             | Comments and reports                                                     | Passed  | –         | –           |
| Refusing ordinary people                | Moderation pages and 14 moderation functions refuse members and visitors | Passed  | –         | –           |
| Moderation queue                        | Needs an administrator; none exists and none was created                 | Blocked | –         | –           |
| Moderation history                      | Needs an administrator                                                   | Blocked | –         | –           |
| Account restrictions                    | Needs an administrator                                                   | Blocked | –         | –           |
| Removing and restoring content          | Needs an administrator                                                   | Blocked | –         | –           |

## 13. Everyday use

| Feature                    | Test performed                                                                     | Result | Bug found | Fix applied |
| -------------------------- | ---------------------------------------------------------------------------------- | ------ | --------- | ----------- |
| Clicks answer at once      | First visible change after 2–10 ms                                                 | Passed | –         | –           |
| Loading signs              | With 2 seconds of delay added: a progress line after 0.12 s, nothing stays loading | Passed | –         | –           |
| No full reloads            | Page changes keep the app loaded                                                   | Passed | –         | –           |
| Typed text survives errors | Checked in saving, comments, login and profile                                     | Passed | –         | –           |

## 14. Look

| Feature                                                      | Test performed                                                                                                   | Result        | Bug found                                                        | Fix applied                                              |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- | ------------- | ---------------------------------------------------------------- | -------------------------------------------------------- |
| Desktop 1440 px, tablet 820 px, phone 390 px, light and dark | 54 pages in 6 variations, 324 views: no overflow, overlapping or unnamed controls, weak contrast or tiny targets | Passed        | –                                                                | –                                                        |
| Pictures that can't be loaded                                | 25 pages with every picture blocked                                                                              | Fixed, passes | 15 of 25 pages showed the browser's broken-picture sign (Medium) | An icon, initials or a quiet frame instead; 25 of 25 now |

## Speed

Measured on a development server, which is slower than a finished build. Three runs each.

| Action                           | Time        |
| -------------------------------- | ----------- |
| Home to Library                  | 0.72–0.78 s |
| Open an item                     | 0.37–0.56 s |
| Open Explore                     | 1.03–1.30 s |
| Open a public profile            | 0.59–1.00 s |
| Open a public collection         | 0.41–0.50 s |
| Open a Community Map, pins shown | 0.91–0.98 s |
| Like                             | 0.02–0.03 s |
| Comment shown as posted          | 0.20–0.27 s |
| Save a quick note                | 0.07–0.18 s |
| Save a chosen suggestion         | 0.36–0.57 s |

| Suggestions          | Shown after the last letter | Of which the outside service |
| -------------------- | --------------------------- | ---------------------------- |
| Movies (Wikipedia)   | 1.2 s                       | 0.9 s                        |
| TV shows (TVmaze)    | 1.1 s                       | 0.8 s                        |
| Books (Open Library) | 2.9 s                       | 2.7 s                        |
| Places (Photon)      | 1.0 s                       | 0.7 s                        |
| Games (Wikipedia)    | 0.6 s                       | 0.4 s                        |
| Recipes (Wikibooks)  | 0.8 s                       | 0.4 s                        |

The app's own share is about 0.3 s, including the short pause that waits for you to finish typing. Books are slow because
Open Library is slow.

## Known limits

- **AI** summaries need a key for an AI service. None is set up, so they were not tested.
- **YouTube** descriptions and lengths are fuller with a free YouTube key. None is set up.
- **TikTok** can't be reached from this network.
- **Instagram** and similar sites show posts only to signed-in visitors, so only the link is kept, and the app says so.
- **Moderation by an administrator** was not tested, because no administrator exists. Two test files create one in their
  setup; they were run without it, and the 25 tests that need it were left out.
- A few dishes and places have no free photo.
- No production build was made, so all times and checks are from development servers.
- On the development server a click can be lost while a page is compiled for the first time. It happened once, and 13
  repeats were fine.
