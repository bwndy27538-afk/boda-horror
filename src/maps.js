/* maps.js — map definitions + grid generation. No three.js dependency so node can validate. */
(function (root) {
  'use strict';

  // cell types
  var W = 0, F = 1, D = 2; // wall, floor, doorway(open floor visually with frame)

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function makeGrid(def, seed) {
    var rnd = mulberry32(seed || 12345);
    var w = def.w, h = def.h;
    var g = new Uint8Array(w * h);
    for (var i = 0; i < g.length; i++) g[i] = W;
    function idx(x, y) { return y * w + x; }
    function carveRect(x0, y0, x1, y1) {
      for (var y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++)
        for (var x = Math.max(0, x0); x <= Math.min(w - 1, x1); x++) g[idx(x, y)] = F;
    }
    def.rooms.forEach(function (r) { carveRect(r.x, r.y, r.x + r.w - 1, r.y + r.h - 1); });
    (def.corridors || []).forEach(function (c) {
      var ax = c[0], ay = c[1], bx = c[2], by = c[3];
      if (ax === bx) carveRect(ax, Math.min(ay, by), ax, Math.max(ay, by));
      else if (ay === by) carveRect(Math.min(ax, bx), ay, Math.max(ax, bx), ay);
      else {
        // L shape: horizontal first then vertical
        carveRect(Math.min(ax, bx), ay, Math.max(ax, bx), ay);
        carveRect(bx, Math.min(ay, by), bx, Math.max(ay, by));
      }
    });
    // pillars inside big rooms for cover and mood
    (def.pillars || []).forEach(function (p) { if (p[0] > 0 && p[1] > 0 && p[0] < w - 1 && p[1] < h - 1) g[idx(p[0], p[1])] = W; });
    return { w: w, h: h, cells: g, idx: idx, rnd: rnd };
  }

  function walkable(grid, x, y) {
    if (x < 0 || y < 0 || x >= grid.w || y >= grid.h) return false;
    return grid.cells[grid.idx(x, y)] === F;
  }

  // flood fill from a cell, returns set of reachable keys
  function reachable(grid, sx, sy) {
    var seen = {}, q = [[sx, sy]], out = [];
    seen[sx + ',' + sy] = 1;
    while (q.length) {
      var c = q.shift(); out.push(c);
      var d = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (var i = 0; i < 4; i++) {
        var nx = c[0] + d[i][0], ny = c[1] + d[i][1];
        var k = nx + ',' + ny;
        if (!seen[k] && walkable(grid, nx, ny)) { seen[k] = 1; q.push([nx, ny]); }
      }
    }
    return { set: seen, list: out };
  }

  /* ---------------- MAP 1: المصح المهجور (abandoned asylum) ---------------- */
  var ASYLUM = {
    id: 'asylum',
    name: 'المصح المهجور',
    sub: 'ممرات طويلة، أصوات من الأوض، وحاجة بتتحرك',
    w: 34, h: 24,
    rooms: [
      { x: 2, y: 2, w: 8, h: 6 },    // west ward
      { x: 13, y: 2, w: 7, h: 5 },   // pharmacy
      { x: 23, y: 2, w: 9, h: 6 },   // east ward
      { x: 2, y: 11, w: 6, h: 5 },   // storage
      { x: 11, y: 10, w: 11, h: 7 }, // main hall (generator)
      { x: 25, y: 11, w: 7, h: 5 },  // surgery
      { x: 3, y: 18, w: 9, h: 4 },   // morgue
      { x: 16, y: 18, w: 6, h: 4 },  // boiler
      { x: 25, y: 18, w: 7, h: 4 }   // chapel / exit
    ],
    corridors: [
      [6, 8, 6, 10], [9, 5, 12, 5], [16, 7, 16, 9], [27, 8, 27, 10],
      [4, 13, 10, 13], [22, 13, 24, 13], [16, 17, 16, 17], [7, 17, 7, 17],
      [12, 21, 15, 21], [22, 21, 24, 21], [28, 16, 28, 17], [16, 3, 16, 3],
      [6, 10, 6, 10], [30, 8, 30, 10], [10, 13, 10, 13]
    ],
    pillars: [[14, 12], [18, 12], [14, 15], [18, 15], [5, 3], [25, 4]],
    spawns: [[4, 4], [5, 4]],
    fuseSpots: [[8, 6], [15, 4], [29, 3], [4, 13], [28, 13], [5, 19], [18, 20], [27, 19]],
    ghostSpawns: [[16, 13], [27, 6], [17, 19]],
    device: [16, 14],
    exit: [28, 20],
    // co-op puzzle: the code is split, the crawl gap only the runner fits through,
    // and the gate to the chapel needs both levers held at the same moment
    puzzle: {
      crawl: [12, 21],       // the only way into the morgue
      clueA: [4, 20],        // morgue wall plate: first two digits
      clueB: [20, 19],       // boiler room alcove: last two digits
      levers: [[4, 3], [24, 3]],
      gate: [28, 16]
    },
    lockers: [[2, 7], [7, 7], [13, 6], [23, 7], [30, 7], [2, 15], [11, 16], [25, 15], [3, 21], [16, 21], [31, 21], [13, 2], [24, 2]],
    palette: {
      wall: 0x39423a, wallTex: 'tile',
      floor: 0x2b2f2c, floorTex: 'tilefloor',
      ceil: 0x23271f,
      fog: 0x05080a, fogNear: 1.5, fogFar: 17,
      ambient: 0x2a3a3a, ambientI: 0.55,
      deviceColor: 0xff8a2b, itemColor: 0x9fe8ff, itemName: 'فيوز'
    },
    story: 'مصح اتقفل سنة 1974 بعد ما كل المرضى اختفوا في ليلة واحدة. النور مقطوع، والفيوزات اللي تشغّل بوابة الخروج مبعترة في الأوض.'
  };

  /* ---------------- MAP 2: قصر الحاج سليم (manor) ---------------- */
  var MANOR = {
    id: 'manor',
    name: 'قصر الحاج سليم',
    sub: 'بيت كبير، صور على الحيطة بتتابعك',
    w: 34, h: 24,
    rooms: [
      { x: 2, y: 2, w: 9, h: 7 },    // salon
      { x: 15, y: 2, w: 6, h: 5 },   // study
      { x: 24, y: 2, w: 8, h: 7 },   // dining
      { x: 2, y: 12, w: 7, h: 6 },   // kitchen
      { x: 12, y: 11, w: 10, h: 8 }, // grand hall (device)
      { x: 25, y: 12, w: 7, h: 6 },  // library
      { x: 3, y: 20, w: 8, h: 3 },   // cellar stair
      { x: 14, y: 20, w: 6, h: 3 },  // nursery
      { x: 24, y: 20, w: 8, h: 3 }   // gate room / exit
    ],
    corridors: [
      [6, 9, 6, 11], [10, 5, 14, 5], [17, 7, 17, 10], [27, 9, 27, 11],
      [9, 15, 11, 15], [22, 15, 24, 15], [6, 18, 6, 19], [17, 18, 17, 19],
      [11, 22, 13, 22], [20, 22, 23, 22], [30, 18, 30, 19], [2, 5, 2, 5],
      [31, 5, 31, 5], [11, 11, 11, 11]
    ],
    pillars: [[15, 12], [19, 12], [15, 17], [19, 17], [4, 4], [26, 3]],
    spawns: [[4, 3], [5, 3]],
    fuseSpots: [[9, 7], [16, 4], [30, 3], [4, 14], [28, 14], [4, 21], [16, 21], [29, 21]],
    ghostSpawns: [[16, 14], [28, 5], [16, 21]],
    device: [17, 15],
    exit: [29, 21],
    lockers: [[2, 8], [10, 3], [15, 6], [24, 8], [31, 8], [2, 16], [12, 18], [25, 16], [3, 22], [14, 22], [31, 22], [15, 2], [24, 2]],
    palette: {
      wall: 0x4a3630, wallTex: 'wood',
      floor: 0x3a2620, floorTex: 'carpet',
      ceil: 0x1d1512,
      fog: 0x0a0406, fogNear: 1.2, fogFar: 15,
      ambient: 0x3a2a24, ambientI: 0.5,
      deviceColor: 0xff5a2b, itemColor: 0xffd36b, itemName: 'شمع'
    },
    story: 'الحاج سليم مات لوحده في القصر ده. كل ليلة بترجع الشمعات تنطفي لوحدها، واللي يدخل يفضّل جوه.'
  };

  /* ---------------- MAP 3: السراديب (catacombs) ---------------- */
  var CATACOMBS = {
    id: 'catacombs',
    name: 'السراديب',
    sub: 'تحت الأرض، مية بتقطر، وممرات ضيقة',
    w: 32, h: 24,
    rooms: [
      { x: 2, y: 2, w: 7, h: 5 },
      { x: 12, y: 2, w: 8, h: 4 },
      { x: 23, y: 2, w: 7, h: 5 },
      { x: 2, y: 9, w: 5, h: 7 },
      { x: 10, y: 8, w: 12, h: 8 },
      { x: 25, y: 9, w: 5, h: 7 },
      { x: 3, y: 18, w: 8, h: 4 },
      { x: 14, y: 18, w: 7, h: 4 },
      { x: 24, y: 18, w: 6, h: 4 }
    ],
    corridors: [
      [5, 7, 5, 8], [8, 4, 11, 4], [16, 6, 16, 7], [26, 7, 26, 8],
      [4, 12, 9, 12], [22, 12, 24, 12], [11, 16, 11, 17], [16, 16, 16, 17],
      [21, 16, 21, 17], [11, 16, 11, 22], [6, 21, 6, 22], [6, 22, 13, 22], [17, 21, 17, 22], [17, 22, 23, 22], [29, 16, 29, 17],
      [30, 4, 30, 8], [1, 4, 1, 8], [16, 17, 16, 18]
    ],
    pillars: [[13, 10], [19, 10], [13, 14], [19, 14], [15, 12], [17, 12]],
    spawns: [[4, 3], [5, 3]],
    fuseSpots: [[7, 5], [15, 3], [27, 3], [4, 10], [20, 9], [28, 10], [5, 20], [16, 20]],
    ghostSpawns: [[16, 12], [27, 5], [17, 20]],
    device: [16, 13],
    exit: [28, 20],
    lockers: [[2, 5], [11, 4], [23, 5], [6, 9], [29, 9], [4, 21], [15, 21], [26, 21], [12, 2], [23, 2], [3, 15], [29, 15]],
    palette: {
      wall: 0x2f3a40, wallTex: 'stone',
      floor: 0x1f272b, floorTex: 'stonefloor',
      ceil: 0x141a1c,
      fog: 0x03060a, fogNear: 0.8, fogFar: 12,
      ambient: 0x22303c, ambientI: 0.45,
      deviceColor: 0x35e0c0, itemColor: 0xa8ff7a, itemName: 'صمام'
    },
    story: 'سراديب تحت المدينة، محدش يعرف مين حفرها. اللي بينزل بيرجع يقول سمع صوت أمه بتناديه من تحت.'
  };

  var MAPS = [ASYLUM, MANOR, CATACOMBS];

  var api = {
    MAPS: MAPS,
    W: W, F: F, D: D,
    makeGrid: makeGrid,
    walkable: walkable,
    reachable: reachable,
    mulberry32: mulberry32,
    get: function (id) { for (var i = 0; i < MAPS.length; i++) if (MAPS[i].id === id) return MAPS[i]; return MAPS[0]; }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Maps = api;
})(typeof window !== 'undefined' ? window : globalThis);
