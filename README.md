<!-- SlopTank modification notice: added or changed by SlopTank on 2026-07-19, 2026-07-21, 2026-09-09, 2026-12-24. -->
<h1 align="center">Showcellar</h1>
<h3 align="center">A customized web client based on <a href="https://jellyfin.org">Jellyfin Web</a></h3>

---

<p align="center">
<img alt="Showcellar" src="src/assets/img/branding/sloptank-wordmark.svg" width="420"/>
<br/>
<br/>
<a href="https://github.com/aaron13100/Showcellar/blob/master/LICENSE">
<img alt="GPL 2.0 License" src="https://img.shields.io/github/license/aaron13100/Showcellar.svg"/>
</a>
<a href="https://github.com/aaron13100/Showcellar/issues">
<img alt="Issues" src="https://img.shields.io/github/issues/aaron13100/Showcellar.svg"/>
</a>
</p>

Showcellar is a media server based on Jellyfin. Play your own movies and shows in a web browser, and share links that keep working when files change. [See what Showcellar does](https://aaron13100.github.io/Showcellar/).

This repository holds the web client: the pages you see in the browser when you open your Showcellar server. The server and the Mac app are in [Showcellar-server](https://github.com/aaron13100/Showcellar-server).

It is an independent fork: it is not affiliated with, endorsed by, or supported by the Jellyfin
project, and it does not use the Jellyfin name or logo as its own identity.
Showcellar was called SlopTank until December 2026; older releases, notices and some internal names still use that name.

Translations are inherited from upstream Jellyfin Web, whose translation work is managed on the
<a href="https://translate.jellyfin.org/projects/jellyfin/jellyfin-web">Jellyfin Weblate</a>
instance. Showcellar-specific strings are edited directly in `src/strings/en-us.json`.

## Build Process

### Dependencies

- [Node.js](https://nodejs.org/en/download)
- npm (included in Node.js)

### Getting Started

1. Clone or download this repository.

   ```sh
   git clone https://github.com/aaron13100/Showcellar.git
   cd Showcellar
   ```

2. Install build dependencies in the project directory.

   ```sh
   npm install
   ```

3. Run the web client with webpack for local development.

   ```sh
   npm start
   ```

4. Build the client with sourcemaps available.

   ```sh
   npm run build:development
   ```

## Directory Structure

Most new code should be organized under the appropriate app directory unless it is common/shared.

```
.
└── src
    ├── apps
    │   ├── dashboard           # Admin dashboard app
    │   ├── experimental        # New experimental app
    │   ├── stable              # Classic (stable) app
    │   └── wizard              # Startup wizard app
    ├── assets                  # Static assets
    ├── components              # Higher order visual components and React components
    ├── constants               # Common constant values
    ├── controllers             # Legacy page views and controllers 🧹 ❌
    ├── elements                # Basic webcomponents and React equivalents 🧹
    ├── hooks                   # Custom React hooks
    ├── lib                     # Reusable libraries
    │   ├── globalize           # Custom localization library
    │   ├── jellyfin-apiclient  # Supporting code for the deprecated apiclient package
    │   ├── legacy              # Polyfills for legacy browsers
    │   ├── navdrawer           # Navigation drawer library for classic layout
    │   └── scroller            # Content scrolling library
    ├── plugins                 # Client plugins (features dynamically loaded at runtime)
    ├── scripts                 # Random assortment of visual components and utilities 🐉 ❌
    ├── strings                 # Translation files (only commit changes to en-us.json)
    ├── styles                  # Common app Sass stylesheets
    ├── themes                  # Sass and MUI themes
    ├── types                   # Common TypeScript interfaces/types
    └── utils                   # Utility functions
```

- ❌ - Deprecated, do **not** create new files here
- 🧹 - Needs cleanup
- 🐉 - Serious mess (Here be dragons)
