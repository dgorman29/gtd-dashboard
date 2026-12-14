// Renders the app icon (the "still horizon" logo: a terracotta sun setting
// over three sage water lines on the sand background) to the PNGs the web
// app manifest points at. The header mark in src/app.dc.html and the loading
// screen in index.html draw the same shapes.
//
//   node scripts/make-icons.js
//
// No dependencies: a tiny supersampled rasterizer plus a PNG encoder on zlib.
'use strict';
var fs = require('fs');
var path = require('path');
var zlib = require('zlib');

var BG = [0xf5, 0xea, 0xd8];
var SUN = [0xc6, 0x71, 0x39];
var WATER = [0x7a, 0x8a, 0x5e];

// Geometry in the logo's own 100x100 space (matches the header SVG):
// sun = half disc "M29 46a21 21 0 0 1 42 0z", lines = round-capped strokes.
var SUN_C = [50, 46], SUN_R = 21;
var LINE_HALF = 2.75;
var LINES = [
  { x0: 20, x1: 80, y: 55, alpha: 1 },
  { x0: 31, x1: 69, y: 65, alpha: 0.7 },
  { x0: 42, x1: 58, y: 75, alpha: 0.45 }
];

function mix(c, over, alpha) {
  return c.map(function (v, i) { return v * (1 - alpha) + over[i] * alpha; });
}

// Color of one sample point in logo space. The mark spans roughly x 17-83,
// y 25-78, inside the maskable safe zone (a centred circle of radius 40).
function sample(x, y) {
  var c = BG.slice();
  if (y <= SUN_C[1] && Math.hypot(x - SUN_C[0], y - SUN_C[1]) <= SUN_R) c = SUN.slice();
  LINES.forEach(function (l) {
    var dx = Math.max(l.x0 - x, 0, x - l.x1);
    if (Math.hypot(dx, y - l.y) <= LINE_HALF) c = mix(c, WATER, l.alpha);
  });
  return c;
}

function render(size) {
  var SS = 4, px = Buffer.alloc(size * size * 3);
  for (var y = 0; y < size; y++) {
    for (var x = 0; x < size; x++) {
      var acc = [0, 0, 0];
      for (var sy = 0; sy < SS; sy++) {
        for (var sx = 0; sx < SS; sx++) {
          var c = sample((x + (sx + 0.5) / SS) * 100 / size, (y + (sy + 0.5) / SS) * 100 / size);
          acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2];
        }
      }
      var o = (y * size + x) * 3;
      for (var i = 0; i < 3; i++) px[o + i] = Math.round(acc[i] / (SS * SS));
    }
  }
  return px;
}

var CRC = (function () {
  var t = new Int32Array(256);
  for (var n = 0; n < 256; n++) {
    var c = n;
    for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  var c = -1;
  for (var i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  var len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  var td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  var crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgb) {
  var raw = Buffer.alloc(size * (size * 3 + 1));
  for (var y = 0; y < size; y++) rgb.copy(raw, y * (size * 3 + 1) + 1, y * size * 3, (y + 1) * size * 3);
  var ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))
  ]);
}

// The background is full bleed and the mark sits inside the maskable safe
// zone, so one image serves both the "any" and "maskable" purposes.
var out = path.join(__dirname, '..', 'icons');
fs.mkdirSync(out, { recursive: true });
[192, 512].forEach(function (size) {
  var name = 'icon-' + size + '.png';
  fs.writeFileSync(path.join(out, name), png(size, render(size)));
  console.log('Wrote icons/' + name);
});
