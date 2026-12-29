'use strict';
// Built with the Windows-provided .NET Framework compiler, no extra runtime/download.
const {spawnSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
if(process.platform !== 'win32') throw new Error('The Windows game watcher must be built on Windows');
const windows = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows';
const compiler = ['Framework64', 'Framework'].map(dir=>path.join(windows,'Microsoft.NET',dir,'v4.0.30319','csc.exe')).find(f=>fs.existsSync(f));
if(!compiler) throw new Error('Windows .NET Framework C# compiler not found');
const into = path.join(__dirname, 'OWPickGameWatcher.exe');
const result = spawnSync(compiler, ['/nologo', '/target:winexe', '/optimize+', '/out:'+into, path.join(__dirname,'game-watcher.cs')], {stdio:'inherit'});
if(result.error || result.status !== 0) throw result.error || new Error('Game watcher compilation failed');
const test = spawnSync(into, ['--self-test'], {stdio:'inherit', timeout:10000});
if(test.error || test.status !== 0) throw test.error || new Error('Game watcher self-test failed: '+test.status);
console.log('Game watcher built and state-transition self-test passed:', fs.statSync(into).size, 'bytes');
