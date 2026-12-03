'use strict';

const { app, BrowserWindow, ipcMain, dialog, shell, Menu, session } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const { spawn } = require('child_process');

const APP_TITLE = '星火EDA · 一体化电子设计工作台';
const LOG_DIR = path.join(__dirname, '_shots');
const LOG_PATH = path.join(LOG_DIR, 'electron.log');
try { fs.mkdirSync(LOG_DIR, { recursive: true }); } catch (_) {}
function log(...parts) {
  const line = new Date().toISOString() + ' ' + parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))).join(' ') + '\n';
  try { fs.appendFileSync(LOG_PATH, line); } catch (_) {}
  try { process.stdout.write(line); } catch (_) {}
}
log('BOOT', process.argv.join(' '), 'RUN_AS_NODE=' + process.env.ELECTRON_RUN_AS_NODE);
process.on('uncaughtException', (err) => log('UNCAUGHT', err && err.stack ? err.stack : String(err)));
process.on('unhandledRejection', (err) => log('UNHANDLED', err && err.stack ? err.stack : String(err)));

const args = process.argv.slice(app.isPackaged ? 1 : 2);
const isDev = args.includes('--dev');
const captureArg = args.find((a) => a.startsWith('--capture='));
const pageArg = args.find((a) => a.startsWith('--page='));
const shouldExit = args.includes('--exit-after-capture');

let mainWindow = null;

// 所有用户项目保存在软件目录下的 projects，便于拷贝与备份
const APP_ROOT = __dirname;
const INSTALLED = fs.existsSync(path.join(APP_ROOT, 'install-mode.json'));
const PORTABLE_ROOT = app.isPackaged ? path.dirname(process.execPath) : APP_ROOT;
const dataArg = process.argv.find((a) => a.startsWith('--data-dir='));
const DATA_OVERRIDE = process.env.SPARK_DATA_DIR || (dataArg ? dataArg.slice('--data-dir='.length) : '');
let DOCUMENTS_ROOT = '';
try { DOCUMENTS_ROOT = app.getPath('documents'); } catch (_) {}
if (!DOCUMENTS_ROOT) DOCUMENTS_ROOT = path.join(process.env.USERPROFILE || APP_ROOT, 'Documents');
const DATA_ROOT = DATA_OVERRIDE ? path.resolve(DATA_OVERRIDE) : (INSTALLED ? path.join(DOCUMENTS_ROOT, '星火EDA') : PORTABLE_ROOT);
const PROJECTS_ROOT = path.join(DATA_ROOT, 'projects');
const RUNS_ROOT = path.join(PROJECTS_ROOT, '.runs');
fs.mkdirSync(PROJECTS_ROOT, { recursive: true });
fs.mkdirSync(RUNS_ROOT, { recursive: true });

const allowedRoots = new Set([path.resolve(PROJECTS_ROOT), path.resolve(DATA_ROOT, 'exports')]);

function isInside(parent, child) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function assertWritable(target) {
  const resolved = path.resolve(target);
  for (const root of allowedRoots) {
    if (resolved === root || isInside(root, resolved)) return resolved;
  }
  throw new Error('该路径不在可写目录内：' + resolved);
}

function safeId(id) {
  return String(id || '').replace(/[^a-zA-Z0-9_\-\u4e00-\u9fa5]/g, '_').slice(0, 80) || 'project';
}

