# Mimi and your vision

What was there, what changed, what I decided and what is still open. 25 December 2026.

## In short

You can now save something, understand it, track it, write what you think of it and share that, in one flow and without writing anything twice. Everything you save starts private.

The AI notes are made with Gemini's free plan, since you added your key on 25 December. I compared real ones with the originals: see [How good the notes are](#how-good-the-notes-are).

## The five places

| Place           | Before                                                            | Now                                                                                                                                              |
| --------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Saved**       | One list with everything in it, opened in small windows           | Only what you capture: links, notes, pictures, PDFs. Every save has its own page with what it covers, its text, your notes, tags and collections |
| **My Library**  | Mixed with the links                                              | Six shelves: Movies, TV shows, Books, Games, Places, Recipes. Each has its own statuses, progress, dates, a rating out of 10 and your review     |
| **Collections** | Private lists, and separate public collections made only of posts | Lists you make by hand, each Public or Private with one switch. Public ones are on your profile. What's private in them stays private            |
| **Community**   | A feed of the people you follow, empty for anyone new             | Discover (everyone), Following and Your posts. A new account sees real posts at once                                                             |
| **Explore**     | Another feed                                                      | The place to find posts, people, collections and maps by topic, kind or name                                                                     |

Home brings these together: the save box, what you added recently, what is under way, your collections and a few posts from Community. Search looks through everything you have, wherever it lives.

## Your vision, point by point

### Save anything

- **Was there:** saving links with title, picture and description.
- **Added:** Mimi copes with nearly every address. It recognizes articles, videos, repositories, papers, posts, PDFs and more, and also gets the author, length, sections and the text where the page allows it. Pasting a link anywhere in Mimi opens the Save window, filled in.
- **When a page can't be read** (many Instagram and Reddit links), Mimi says so, still saves the link, and lets you paste the text yourself.
- **Ready for the extension:** one address, `/save?url=…`, opens the Save window filled in. It never saves by itself, so no website can put things into your account. Sharing from a phone uses the same address.

### Understand it with AI

- **Added:** an overview, a longer summary, key takeaways, main ideas, what's worth remembering, what you can learn, topics and, for GitHub projects, purpose, features and technologies. Each set of notes says what it was made from.
- **Without an AI service** you see facts from the page itself: sections, chapters, length, features from a README. Mimi doesn't call that a summary.
- **On Gemini's free plan** (added after you chose it):
  - Gemini can go through whole videos. Before, only the first 90 minutes would have been watched.
  - A save's title and picture appear as soon as its page has been read. The notes follow by themselves, usually within a minute.
  - Google allows only so many free requests a day (20 for the best model) and turns many away when it's busy. So Mimi has five free models to ask, one after the other. If none has room, the save is complete except for its notes, says so, and they're made later without you doing anything: when you open it, or after your next save.
  - If Gemini can't watch a video, the notes come from its description and say so.
  - Google may use and read what a free key sends. So it gets public pages only: never your files, text you added, private notes or reviews, and never pages shared by a link, such as a Google Doc or an unlisted video.
- The original link is always the main button.

#### How good the notes are

Made by Mimi's own code with the real Gemini, on a test account:

| What                                                | How the notes were                                                                                                                                 |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| A 22-minute video, published only ten days before   | Every point I checked matches the script its maker published. No model can have known it before, and its description says next to nothing about it |
| A one-hour lecture                                  | Specific, and right as far as I can judge. The moments you can jump to are within 17 seconds of the maker's own chapters                           |
| A 46-second Short                                   | All five tips its title promises, with the right commands                                                                                          |
| An article, two GitHub projects, a scientific paper | Right, with the figures that matter                                                                                                                |

What to know about them:

- **Names that are only heard can come out wrong.** A video mentioned the "MIT + No Claude" license, and the notes made it "no cloud".
- **The best model isn't always the one that answers.** The others are right, too, but say less.
- **A model sometimes didn't look at the video** and only repeated its description. Mimi notices that now and asks again. Notes for a video made before 11:25 on 25 December can have this problem: open the save, then "•••" and "Read details again".

### My Library

- **Added:** ratings out of 10 instead of 5 stars (old ratings were doubled, so nothing was lost), a written review, and the statuses you listed for each kind, with season and episode or page progress.
- Finding a movie, choosing "Watched", rating it and writing the review happens in one window.

### Share with Community

- **Added:** one switch, "Share with Community", under your review. It is off every time until you turn it on.
- The post isn't a copy. Rating and review come from your library, so an edit shows everywhere at once. You can hide the rating, take the post back or delete it, and your own record stays.

### Community and Explore

- **Discover** puts new posts first and lifts those that match your interests, your library, what you've liked and who you follow. One person, one kind or one title can't fill the page. Nothing in it is invented.
- From a post you can like, comment, follow, keep the thing in your own library, open its original page and see what others say about it.

### Collections

- **One switch, since later that day:** a collection is Public or Private, and there's no separate public copy of it anymore. New ones are public. The ones you had stayed private, except the one you had already published.
- **What's private in a public collection stays private** until you say otherwise. Mimi asks when you put something in, and "Choose what others see" shows it all at any time. What you take out disappears for others at once.

## Decisions I made for you

- **Five icons instead of the four** you asked for the day before (All saves, Favorites, Collections, Recipes). Your vision names five places, and each needs a door. Recipes are now a shelf in My Library, and Favorites is a heart button above every list.
- **Community is for reading, Explore is for finding.** Two feeds with the same posts would have been confusing.
- **Your review and your notes are separate.** Reviews can be shared, notes never.
- **The app is now called Mimi everywhere.** If you want another name, change it in [src/config/name.ts](../src/config/name.ts) and in the mail texts (`supabase/templates`).
- **AI sees as little as possible.** Your notes, quotes and own words are never sent. Your own files go only to a service that promises not to use them.

