// End-to-end tests: the real app in Chromium, served by server.mjs exactly as `npm start` serves it.
// Run with `npm run e2e`. Each test gets a fresh browser context, so IndexedDB and localStorage start empty.
import {defineConfig,devices} from '@playwright/test';

// PORT lets several checkouts run the suite at once without reusing each other's server.
const port=Number(process.env.PORT)||4173,url='http://127.0.0.1:'+port;

export default defineConfig({
 testDir:'tests/e2e',
 timeout:30_000,
 expect:{timeout:5_000},
 fullyParallel:true,
 forbidOnly:!!process.env.CI,
 retries:process.env.CI?1:0,
 workers:process.env.CI?2:undefined,
 // In CI, 'github' turns failures and flaky tests into annotations on the run, and the HTML report (uploaded when a job
 // fails) carries a trace of each test's retry: its steps, DOM snapshots, console and network.
 reporter:process.env.CI?[['list'],['github'],['html',{open:'never'}]]:'list',
 use:{baseURL:url,trace:process.env.CI?'on-first-retry':'off',serviceWorkers:'block'},
 projects:[
  {name:'phone',use:{...devices['Pixel 7']}},
  {name:'desktop',use:{...devices['Desktop Chrome'],viewport:{width:1280,height:860}}}
 ],
 webServer:{command:'node server.mjs',env:{PORT:String(port)},url,reuseExistingServer:!process.env.CI,timeout:15_000}
});
