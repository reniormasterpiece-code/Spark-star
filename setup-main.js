'use strict';

const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const fsp = fs.promises;
const { execFileSync, spawn } = require('child_process');

// 安装器自己的缓存放到临时目录，避免在 Program Files 或受控 AppData 中写入失败
const SETUP_DATA = path.join(process.env.TEMP || os.tmpdir(), '星火EDA-Setup');
try { fs.mkdirSync(SETUP_DATA, { recursive: true }); } catch (_) {}
try { app.setPath('userData', SETUP_DATA); } catch (_) {}
try { app.setPath('sessionData', SETUP_DATA); } catch (_) {}

const VERSION = '1.0.0';
const PRODUCT = '星火EDA';
const RUNTIME_ROOT = path.dirname(process.execPath);
const APP_SOURCE = __dirname;
const PAYLOAD_ROOT = path.join(process.resourcesPath, 'setup-payload');
const DEFAULT_DIR = path.join(process.env.LOCALAPPDATA || app.getPath('appData'), 'Programs', PRODUCT);
const SETUP_ARGS = process.argv.slice(1);
const SILENT = SETUP_ARGS.includes('--silent');
const CAPTURE = (() => {
  const a = SETUP_ARGS.find((x) => x.startsWith('--capture='));
  return a ? a.slice('--capture='.length) : '';
})();
const argValue = (name) => {
  const a = SETUP_ARGS.find((x) => x.startsWith(name + '='));
  return a ? a.slice(name.length + 1) : '';
};
const LOG_PATH = path.join(path.dirname(process.execPath), 'setup.log');

let win = null;

function log(...parts) {
  try {
    fs.appendFileSync(LOG_PATH, new Date().toISOString() + ' ' + parts.map((p) => typeof p === 'string' ? p : JSON.stringify(p)).join(' ') + '\n');
  } catch (_) {}
}
process.on('uncaughtException', (e) => log('UNCAUGHT', e.stack || String(e)));
process.on('unhandledRejection', (e) => log('UNHANDLED', e && e.stack ? e.stack : String(e)));
log('SETUP_BOOT', process.argv.join(' '));

function payloadPath(...p) {
  return path.join(PAYLOAD_ROOT, ...p);
}

function freeSpaceMB(dir) {
  try {
    const root = path.parse(path.resolve(dir)).root;
    const st = fs.statfsSync(root);
    return Math.round((st.bavail * st.bsize) / 1024 / 1024);
  } catch (_) { return -1; }
}

function assertSafeDir(dir) {
  if (!dir || typeof dir !== 'string') throw new Error('安装目录不能为空');
  const abs = path.resolve(dir);
  if (abs.length < 4) throw new Error('安装目录太短，请选择子文件夹');
  if (abs === path.parse(abs).root) throw new Error('不能直接安装到磁盘根目录');
  if (abs === path.resolve(RUNTIME_ROOT) || abs === path.resolve(PAYLOAD_ROOT) || abs === path.resolve(APP_SOURCE)) throw new Error('不能覆盖安装包自身目录');
  if (abs.startsWith(path.resolve(PAYLOAD_ROOT) + path.sep)) throw new Error('不能安装到安装包内部');
  if (abs.startsWith(path.resolve(APP_SOURCE) + path.sep)) throw new Error('不能安装到安装包内部');
  if (abs.startsWith(path.resolve(RUNTIME_ROOT) + path.sep)) throw new Error('不能安装到安装包内部');
  const home = process.env.USERPROFILE || '';
  if (home && abs === path.resolve(home)) throw new Error('不能直接安装到用户主目录');
  return abs;
}

function collectFiles(root, skipNames = new Set()) {
  const out = [];
  const walk = (dir, rel) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const ent of entries) {
      const r = rel ? path.join(rel, ent.name) : ent.name;
      if (skipNames.has(ent.name)) continue;
      if (ent.isDirectory()) walk(path.join(dir, ent.name), r);
      else if (ent.isFile()) out.push(r);
    }
  };
  walk(root, '');
  return out;
}

async function copyWithProgress(src, dst, rel, onOne, skip) {
  const s = path.join(src, rel), d = path.join(dst, rel);
  if (skip && skip(rel)) return;
  const st = fs.statSync(s);
  if (st.isDirectory()) {
    fs.mkdirSync(d, { recursive: true });
    for (const ent of fs.readdirSync(s)) await copyWithProgress(s, d, ent, onOne, skip);
  } else {
    fs.mkdirSync(path.dirname(d), { recursive: true });
    await fsp.copyFile(s, d);
    onOne(rel);
  }
}