function findLtspice() {
  const candidates = [
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'ADI', 'LTspice', 'LTspice.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'ADI', 'LTspice', 'LTspiceXVII.exe'),
    'C:\\Program Files\\ADI\\LTspice\\LTspice.exe',
    'C:\\Program Files\\LTC\\LTspiceXVII\\XVIIx64.exe',
    'C:\\Program Files\\LTC\\LTspiceIV\\scad3.exe',
    'C:\\Program Files (x86)\\LTC\\LTspiceIV\\scad3.exe'
  ];
  for (const p of candidates) {
    try {
      if (p && fs.existsSync(p)) return p;
    } catch (_) {}
  }
  return null;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1500,
    height: 940,
    minWidth: 1180,
    minHeight: 720,
    frame: false,
    show: false,
    backgroundColor: '#080d1a',
    title: APP_TITLE,
    icon: path.join(APP_ROOT, 'app', 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(APP_ROOT, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      spellcheck: false
    }
  });

  Menu.setApplicationMenu(null);
  log('LOAD', path.join(APP_ROOT, 'app', 'index.html'), 'pageArg=' + pageArg);
  const query = {};
  if (pageArg) query.page = pageArg.replace(/^--page=/, '');
  if (args.includes('--autorun')) query.run = '1';
  const viewArg = args.find((a) => a.startsWith('--view='));
  if (viewArg) query.view = viewArg.replace(/^--view=/, '');
  const analysisArg = args.find((a) => a.startsWith('--analysis='));
  if (analysisArg) query.analysis = analysisArg.replace(/^--analysis=/, '');
  const themeArg = args.find((a) => a.startsWith('--theme='));
  if (themeArg) query.theme = themeArg.replace(/^--theme=/, '');
  mainWindow.loadFile(path.join(APP_ROOT, 'app', 'index.html'), {
    query: Object.keys(query).length ? query : undefined
  });

  mainWindow.webContents.on('console-message', (event, level, message, line, source) => {
    const msg = typeof message === 'string' ? message : (event && (event.message || event.text)) || '';
    const lvl = typeof level === 'number' ? level : (event && event.level);
    const lineNo = typeof line === 'number' ? line : (event && event.lineNumber);
    const src = source || (event && event.sourceId) || '';
    log('RENDERER', lvl, lineNo + ':' + src, msg);
  });
  mainWindow.webContents.on('did-fail-load', (_e, code, desc, url) => log('FAIL_LOAD', code, desc, url));
  mainWindow.webContents.on('render-process-gone', (_e, details) => log('RENDER_GONE', details));

  mainWindow.once('ready-to-show', () => {
    log('READY_TO_SHOW');
    mainWindow.show();
    if (isDev) mainWindow.webContents.openDevTools({ mode: 'detach' });
  });

  mainWindow.on('maximize', () => mainWindow.webContents.send('win:state', { maximized: true }));
  mainWindow.on('unmaximize', () => mainWindow.webContents.send('win:state', { maximized: false }));

  mainWindow.webContents.on('did-finish-load', async () => {
    if (args.includes('--selftest')) {
      setTimeout(async () => {
        try {
          const res = await mainWindow.webContents.executeJavaScript(`(async () => {
            const results = [];
            const errors = [];
            window.addEventListener('error', (e) => errors.push('error: ' + e.message));
            window.addEventListener('unhandledrejection', (e) => errors.push('rejection: ' + String(e.reason)));
            const pages = ['home','schematic','sim','fpga','pcb','model','mall','bom','settings'];
            for (const p of pages) {
              try {
                await window.sparkApp.navigate(p);
                await new Promise((r) => setTimeout(r, 700));
                const view = document.querySelector('#view');
                results.push(p + ':ok:' + (view ? view.querySelectorAll('*').length : -1));
              } catch (e) { results.push(p + ':ERR:' + (e && e.message)); }
            }
            try {
              await window.sparkApp.navigate('model');
              await new Promise((r) => setTimeout(r, 900));
              const stl = window.__sparkBuildSTL ? window.__sparkBuildSTL() : null;
              results.push('stl:' + (stl ? stl.triCount + '/' + stl.meshes + '/' + stl.bytes : 'null'));
            } catch (e) { results.push('stl:ERR:' + (e && e.message)); }
            try {
              await window.sparkApp.navigate('schematic');
              await new Promise((r) => setTimeout(r, 500));
              const before = window.sparkApp.project.schematic.components.length;
              document.querySelector('.lib-item[data-type=R]')?.click();
              const cv = document.querySelector('#sch-canvas');
              const rect = cv.getBoundingClientRect();
              const opt = { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2, bubbles: true, button: 0 };
              cv.dispatchEvent(new MouseEvent('mousedown', opt));
              window.dispatchEvent(new MouseEvent('mouseup', opt));
              const after = window.sparkApp.project.schematic.components.length;
              document.dispatchEvent(new CustomEvent('spark:action', { detail: { action: 'undo' } }));
              const undone = window.sparkApp.project.schematic.components.length;
              results.push('sch-add:' + before + '>' + after + '>' + undone);
            } catch (e) { results.push('sch-add:ERR:' + (e && e.message)); }
            try {
              await window.sparkApp.navigate('fpga');
              await new Promise((r) => setTimeout(r, 700));
              document.querySelector('#fp-run')?.click();
              await new Promise((r) => setTimeout(r, 1200));
              const txt = document.querySelector('#fp-console')?.textContent || '';
              results.push('fpga-run:' + (/仿真完成/.test(txt) ? 'ok' : 'fail') + ':' + txt.slice(-80).replace(/\\s+/g, ' '));
            } catch (e) { results.push('fpga-run:ERR:' + (e && e.message)); }
            try {
              await window.sparkApp.navigate('mall');
              await new Promise((r) => setTimeout(r, 2000));
              const wv = document.querySelector('webview');
              results.push('mall-url:' + (wv && wv.getURL ? wv.getURL() : 'none'));
            } catch (e) { results.push('mall-url:ERR:' + (e && e.message)); }
            return { results, errors, title: document.title };
          })()`);
          log('SELFTEST ' + JSON.stringify(res));
        } catch (err) {
          log('SELFTEST_FAIL ' + (err && err.stack ? err.stack : err));
        }
        app.quit();
      }, 1600);
      return;
    }
    if (!captureArg) return;
    const target = captureArg.slice('--capture='.length);
    setTimeout(async () => {
      try {
        const image = await mainWindow.webContents.capturePage();
        await fsp.writeFile(target, image.toPNG());
        console.log('CAPTURED ' + target);
      } catch (err) {
        console.error('CAPTURE FAILED', err);
      }
      if (shouldExit) app.quit();
    }, 3200);
  });
}

