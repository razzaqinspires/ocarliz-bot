/**
 * Copy this file to config.local.js and edit the values for this device.
 * config.local.js is ignored by Git and must never be committed.
 */
export default Object.freeze({
  ownerName: 'Owner',
  // Required for owner-only bot commands. Use international digits without '+'.
  ownerNumbers: [],
  // Optional. Leave empty to enter the pairing number interactively in Termux.
  pairingNumber: '',
  // Auto-detected after running: npm run nexora:setup
  // To disable explicitly, configure root and set enabled:false.
  nexoraInstagram: Object.freeze({ enabled: false, root: '' })
});
