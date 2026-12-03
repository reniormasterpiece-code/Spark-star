'use strict';

const path = require('path');

const args = process.argv.slice(1);
const isSetup = args.includes('--setup') || args.includes('--setup-mode') || /setup/i.test(path.basename(process.execPath));

require(isSetup ? './setup-main.js' : './main.js');