// ---------- 内嵌商城 webview 安全策略 ----------
app.on('web-contents-created', (_event, contents) => {
  contents.on('will-attach-webview', (event, webPreferences, params) => {
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    const url = params.src || '';
    if (!/^https:\/\/([a-z0-9-]+\.)*(szlcsc\.com|lcsc\.com|jlc\.com|lcscmall\.com)\//i.test(url)) {
      event.preventDefault();
    }
  });

  contents.on('did-attach-webview', (_e, guest) => {
    guest.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 1100,
            height: 760,
            autoHideMenuBar: true,
            webPreferences: { contextIsolation: true, nodeIntegration: false }
          }
        };
      }
      return { action: 'deny' };
    });
    guest.on('will-navigate', (e, url) => {
      if (!/^https?:\/\//i.test(url)) e.preventDefault();
    });
  });
});

// ---------- IPC ----------
ipcMain.handle('app:info', () => ({
  version: app.getVersion(),
  electron: process.versions.electron,
  chrome: process.versions.chrome,
  node: process.versions.node,
  platform: process.platform,
  appRoot: APP_ROOT,
  projectsRoot: PROJECTS_ROOT,
  dataRoot: DATA_ROOT,
  installed: INSTALLED,
  ltspicePath: findLtspice(),
  locale: app.getLocale()
}));

ipcMain.handle('win:minimize', () => mainWindow && mainWindow.minimize());
ipcMain.handle('win:toggleMax', () => {
  if (!mainWindow) return false;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
  return mainWindow.isMaximized();
});
ipcMain.handle('win:close', () => mainWindow && mainWindow.close());
ipcMain.handle('win:isMax', () => !!(mainWindow && mainWindow.isMaximized()));

ipcMain.handle('ltspice:detect', () => ({ path: findLtspice() }));

