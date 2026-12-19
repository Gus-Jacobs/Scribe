// Dev-only: stands in for webpack/hot/emitter.js inside the sandboxed preload.
// Electron 45's sandboxed preload has no Node `events` module, and Forge marks
// the bare name 'events' as external, so load the bundled npm package by path.
var EventEmitter = require('events/events.js');
module.exports = new EventEmitter();
