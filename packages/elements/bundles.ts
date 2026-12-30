// The scripts of the elements package, as esbuild options: the Web Components script, which bundles the elements,
// React and the modules' stylesheet, the loader, which draws the chats' buttons and loads the Web Components script
// when the visitor reaches for one, the script of the sign in return page, and the five scripts published beside the
// Web Components script: the MCP client, which it loads the first time a visitor asks a site that names an MCP
// server, pdf.js, which it loads the first time a PDF is read for a model that does not read PDFs, the image decoders
// and the character maps such a PDF may need, and the dictation's audio worklet. Stylesheets come in as minified
// text, for the elements' shadow roots and the page's tokens.

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { transform } from 'esbuild';
import type { BuildOptions, Plugin } from 'esbuild';

// Shopify's limit for the script of an app embed, which the loader stays under.
export const LOADER_LIMIT_BYTES = 10_000;

const minifiedCss: Plugin = {
  name: 'minified-css',
  setup(build) {
    build.onLoad({ filter: /\.css$/ }, async (args) => {
      const { code } = await transform(await readFile(args.path, 'utf8'), { loader: 'css', minify: true });
      return { contents: code.trim(), loader: 'text' };
    });
  },
};

// The modules of core and React that load a script from beside their own file (pdfModule.js, pcmWorkletUrl.js and
// mcpModule.js in their dist) take, in the Web Components script, the address of the copy published beside it. The
// elements' own modules of those names are imported by their .ts names, which the filter leaves alone.
const besideScripts: Plugin = {
  name: 'beside-scripts',
  setup(build) {
    build.onResolve({ filter: /^\.\/(pdfModule|pcmWorkletUrl|mcpModule)\.js$/ }, (args) => ({
      path: resolve(import.meta.dirname, 'src', args.path.slice(2).replace(/\.js$/, '.ts')),
    }));
  },
};

const common: BuildOptions = {
  absWorkingDir: import.meta.dirname,
  bundle: true,
  format: 'iife',
  target: 'es2022',
  minify: true,
  jsx: 'automatic',
  plugins: [minifiedCss],
  define: { 'process.env.NODE_ENV': '"production"' },
  metafile: true,
  logLevel: 'warning',
};

export const elementsBundle = {
  ...common,
  plugins: [minifiedCss, besideScripts],
  entryPoints: ['src/index.ts'],
  outfile: 'dist/aiconnect-elements.js',
  // The byte order mark makes a browser read the script as UTF-8 on a page that declares no character set. The
  // guards' patterns hold letters of other scripts, which esbuild leaves unescaped in a pattern.
  banner: { js: '\uFEFF' },
  sourcemap: true,
} satisfies BuildOptions;

export const loaderBundle = {
  ...common,
  entryPoints: ['src/loader/index.ts'],
  outfile: 'dist/aiconnect-loader.js',
  // A letter of its Hebrew, Arabic and Chinese labels takes 2 or 3 bytes in UTF-8, and 6 when escaped. The byte order
  // mark makes a browser read it as UTF-8 on any page, as with the Web Components script.
  charset: 'utf8',
  banner: { js: '\uFEFF' },
} satisfies BuildOptions;

export const callbackBundle = {
  ...common,
  entryPoints: ['src/callback.ts'],
  outfile: 'dist/aiconnect-callback.js',
} satisfies BuildOptions;

export const pdfBundle = {
  ...common,
  format: 'esm',
  entryPoints: ['src/pdfEntry.ts'],
  outfile: 'dist/aiconnect-pdf.js',
} satisfies BuildOptions;

// The files pdf.js asks for, as the build of @tensorpass/aiconnect writes them (pdfData.mjs).
export const pdfDecodersBundle = {
  ...common,
  format: 'esm',
  entryPoints: ['../core/dist/attachments/pdfData/decoders.js'],
  outfile: 'dist/aiconnect-pdf-decoders.js',
} satisfies BuildOptions;

export const pdfCharacterMapsBundle = {
  ...common,
  format: 'esm',
  entryPoints: ['../core/dist/attachments/pdfData/characterMaps.js'],
  outfile: 'dist/aiconnect-pdf-character-maps.js',
} satisfies BuildOptions;

// Zod, the MCP client's schema library, tries `new Function('')` as it loads, to know whether it may build faster
// parsers. A page whose Content Security Policy has no 'unsafe-eval' refuses it and reports a violation. `jitless`
// turns the try off. Zod reads it from an object it shares with every copy on the page, so it is written into this
// script instead, where it is there before Zod loads and leaves the site's own copy alone.
export const mcpBundle = {
  ...common,
  define: { ...common.define, 'globalThis.__zod_globalConfig': '{"jitless":true}' },
  format: 'esm',
  entryPoints: ['src/mcpEntry.ts'],
  outfile: 'dist/aiconnect-mcp.js',
} satisfies BuildOptions;

export const workletBundle = {
  ...common,
  format: 'esm',
  entryPoints: ['@tensorpass/aiconnect-react/pcmWorklet.js'],
  outfile: 'dist/aiconnect-pcm-worklet.js',
} satisfies BuildOptions;
