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

  // Optional override. If ~/ocarliz-bot and ~/nexora-instagram-cli are sibling folders,
  // the bot detects NEXORA automatically. Set this only for a custom installation path.
  nexoraInstagram: Object.freeze({ enabled: true, root: '' })
});