ipcMain.handle('ltspice:run', async (_e, payload) => {
  const exe = (payload && payload.exe) || findLtspice();
  if (!exe) {
    return { ok: false, error: '未检测到 LTspice，请在「设置 → 仿真引擎」中指定 LTspice.exe 路径。' };
  }
  if (!fs.existsSync(exe)) {
    return { ok: false, error: 'LTspice 路径不存在：' + exe };
  }
  const name = safeId(payload.name || 'circuit');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const runDir = path.join(RUNS_ROOT, name + '_' + stamp);
  await fsp.mkdir(runDir, { recursive: true });
  const netPath = path.join(runDir, 'circuit.net');
  let netlist = String(payload.netlist || '');
  netlist = netlist.replace(/\r\n/g, '\n').replace(/[^\x09\x0a\x0d\x20-\x7e]/g, '?');
  if (!netlist.trim()) return { ok: false, error: '网表为空，无法仿真。' };
  await fsp.writeFile(netPath, netlist, 'ascii');

  const started = Date.now();
  return await new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    let proc;
    try {
      proc = spawn(exe, ['-b', '-ascii', '-Run', netPath], {
        cwd: runDir,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      });
    } catch (err) {
      return resolve({ ok: false, error: '启动 LTspice 失败：' + err.message });
    }
    const timer = setTimeout(() => {
      try { proc.kill(); } catch (_) {}
    }, 120000);

    proc.stdout.on('data', (d) => (stdout += d.toString()));
    proc.stderr.on('data', (d) => (stderr += d.toString()));
    proc.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ok: false, error: 'LTspice 运行失败：' + err.message });
    });
    proc.on('close', async (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);

      const base = path.join(runDir, 'circuit');
      let raw = '';
      let opRaw = '';
      for (let i = 0; i < 30; i++) {
        if (fs.existsSync(base + '.raw') && fs.statSync(base + '.raw').size > 0) break;
        await new Promise((r) => setTimeout(r, 120));
      }
      try { raw = await fsp.readFile(base + '.raw', 'utf8'); } catch (_) {}
      try { opRaw = await fsp.readFile(base + '.op.raw', 'utf8'); } catch (_) {}
      let log = '';
      try { log = await fsp.readFile(base + '.log', 'utf8'); } catch (_) {}
      if (!log) log = [stdout, stderr].filter(Boolean).join('\n');

      const ok = !!(raw || opRaw) && code === 0;
      let error = '';
      if (!ok) {
        const m = log.match(/Error[^\n]*|Fatal[^\n]*|错误[^\n]*/i);
        error = m ? m[0] : '仿真未产生结果，请查看引擎日志。';
      }
      resolve({
        ok,
        code,
        raw,
        opRaw,
        log,
        rawPath: fs.existsSync(base + '.raw') ? base + '.raw' : '',
        opRawPath: fs.existsSync(base + '.op.raw') ? base + '.op.raw' : '',
        runDir,
        elapsed: Date.now() - started,
        error
      });
    });
  });
});

ipcMain.handle('project:list', async () => {
  const items = [];
  let entries = [];
  try { entries = await fsp.readdir(PROJECTS_ROOT, { withFileTypes: true }); } catch (_) {}
  for (const ent of entries) {
    if (!ent.isFile() || !ent.name.endsWith('.json')) continue;
    try {
      const full = path.join(PROJECTS_ROOT, ent.name);
      const data = JSON.parse(await fsp.readFile(full, 'utf8'));
      items.push({
        id: data.id || ent.name.replace(/\.json$/, ''),
        name: data.name || '未命名项目',
        template: data.template || '',
        updatedAt: data.updatedAt || '',
        createdAt: data.createdAt || '',
        stats: data.stats || {},
        path: full
      });
    } catch (_) {}
  }
  items.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  return items;
});

ipcMain.handle('project:load', async (_e, id) => {
  const file = path.join(PROJECTS_ROOT, safeId(id) + '.json');
  try {
    return { ok: true, data: JSON.parse(await fsp.readFile(file, 'utf8')), path: file };
  } catch (err) {
    return { ok: false, error: '项目不存在或已损坏：' + err.message };
  }
});

ipcMain.handle('project:save', async (_e, project) => {
  try {
    if (!project || !project.id) throw new Error('缺少项目 ID');
    project.updatedAt = new Date().toISOString();
    const file = path.join(PROJECTS_ROOT, safeId(project.id) + '.json');
    const tmp = file + '.tmp';
    await fsp.writeFile(tmp, JSON.stringify(project, null, 2), 'utf8');
    await fsp.rename(tmp, file);
    return { ok: true, path: file, updatedAt: project.updatedAt };
  } catch (err) {
    return { ok: false, error: '保存失败：' + err.message };
  }
});

