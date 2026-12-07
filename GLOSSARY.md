# Simple Read Later for Readwise

A Chrome and Firefox extension that sends the current tab to the user's Readwise Reader library as a **Later** **Document**, in one action, without touching the page.

## Language

**Save**:
The user's single action, a toolbar click or the keyboard shortcut, that sends the current tab's URL to Reader as a **Later** **Document**.
_Avoid_: Bookmark, clip, add, send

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
The extension's own page where the user enters and checks their **Token**.
_Avoid_: Options, preferences

**Save outcome**:
What a **Save** ended as, shown on the toolbar button for that tab: saving (…), saved (✓), or failed (!), or **Settings** opening when there is no usable **Token**.
_Avoid_: Status, result
