# Save to Mimi

The browser extension for Chrome and Edge. One click saves what you're looking at to Mimi, and a
small note in the corner of the page says so. There's nothing to confirm.

- **A page:** press the Mimi button or Alt+Shift+M, or right-click the page.
- **A link:** right-click it.
- **Words:** select them and right-click. They become a note, up to 20,000 characters.

The note says "Saved" right away, and Mimi gets it behind the scenes. When Mimi is slow, stopped or out
of reach, what you pressed is kept on this computer and sent again by itself: after half a minute,
then less and less often, up to once an hour, also after the browser was closed. It's given up after
30 days. It's only ever saved for the account you were signed in to when you pressed.

What you have already isn't saved twice: the note says it's there, with a link to it. Signed out? The
sign-in page opens, and what you pressed is saved once you've signed in. It waits in the browser's
memory for up to an hour, or until the browser closes.

Pages of the browser itself, files on the computer, `localhost` and Mimi's own pages can't be saved.

## Installing it

1. Start Mimi (`npm run dev`, with Supabase running).
2. Open `chrome://extensions` (Edge: `edge://extensions`) and switch on **Developer mode**.
3. Choose **Load unpacked** and pick this `extension` folder.
4. Pin **Save to Mimi** from the puzzle-piece menu.

After changing a file here, or getting a new version, press the reload arrow on the extension's
card. If the shortcut does nothing, another extension has it: set your own at
`chrome://extensions/shortcuts`.

The development server prepares each address again when it hasn't been used for a while. On a busy
computer that takes long, so a save can be in your library a while after the note.

## How it works

- `background.js` hears the button, the shortcut and the menu.
- `outbox.js` keeps what was pressed until Mimi has it, and sends it again if need be. It also
  remembers which account Mimi said is signed in: only then is "Saved" said before Mimi answers.
- `save.js` asks Mimi to save (`/api/library/capture`, see "Saving" in the main README) and puts the
  answer into words. The browser adds your own Mimi session; the extension never sees it.
- `sign-in.js` keeps what was pressed while signed out, and saves it after.
- `tell.js` shows the note, or a system notification where extensions can't write on the page.
  Clicking the notification opens Mimi.

It can read a tab only when you use it there (`activeTab`), and the only site it can reach is Mimi
(`host_permissions`). Tests: `src/features/save/extension.test.ts` and
`tests/integration/instant-save.test.ts`.

Once Mimi is online, change its address in `config.js` and in `host_permissions` in `manifest.json`.
The icons are drawn from `src/app/icon.svg`. In the smallest, the eyes and the beak are larger, or they would vanish.
