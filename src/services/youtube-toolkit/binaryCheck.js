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
  if (String(jsRuntime).toLowerCase() === 'node') {
    const major = Number.parseInt(process.versions.node.split('.')[0], 10);
    javascriptRuntime = {
      name: 'node',
      available: Number.isFinite(major) && major >= 22,
      version: process.version,
      minimumVersion: 'v22.0.0'
    };
  } else if (!jsRuntime || String(jsRuntime).toLowerCase() === 'off') {
    javascriptRuntime = { name: String(jsRuntime || 'disabled'), available: false, version: null };
  } else {
    javascriptRuntime = await probeBinary(String(jsRuntime), ['--version']);
    javascriptRuntime.name = String(jsRuntime);
  }
  return { ytDlp, ffmpeg, javascriptRuntime };
}
