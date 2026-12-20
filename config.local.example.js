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

  // Optional, disabled by default. Configure only on a host with the NEXORA repository.
  nexoraInstagram: Object.freeze({ enabled: false, root: '' })
});