async function copyRuntime(target, report) {
  const setupExe = path.basename(process.execPath);
  const skip = (rel) => {
    const base = path.basename(rel);
    if (base === 'resources') return true;
    if (base === 'setup.log') return true;
    if (base === '_shots') return true;
    if (base === '.userdata') return true;
    if (base === 'projects') return true;
    return false;
  };
  const entries = fs.readdirSync(RUNTIME_ROOT, { withFileTypes: true });
  for (const ent of entries) {
    const rel = ent.name;
    if (skip(rel)) continue;
    if (ent.isFile() && ent.name.toLowerCase() === setupExe.toLowerCase()) {
      await fsp.copyFile(path.join(RUNTIME_ROOT, ent.name), path.join(target, '星火EDA.exe'));
      report(rel);
      continue;
    }
    await copyWithProgress(RUNTIME_ROOT, target, rel, report, skip);
  }
}

function makeShortcut(link, target, icon, args = '', desc = '') {
  try {
    fs.mkdirSync(path.dirname(link), { recursive: true });
    if (shell.writeShortcutLink(link, fs.existsSync(link) ? 'replace' : 'create', {
      target, args, cwd: path.dirname(target), icon, iconIndex: 0, description: desc || '星火EDA · 一体化电子设计工作台'
    })) return true;
  } catch (err) {
    log('SHORTCUT_ERR', link, err.message);
  }
  try {
    const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
    const ps = `$s=(New-Object -ComObject WScript.Shell).CreateShortcut(${q(link)});` +
      `$s.TargetPath=${q(target)};$s.WorkingDirectory=${q(path.dirname(target))};` +
      `$s.IconLocation=${q(icon + ',0')};$s.Arguments=${q(args)};$s.Description=${q(desc || '星火EDA')};$s.Save()`;
    const encoded = Buffer.from(ps, 'utf16le').toString('base64');
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded], { windowsHide: true, stdio: 'ignore' });
    return fs.existsSync(link);
  } catch (err) {
    log('SHORTCUT_FALLBACK_ERR', link, err.message);
    return false;
  }
}

function psRun(script) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded], { windowsHide: true, stdio: 'ignore' });
}

function regAdd(key, name, value, type = 'REG_SZ') {
  const args = ['add', key, '/v', name, '/t', type, '/d', String(value), '/f'];
  try {
    execFileSync('reg.exe', args, { windowsHide: true, stdio: 'ignore' });
    return;
  } catch (err) {
    // 部分受限环境禁止 reg.exe，改用 PowerShell 写注册表
    const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
    const psKey = 'HKCU:\\' + key.replace(/^HKCU\\/i, '');
    const psType = type === 'REG_DWORD' ? 'DWord' : 'String';
    const val = type === 'REG_DWORD' ? Number(value) : String(value);
    psRun(`New-Item -Path ${q(psKey)} -Force | Out-Null; New-ItemProperty -Path ${q(psKey)} -Name ${q(name)} -Value ${val} -PropertyType ${psType} -Force | Out-Null`);
  }
}

function writeRegistry(dir, exe, uninstaller, sizeKB) {
  const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\星火EDA';
  regAdd(key, 'DisplayName', '星火EDA');
  regAdd(key, 'DisplayVersion', VERSION);
  regAdd(key, 'Publisher', '星火EDA');
  regAdd(key, 'InstallLocation', dir);
  regAdd(key, 'DisplayIcon', `"${exe}",0`);
  regAdd(key, 'UninstallString', `"${uninstaller}"`);
  regAdd(key, 'QuietUninstallString', `"${uninstaller}" /S`);
  regAdd(key, 'NoModify', 1, 'REG_DWORD');
  regAdd(key, 'NoRepair', 1, 'REG_DWORD');
  regAdd(key, 'EstimatedSize', sizeKB, 'REG_DWORD');
}

