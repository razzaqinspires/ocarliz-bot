import fs from 'node:fs';
import path from 'node:path';

export const EMBEDDED_NEXORA_ROOT = './data/nexora/engine';
const AUTO_DETECTION_ROOTS = Object.freeze([EMBEDDED_NEXORA_ROOT, '../nexora-instagram-cli']);
const REQUIRED_ENGINE_FILES = Object.freeze(['package.json', 'src/cli.js', 'src/python-instagram-provider.js', 'src/instagram-watermark.js', 'python/auth_fallback.py', 'python/nexora_instagram_auth/cli.py', 'assets/xarvionex-lockup.png', 'assets/fonts/SpaceGrotesk-SemiBold.ttf', 'assets/fonts/SpaceGrotesk-OFL.txt']);

export function resolveNexoraInstagramSettings({ projectRoot, privateSettings = {}, environment = process.env, fileExists = fs.existsSync } = {}) {
  if (!projectRoot) throw new TypeError('projectRoot is required.');
  const local = privateSettings.nexoraInstagram;
  const localRoot = String(local?.root ?? '').trim();

  // A configured private root is an explicit local choice. Keep it disabled when requested.
  if (localRoot) return Object.freeze({ enabled: local.enabled !== false, root: localRoot });

  // NEXORA_INSTAGRAM_ROOT is private host configuration and overrides auto-detection.
  const environmentRoot = String(environment.NEXORA_INSTAGRAM_ROOT ?? '').trim();
  if (environmentRoot) return Object.freeze({ enabled: true, root: environmentRoot });

  // { enabled:false, root:'' } is the untouched example placeholder, not an explicit disable.
  const readyRoots = AUTO_DETECTION_ROOTS.filter(candidate => (
    REQUIRED_ENGINE_FILES.every(relative => fileExists(path.join(projectRoot, candidate, relative)))
  ));
  // Prefer the installation that already contains the copied private Python session.
  const withSession = readyRoots.find(candidate => (
    fileExists(path.join(projectRoot, candidate, 'auth_ig', 'instagrapi-settings.json'))
  ));
  if (withSession) return Object.freeze({ enabled: true, root: withSession });
  if (readyRoots.length) return Object.freeze({ enabled: true, root: readyRoots[0] });
  return Object.freeze({ enabled: false, root: '' });
}
