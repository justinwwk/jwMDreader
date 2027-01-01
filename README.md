# jwMDreader

An offline Markdown reader and editor for your browser.

[Open jwMDreader online](https://justinwwk.github.io/jwMDreader/)

## Use it offline

1. Download the `jwMDreader-<version>.zip` file from [GitHub Releases](https://github.com/justinwwk/jwMDreader/releases), extract it, and open `index.html` in Chrome or Edge. If you cloned the repo, open [index.html](index.html) directly.
2. Drop a Markdown file anywhere in the reader or choose **Open file**.
3. Use **Text** to edit the source in a terminal-style font, or **Markdown** to edit the formatted document. Both views share the same document.
4. Choose **Save** or press **Ctrl+S** (**⌘S** on a Mac). When the browser grants write access, Save updates the opened file. Otherwise it downloads a Markdown copy.

The reader runs entirely in the browser and keeps your Markdown files on your device. The downloaded version works without an internet connection.

The preview supports standard Markdown, tables, and strikethrough. Switching views alone preserves the source. Formatting in edited sections can be rewritten as equivalent Markdown. The preview displays image references as alt text and treats raw HTML as text.

## Bundled dependencies

[Markdown-it 15.3.0](https://github.com/markdown-it/markdown-it), [Turndown 7.2.5](https://github.com/mixmark-io/turndown), and [Turndown Plugin GFM 1.0.2](https://github.com/mixmark-io/turndown-plugin-gfm) are bundled in `vendor/` with their MIT licenses.
