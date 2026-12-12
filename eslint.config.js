// Lint for correctness, not style. Layout comes from Prettier (see README, Development).
// Run with `npm run lint`.
import js from '@eslint/js';
import globals from 'globals';

export default [
 {ignores:['dist/vendor/','.scratch/','node_modules/','android/','test-results/','playwright-report/','coverage/']},
 js.configs.recommended,
 {
  files:['dist/**/*.js'],
  languageOptions:{ecmaVersion:'latest',sourceType:'module',globals:{...globals.browser}},
  // Window properties that read like local variables: a missing declaration of `name` or `status` would otherwise
  // silently use the window's value instead of failing.
  rules:{'no-restricted-globals':['error',...['event','name','status','length','closed','opener','parent','top','origin','self','close','open','find','print','stop'].map(name=>({name,message:`Use window.${name} if the global is really meant.`}))]},
 },
 {
  files:['dist/sw.js'],
  languageOptions:{sourceType:'script',globals:{...globals.serviceworker}},
  rules:{'no-restricted-globals':'off'},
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
   'array-callback-return':'error',
   'no-useless-assignment':'error',
   'no-unused-expressions':['error',{allowShortCircuit:true,allowTernary:true,allowTaggedTemplates:true}],
   'no-sequences':'error',
   'no-throw-literal':'error',
   'prefer-promise-reject-errors':'error',
   'no-eval':'error',
   'no-implied-eval':'error',
   'no-new-func':'error',
  },
 },
];
