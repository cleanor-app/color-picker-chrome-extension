# Store listing: Color Picker & Eyedropper

Pasted into the dashboard by hand, once. The API cannot write any of this.

**Why this extension exists:** the colour-picker cluster is **123,400 searches a month across
24 keywords**, the biggest single cluster on the board (Keyword Planner, extension-intent,
brands stripped, 2026-07-14). Top terms: "chrome add on color picker" (12,100), "chrome color
picker plugin" (12,100), "chrome extension colour picker" (12,100).

---

## Name (45 char limit)

```
Color Picker & Eyedropper: Pick Any Color
```

## Short description (132 char limit)

```
Pick any color on any page with a magnified eyedropper, copy it as HEX, RGB or HSL, and pull the whole page's palette. On device.
```

## Category

`Developer Tools`

## Detailed description

```
Pick any colour on any web page, and get it as HEX, RGB or HSL in one click.

A MAGNIFIER, NOT A GUESS

Most colour pickers hand you a crosshair and hope. This one shows a magnified loupe with the exact pixel you are about to take outlined in the middle, so picking a colour out of a photo, a gradient, or a one-pixel border is a matter of aiming rather than luck.

Click to take it. Esc to cancel.

THE WHOLE PAGE'S PALETTE

One click also gives you the eight colours a page is actually built from, read from the page as it is rendered, not from its stylesheet. That is the difference between what a site declares and what it really shows you.

EVERY FORMAT, ONE CLICK TO COPY

HEX, RGB and HSL, each one a button that copies it. The last 24 colours you picked are kept, so the one you liked twenty minutes ago is still there.

PRIVATE BY DEFAULT

Colours are read from your own screen, on your own device. Nothing is uploaded, there is no server, and there is no account.

The extension asks for NO access to the websites you visit. Check the permissions on this listing: there is no "read your data on all websites", because it does not need it. It can see a page only in the moment you point the picker at it.

NO CATCHES

Free. No sign-up. No trial. No upsell inside the extension.

Made by Cleanor Labs, which also makes free browser tools for colour contrast, palettes, format conversion and shades at cleanor.app, all of which run on your device too.
```

## Justification for the permissions (the review team reads this)

- `activeTab` + `scripting`: read the page the user pointed the picker at, in that moment only.
- `clipboardWrite`: copy the colour code, when the user clicks copy.
- `storage`: remember the last 24 colours and the last palette. Nothing else.
- `contextMenus`: the right-click entries.
- **No host permissions.** Say it plainly: the extension never asks for access to all sites.

## Single purpose (required field)

```
Pick a colour from the page the user is viewing and show it as HEX, RGB or HSL, and extract the page's dominant colours.
```

## Engineering note, for whoever maintains this

It does NOT use the native `EyeDropper` API, and that is deliberate. Called from a popup, Chrome
closes the popup to show the eyedropper, which aborts the promise you were awaiting. Injected
into the page, it needs transient user activation that a programmatic injection does not carry.
And it offers no magnifier, so on a photo you are picking a pixel you cannot see. Instead this
captures the visible tab and lets the user pick from a magnified canvas, which also gives the
page palette for free.
