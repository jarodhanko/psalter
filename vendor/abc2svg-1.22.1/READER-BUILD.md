# Rebuild the reader engraving core

This distribution includes the source for the separately loaded abc2svg 1.22.1 screen library and its embedded music font. The dated change in core/draw.js preserves ordinary slurs across a system break. The upstream library uses LGPL-3.0-or-later. The font and the notehead outlines extracted from it use OFL-1.1.

Using Node.js, run this command from the directory containing this document. It builds a readable, unminified replacement without network access or extra packages.

~~~sh
node rebuild-reader-core.mjs > abc2svg-1.22.1.js
~~~

Place the resulting file at public/preview-renderer/abc2svg-1.22.1.js in the reader source and rebuild the reader. The worker loads that URL as a separate script. The font source is in font/abc2svg.sfd. The upstream FontForge commands appear in build.ninja. The upstream scripts also describe optional modules outside this screen library.

The distributed minified library and this unminified rebuild have different byte hashes. Both use the same core source and the supplied font.js. The application packages this directory into its downloadable corresponding-source archive during each build.
