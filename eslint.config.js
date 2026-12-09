// Lint for correctness, not style: the app's compact hand-written style is deliberate.
// Run with `npm run lint`.
import js from '@eslint/js';
import globals from 'globals';

export default [
 {ignores:['dist/vendor/','.scratch/','node_modules/','android/','test-results/','playwright-report/','coverage/']},
 js.configs.recommended,
 {
  files:['dist/**/*.js'],
  languageOptions:{ecmaVersion:'latest',sourceType:'module',globals:{...globals.browser}},
 },
 {
  files:['dist/sw.js'],
  languageOptions:{sourceType:'script',globals:{...globals.serviceworker}},
 },
 {
  files:['tests/**/*.{js,mjs}','scripts/**/*.mjs','*.js','*.mjs'],
  languageOptions:{ecmaVersion:'latest',sourceType:'module',globals:{...globals.node,...globals.browser}},
 },
 {
  rules:{
   'no-unused-vars':['error',{args:'none',caughtErrors:'none',ignoreRestSiblings:true}],
   'no-empty':['error',{allowEmptyCatch:true}],
   'no-shadow-restricted-names':'error',
   'no-self-compare':'error',
   'no-template-curly-in-string':'error',
   'no-unmodified-loop-condition':'error',
   'no-unreachable-loop':'error',
   'no-constructor-return':'error',
   'no-promise-executor-return':'error',
   'no-use-before-define':['error',{functions:false,classes:false,variables:false}],
   eqeqeq:['error','smart'],
  },
 },
];
