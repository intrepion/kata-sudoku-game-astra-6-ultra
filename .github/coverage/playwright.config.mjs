import {fileURLToPath} from 'node:url';
import base from '../../playwright.config.ts';
export default {
 ...base,testDir:process.env.SUDOKU_COVERAGE_CASES,
 outputDir:process.env.SUDOKU_COVERAGE_OUTPUT,
 webServer:{...base.webServer,cwd:fileURLToPath(new URL('../../',import.meta.url)),
  command:'node node_modules/vite/bin/vite.js --config .github/coverage/vite.config.mjs',
  reuseExistingServer:false},
 use:{...base.use,launchOptions:{...base.use?.launchOptions,chromiumSandbox:process.env.COVERAGE_LOCAL_SANDBOX==='1'},baseURL:'http://127.0.0.1:5186'}
};