ipcMain.handle('project:delete', async (_e, id) => {
  try {
    await fsp.unlink(path.join(PROJECTS_ROOT, safeId(id) + '.json'));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('dialog:openFile', async (_e, opts) => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: (opts && opts.title) || '打开文件',
    filters: (opts && opts.filters) || [{ name: '所有文件', extensions: ['*'] }],
    properties: ['openFile']
  });
  if (res.canceled || !res.filePaths.length) return { ok: false };
  return { ok: true, path: res.filePaths[0] };
});

ipcMain.handle('dialog:chooseDir', async (_e, opts) => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: (opts && opts.title) || '选择文件夹',
    properties: ['openDirectory', 'createDirectory']
  });
  if (res.canceled || !res.filePaths.length) return { ok: false };
  allowedRoots.add(path.resolve(res.filePaths[0]));
  return { ok: true, path: res.filePaths[0] };
});

ipcMain.handle('file:readText', async (_e, p) => {
  try {
    return { ok: true, content: await fsp.readFile(p, 'utf8') };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('export:saveText', async (_e, payload) => {
  try {
    const res = await dialog.showSaveDialog(mainWindow, {
      title: payload.title || '导出文件',
      defaultPath: path.join(DATA_ROOT, 'exports', payload.defaultName || 'export.txt'),
      filters: payload.filters || [{ name: '所有文件', extensions: ['*'] }]
    });
    if (res.canceled || !res.filePath) return { ok: false };
    const target = path.resolve(res.filePath);
    allowedRoots.add(path.dirname(target));
    await fsp.mkdir(path.dirname(target), { recursive: true });
    await fsp.writeFile(target, String(payload.content || ''), 'utf8');
    return { ok: true, path: target };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('export:saveBinary', async (_e, payload) => {
  try {
    const res = await dialog.showSaveDialog(mainWindow, {
      title: payload.title || '导出文件',
      defaultPath: path.join(DATA_ROOT, 'exports', payload.defaultName || 'export.bin'),
      filters: payload.filters || [{ name: '所有文件', extensions: ['*'] }]
    });
    if (res.canceled || !res.filePath) return { ok: false };
    const target = path.resolve(res.filePath);
    allowedRoots.add(path.dirname(target));
    await fsp.mkdir(path.dirname(target), { recursive: true });
    await fsp.writeFile(target, Buffer.from(payload.base64 || '', 'base64'));
    return { ok: true, path: target };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('export:saveMany', async (_e, payload) => {
  try {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: payload.title || '选择导出文件夹',
      properties: ['openDirectory', 'createDirectory']
    });
    if (res.canceled || !res.filePaths.length) return { ok: false };
    const root = path.resolve(res.filePaths[0]);
    allowedRoots.add(root);
    const folder = path.join(root, safeId(payload.folder || 'SparkEDA_Export'));
    await fsp.mkdir(folder, { recursive: true });
    for (const f of payload.files || []) {
      const target = path.join(folder, f.name);
      await fsp.mkdir(path.dirname(target), { recursive: true });
      await fsp.writeFile(target, String(f.content || ''), 'utf8');
    }
    return { ok: true, path: folder, count: (payload.files || []).length };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('shell:openExternal', async (_e, url) => {
  if (!/^https?:\/\//i.test(url)) return { ok: false };
  await shell.openExternal(url);
  return { ok: true };
});

ipcMain.handle('shell:openPath', async (_e, p) => {
  try {
    const err = await shell.openPath(p);
    return err ? { ok: false, error: err } : { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// 让 localStorage 等持久化在软件目录，避免污染系统
app.setPath('userData', DATA_OVERRIDE ? path.join(DATA_ROOT, '.userdata') : (INSTALLED ? path.join(app.getPath('appData'), '星火EDA') : path.join(PORTABLE_ROOT, '.userdata')));

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
