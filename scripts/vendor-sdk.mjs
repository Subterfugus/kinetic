// Bundles the official Anthropic TypeScript SDK into one browser ES module at dist/vendor/anthropic.js.
// The app has no build step, so the bundle is committed. Re-run `npm run vendor` after changing the pinned SDK version.
import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
const version=JSON.parse(readFileSync(new URL('../node_modules/@anthropic-ai/sdk/package.json',import.meta.url))).version;
await build({stdin:{contents:"export {default} from '@anthropic-ai/sdk';export * from '@anthropic-ai/sdk';",resolveDir:new URL('..',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1'),loader:'js'},bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true,legalComments:'eof',outfile:'dist/vendor/anthropic.js',banner:{js:`// @anthropic-ai/sdk ${version} (MIT), bundled by scripts/vendor-sdk.mjs. Do not edit.`}});
console.log('dist/vendor/anthropic.js: @anthropic-ai/sdk '+version);