async function install(options = {}) {
  const progress = (percent, phase, detail = '') => {
    if (win && !win.isDestroyed()) win.webContents.send('setup:progress', { percent, phase, detail });
    log('PROGRESS', percent, phase, detail);
  };
  try {
    const target = assertSafeDir(options.dir || DEFAULT_DIR);
    const desktop = options.desktop !== false;
    const startmenu = options.startmenu !== false;
    const free = freeSpaceMB(target);
    if (free >= 0 && free < 420) throw new Error(`安装盘剩余空间不足：${free} MB，至少需要 420 MB`);
    const payloadApp = APP_SOURCE;
    if (!fs.existsSync(path.join(payloadApp, 'main.js'))) throw new Error('安装包缺少应用文件，请重新下载安装包');
    if (!fs.existsSync(RUNTIME_ROOT)) throw new Error('安装包运行文件缺失');

    progress(2, '检查安装环境', target);
    try { execFileSync('taskkill', ['/IM', '星火EDA.exe', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch (_) {}
    await new Promise((r) => setTimeout(r, 120));

    progress(5, '准备安装目录', target);
    if (fs.existsSync(target)) fs.rmSync(target, { recursive: true, force: true });
    fs.mkdirSync(target, { recursive: true });

    // 统计文件数量
    const runtimeFiles = collectFiles(RUNTIME_ROOT, new Set(['resources', 'setup.log', '_shots', '.userdata', 'projects', path.basename(process.execPath)]))
      .filter((f) => !/^星火EDA-Setup.*\.exe$/i.test(path.basename(f)));
    const appFiles = collectFiles(payloadApp, new Set(['setup-main.js', 'setup-preload.js', 'setup', '_shots', '.userdata', 'projects', 'install-mode.json']));
    const totalFiles = runtimeFiles.length + appFiles.length + 3;
    let done = 0;
    const tick = () => {
      done++;
      if (done % 8 === 0 || done === totalFiles) {
        progress(6 + Math.round((done / totalFiles) * 72), '复制文件', `${done} / ${totalFiles}`);
      }
    };

    progress(6, '复制运行环境', 'Electron / Chromium / 语言包');
    await copyRuntime(target, tick);

    progress(55, '写入应用文件', '星火EDA 主程序');
    const skipSetup = (rel) => {
      const base = path.basename(rel);
      return base === 'setup-main.js' || base === 'setup-preload.js' || base === 'setup' ||
        base === '_shots' || base === '.userdata' || base === 'projects' || base === 'install-mode.json';
    };
    await copyWithProgress(payloadApp, path.join(target, 'resources', 'app'), '', tick, skipSetup);

    // 安装模式标记
    fs.writeFileSync(path.join(target, 'resources', 'app', 'install-mode.json'), JSON.stringify({ installed: true, version: VERSION, installedAt: new Date().toISOString() }, null, 2), 'utf8');

    progress(82, '写入卸载与说明', '');
    const uninstallDir = path.join(target, '卸载');
    fs.mkdirSync(uninstallDir, { recursive: true });
    for (const f of ['卸载星火EDA.exe', '卸载星火EDA.ico']) {
      const src = payloadPath('uninstall', f);
      if (fs.existsSync(src)) await fsp.copyFile(src, path.join(uninstallDir, f));
    }
    for (const f of ['README-星火EDA.md', '使用说明.txt']) {
      const src = payloadPath(f);
      if (fs.existsSync(src)) await fsp.copyFile(src, path.join(target, f));
    }
    const iconSrc = payloadPath('icon.ico');
    if (fs.existsSync(iconSrc)) await fsp.copyFile(iconSrc, path.join(target, '星火EDA.ico'));

    const exe = path.join(target, '星火EDA.exe');
    const uninstaller = path.join(uninstallDir, '卸载星火EDA.exe');
    const icon = fs.existsSync(path.join(target, '星火EDA.ico')) ? path.join(target, '星火EDA.ico') : exe;

    progress(86, '创建快捷方式', '');
    const deskLink = path.join(app.getPath('desktop'), '星火EDA.lnk');
    if (desktop) makeShortcut(deskLink, exe, icon);
    else { try { fs.unlinkSync(deskLink); } catch (_) {} }
    const startFolder = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', '星火EDA');
    if (startmenu) {
      makeShortcut(path.join(startFolder, '星火EDA.lnk'), exe, icon);
      makeShortcut(path.join(startFolder, '卸载星火EDA.lnk'), uninstaller, icon, '', '卸载星火EDA');
    } else {
      try { fs.rmSync(startFolder, { recursive: true, force: true }); } catch (_) {}
    }

    progress(94, '注册卸载信息', '控制面板 / 设置 → 应用');
    let sizeKB = 0;
    try { sizeKB = Math.round(collectFiles(target).reduce((s, f) => s + fs.statSync(path.join(target, f)).size, 0) / 1024); } catch (_) {}
    let registryOk = true;
    try { writeRegistry(target, exe, uninstaller, sizeKB); }
    catch (e) { registryOk = false; log('REGISTRY_WARN', e.message); }

    progress(100, '安装完成', target);
    log('INSTALLED', target, sizeKB + 'KB', 'registry=' + registryOk);
    return { ok: true, dir: target, exe, uninstaller, sizeMB: Math.round(sizeKB / 1024), registryOk };
  } catch (err) {
    log('INSTALL_ERR', err.stack || String(err));
    progress(100, '安装失败', err.message);
    return { ok: false, error: err.message };
  }
}

function createWindow() {
  log('CREATE_WINDOW');
  win = new BrowserWindow({
    width: 960,
    height: 660,
    minWidth: 960,
    minHeight: 660,
    frame: false,
    resizable: false,
    show: false,
    backgroundColor: '#060a13',
    title: '星火EDA 安装向导',
    icon: path.join(__dirname, 'app', 'setup', 'assets', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'setup-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  win.loadFile(path.join(__dirname, 'app', 'setup', 'index.html'));
  win.once('ready-to-show', () => {
    win.show();
    if (CAPTURE) {
      setTimeout(async () => {
        try {
          const img = await win.webContents.capturePage();
          fs.writeFileSync(CAPTURE, img.toPNG());
          log('CAPTURED', CAPTURE);
        } catch (e) { log('CAPTURE_ERR', e.message); }
        app.quit();
      }, 1800);
    }
  });
}

ipcMain.handle('setup:defaults', () => {
  const appPkg = (() => { try { return JSON.parse(fs.readFileSync(path.join(APP_SOURCE, 'package.json'), 'utf8')); } catch (_) { return {}; } })();
  return {
    version: appPkg.version || VERSION,
    defaultDir: DEFAULT_DIR,
    freeMB: freeSpaceMB(DEFAULT_DIR),
    existing: fs.existsSync(path.join(DEFAULT_DIR, '星火EDA.exe')),
    payloadMB: (() => {
      try {
        const files = collectFiles(APP_SOURCE, new Set(['setup-main.js', 'setup-preload.js', 'setup', '_shots', '.userdata', 'projects']));
        return Math.round(files.reduce((s, f) => s + fs.statSync(path.join(APP_SOURCE, f)).size, 0) / 1024 / 1024) + 260;
      } catch (_) { return 290; }
    })()
  };
});

ipcMain.handle('setup:chooseDir', async (_e, current) => {
  const res = await dialog.showOpenDialog(win, {
    title: '选择星火EDA安装位置',
    defaultPath: current || DEFAULT_DIR,
    properties: ['openDirectory', 'createDirectory']
  });
  if (res.canceled || !res.filePaths.length) return { ok: false };
  return { ok: true, dir: path.join(res.filePaths[0], '星火EDA') };
});

ipcMain.handle('setup:install', async (_e, opts) => install(opts));
ipcMain.handle('setup:launch', async (_e, p) => {
  if (!p || !fs.existsSync(p)) return { ok: false };
  const child = spawn(p, [], { detached: true, stdio: 'ignore', windowsHide: false });
  child.unref();
  return { ok: true };
});
ipcMain.handle('setup:openDir', async (_e, p) => { try { await shell.openPath(p); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; } });
ipcMain.handle('setup:close', () => { if (win) win.close(); });
ipcMain.handle('setup:minimize', () => { if (win) win.minimize(); });

log('BEFORE_READY', 'isReady=' + app.isReady(), 'silent=' + SILENT);
app.whenReady().then(async () => {
  log('READY', 'silent=' + SILENT);
  if (SILENT) {
    const dir = argValue('--dir') || DEFAULT_DIR;
    const res = await install({ dir, desktop: SETUP_ARGS.includes('--desktop'), startmenu: SETUP_ARGS.includes('--startmenu') });
    try {
      const out = argValue('--result') || path.join(path.dirname(process.execPath), 'setup-result.json');
      fs.writeFileSync(out, JSON.stringify(res, null, 2), 'utf8');
    } catch (_) {}
    app.quit();
    return;
  }
  createWindow();
});

app.on('window-all-closed', () => {
  // 安装器窗口关闭后退出；ready 之前不主动退出，避免 Electron 提前结束
  if (win) app.quit();
});
