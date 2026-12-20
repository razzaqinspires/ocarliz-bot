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

  // Optional override. Default: ./data/nexora/engine after running setup.
  nexoraInstagram: {
    enabled: true,
    root: './data/nexora/engine'
  }
});
