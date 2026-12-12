# Simple Read Later for Readwise

A Chrome and Firefox extension that sends the current tab to the user's Readwise Reader library as a **Later** **Document**, in one action, without touching the page.

## Language

**Save**:
The user's single action, a toolbar click or the keyboard shortcut on a tab that isn't showing the saved ✓, that sends the current tab's URL to Reader as a **Later** **Document**.
_Avoid_: Bookmark, clip, add, send

**Open**:
Showing a saved tab's **Document** in Reader in a new tab, either straight after a **Save** when enabled in **Settings**, or by pressing the toolbar button or the keyboard shortcut again.
_Avoid_: View, read

**Later**:
The Reader location for documents set aside to read; every **Save** lands its **Document** there, including one already in the library.
_Avoid_: Queue, reading list, Inbox

**Document**:
An item in the user's Reader library, created or moved by a **Save**.
_Avoid_: Article, item, link

**Token**:
The user's Readwise access token, entered in **Settings**, which decides whose library receives a **Save**.
_Avoid_: API key, password, credentials

**Settings**:
The extension's own page where the user enters and checks their **Token** and chooses whether to **Open** after a **Save**.
_Avoid_: Options, preferences

**Save outcome**:
What a **Save** ended as, shown as the toolbar button's icon for that tab: saving, saved, or failed, or **Settings** opening when there is no usable **Token**.
_Avoid_: Status, result
