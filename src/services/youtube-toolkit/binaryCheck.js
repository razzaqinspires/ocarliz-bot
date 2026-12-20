import { spawn } from 'node:child_process';

function probeBinary(binary, args) {
  return new Promise(resolve => {
    let settled = false;
    const finish = result => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const child = spawn(binary, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let output = '';
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      finish({ available: false, version: null, binary, error: 'probe timeout' });
    }, 8000);
    child.stdout.on('data', chunk => { output += chunk.toString(); });
    child.stderr.on('data', chunk => { output += chunk.toString(); });
    child.once('error', error => finish({ available: false, version: null, binary, error: error.message }));
    child.once('close', code => finish({
      available: code === 0,
      version: code === 0 ? (output.trim().split(/\r?\n/)[0] || null) : null,
      binary
    }));
  });
}

export async function checkBinaries({
  ytDlpBin = process.env.YT_DLP_BIN || 'yt-dlp',
  ffmpegBin = process.env.FFMPEG_BIN || 'ffmpeg',
  jsRuntime = process.env.YT_DLP_JS_RUNTIME || 'node'
} = {}) {
  const [ytDlp, ffmpeg] = await Promise.all([
    probeBinary(ytDlpBin, ['--version']),
    probeBinary(ffmpegBin, ['-version'])
  ]);

  let javascriptRuntime;
  const runtimeConfig = String(jsRuntime || 'node').trim();
  const separator = runtimeConfig.indexOf(':');
  const runtimeName = separator >= 0 ? runtimeConfig.slice(0, separator) : runtimeConfig;
  const runtimePath = separator >= 0 ? runtimeConfig.slice(separator + 1) : '';

  if (runtimeName.toLowerCase() === 'node') {
    if (runtimePath) {
      const probed = await probeBinary(runtimePath, ['--version']);
      const major = Number.parseInt(String(probed.version || '').replace(/^v/, '').split('.')[0], 10);
      javascriptRuntime = {
        ...probed,
        name: 'node',
        available: probed.available && Number.isFinite(major) && major >= 22,
        minimumVersion: 'v22.0.0'
      };
    } else {
      const major = Number.parseInt(process.versions.node.split('.')[0], 10);
      javascriptRuntime = {
        name: 'node',
        available: Number.isFinite(major) && major >= 22,
        version: process.version,
        binary: process.execPath,
        minimumVersion: 'v22.0.0'
      };
    }
  } else if (!runtimeName || runtimeName.toLowerCase() === 'off') {
    javascriptRuntime = { name: 'disabled', available: false, version: null };
  } else {
    javascriptRuntime = await probeBinary(runtimePath || runtimeName, ['--version']);
    javascriptRuntime.name = runtimeName;
  }
  return { ytDlp, ffmpeg, javascriptRuntime };
}