## Speed

Clicking around was slow mainly because the site on port 3001 ran in development mode. In that mode a page is only built when somebody opens it, is forgotten again later, and everything else waits meanwhile. That afternoon your own clicks took 3 to 31 seconds, and in the evening your profile took 48 and Home 51. Port 3001 now runs the finished build, where every page is built beforehand.

Then I measured the finished build itself and fixed what still kept it waiting. The same journey through 16 pages, twice, with 1,500 things saved, on this computer:

| From the click until the content is there   | Finished build, before my changes           | Now                      |
| ------------------------------------------- | ------------------------------------------- | ------------------------ |
| First visit, typical                        | 327 ms                                      | 39 ms                    |
| First visit, slowest                        | 370 ms                                      | 117 ms                   |
| Coming back, typical                        | 31 ms                                       | 31 ms                    |
| Coming back, slowest                        | 658 ms                                      | 40 ms                    |
| First visit on a phone, typical             | 325 ms                                      | 49 ms                    |
| A public post, without an account           | 475 ms                                      | 160 ms                   |
| Search box, first results                   | 1,460 ms                                    | 115 ms                   |
| First click while a large PDF is being read | 4,960 ms                                    | 237 ms                   |
| "Show more" in a list of 1,500              | about 350 ms, broken from the sixth time on | 84 to 213 ms, to the end |

What was behind it, and what changed:

1. **Pages waited for the click.** The five places are now ready before you click, and any other link as soon as you reach for it with the mouse or the keyboard.
2. **Pages were loaded again on every visit** because one small part of them could not be kept. What you have seen now stays ready for a few minutes, only in your own browser. It is renewed as soon as something changes: from the extension, in another tab, on another device or by the AI notes.
3. **Slow questions to the database.** Search read every tag for every save, a collection's page loaded all collections, and with 5,000 posts parts of Community and Explore needed 2 to 20 seconds. All of these now take 10 to 170 ms.
4. **Reading a large PDF held up everybody.** It now lets others in all the time.
5. **Long lists broke** at the sixth "Show more". They now go on to the end, and the next part is ready before you press.
6. **Looking up a movie, book or place got stuck** when the connection to the outside service did: Mimi waited 8 seconds and gave up. It now tries a second connection after 1.5 seconds. That evening the internet line lost about every fourth packet. Of 26 questions each, 9 of 10 were answered within 4.0 seconds instead of 7.7, and none stayed unanswered (before: 2). The details of a suggestion now also load while the mouse rests on it.

The development server had also grown to 13 GB of memory. The finished build needs about 0.2 GB.

**Still slower:** opening the site from scratch or refreshing a page takes about 0.4 seconds. 0.3 of them are a fixed pause in React before it replaces a placeholder, and there is no supported way around it.

**After changes to the code** the finished build has to be made again: stop it and run `npm run app`. The [README](../README.md) explains it under "Speed".

## What was tested

Everything ran on your computer with the local database, one test at a time. The numbers are the latest result of each check. After the last fix I repeated everything it touches.

| What                                                                                                                                         | Result          |
| -------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Steps tried in the running app, as a member, a visitor and somebody new                                                                      | 679 of 679 pass |
| Public and private collections, changed later that day: steps tried in the running app, as the owner, a visitor and another member           | 42 of 42 pass   |
| The pages and windows that changed for it, in light and dark on a phone and a desktop, and on a tablet                                       | 45 of 45 pass   |
| Pages checked for overflow, overlaps, weak contrast, missing labels and broken pictures (64 pages in 4 sizes, two of them also in dark mode) | 384 of 384 pass |
| Database tests: who may see and change what                                                                                                  | 439 of 439 pass |
| Unit tests                                                                                                                                   | 845 of 845 pass |
| After the work on speed: the features once more, on the finished build                                                                       | 384 of 384 pass |

The round before the work on speed also found five small bugs, all fixed:

1. With the Masonry or List layout, a page first showed the grid after a reload and then jumped.
2. A scanned document didn't say why nothing could be read from it.
3. A season, episode or page typed while the previous change was being saved got lost.
4. A quote kept from Community was offered again after a reload and could be saved twice.
5. After keeping a book or place from a post, another one with the same name looked kept too.

**Not tested:**

- AI notes for your own files, pictures and scanned PDFs. A free key doesn't get them.
- The moderation screens. They need an administrator, and none exists. One of the database tests about restricted accounts was out of date; it is corrected but has not run again, for the same reason. One condition in that code changed: something that is only in a shared collection can now be taken down as well.
- TikTok, because this network blocks it.

## What I need from you

1. **Before you publish Mimi: another plan for the AI notes.** The free plan isn't allowed for apps used by people in the EEA, Switzerland or the UK, and its few requests a day are shared by everyone who uses Mimi. Claude can be added later for files and longer texts. The [README](../README.md) explains both under "AI configuration".

2. **Posters.** Movie, show and game pictures come from Wikipedia with credit. For a public launch, a licensed source such as TMDB would be safer. It needs a free key.

## What remains

- The browser extension, which you asked me not to build yet.
- Sharing from a phone's share menu works once Mimi is online over HTTPS and installed on the phone.
- The thirteen new database steps (`supabase/migrations/20270104…` to `20270116…`) are only in your local database. Hosted Mimo is untouched.
- The subjects of emails sent locally say "Keepsake" until the local Supabase is restarted.
- Nothing is committed or pushed.
