/* Sudoku for #sudoku. Plain script, no dependencies, no globals.
   Parts: 1. solver (names techniques, also powers hints)  2. puzzle bank
          3. game state  4. page elements  5. input */
(function () {
  'use strict';

  var root = document.getElementById('sudoku');
  if (!root) return;

  // --- solver: start (also loaded on its own by the offline bank builder) ---
  // Cells are 0-80, row by row. Candidates are bitmasks: bit 0 is digit 1.

  var ALL = 511;
  var ROW = [], COL = [], BOX = [];
  var UNITS = [];          // 0-8 rows, 9-17 columns, 18-26 boxes
  var PEERS = [];          // the 20 cells that share a unit with each cell

  for (var u = 0; u < 27; u++) UNITS.push([]);
  for (var c = 0; c < 81; c++) {
    ROW[c] = Math.floor(c / 9);
    COL[c] = c % 9;
    BOX[c] = Math.floor(ROW[c] / 3) * 3 + Math.floor(COL[c] / 3);
    UNITS[ROW[c]].push(c);
    UNITS[9 + COL[c]].push(c);
    UNITS[18 + BOX[c]].push(c);
  }
  for (var a = 0; a < 81; a++) {
    PEERS[a] = [];
    for (var b = 0; b < 81; b++) if (sees(a, b)) PEERS[a].push(b);
  }

  function sees(x, y) {
    return x !== y && (ROW[x] === ROW[y] || COL[x] === COL[y] || BOX[x] === BOX[y]);
  }
  function bit(d) { return 1 << (d - 1); }
  function count(mask) {
    var n = 0;
    for (; mask; mask &= mask - 1) n++;
    return n;
  }
  function digits(mask) {
    var out = [];
    for (var d = 1; d <= 9; d++) if (mask & bit(d)) out.push(d);
    return out;
  }
  function choose(list, k) {
    if (k === 0) return [[]];
    var out = [];
    for (var i = 0; i <= list.length - k; i++) {
      choose(list.slice(i + 1), k - 1).forEach(function (rest) {
        out.push([list[i]].concat(rest));
      });
    }
    return out;
  }
  function unitName(i) {
    return ['row', 'column', 'box'][Math.floor(i / 9)] + ' ' + (i % 9 + 1);
  }
  function rc(cell) { return 'R' + (ROW[cell] + 1) + 'C' + (COL[cell] + 1); }
  function join(list) {
    return list.length < 2 ? String(list[0]) :
      list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1];
  }
  function cellNames(cells) { return join(cells.map(rc)); }

  // Digits that don't clash with a filled peer.
  function legalCandidates(grid) {
    return grid.map(function (v, i) {
      if (v) return 0;
      var mask = ALL;
      PEERS[i].forEach(function (p) { if (grid[p]) mask &= ~bit(grid[p]); });
      return mask;
    });
  }

  // Cells of a unit that can still hold a digit.
  function places(cand, unit, d) {
    return UNITS[unit].filter(function (i) { return cand[i] & bit(d); });
  }

  // A step that removes `mask` from `targets`, or null if it removes nothing.
  function removal(cand, level, name, pattern, targets, mask, why) {
    var out = targets.filter(function (i) {
      return (cand[i] & mask) && pattern.indexOf(i) < 0;
    }).map(function (i) { return [i, cand[i] & mask]; });
    return out.length ? { level: level, name: name, cells: pattern, remove: out, why: why } : null;
  }
  function seenByAll(cells) {
    return PEERS[cells[0]].filter(function (i) {
      return cells.every(function (other) { return sees(i, other); });
    });
  }

  function hiddenSingle(cand) {
    for (var n = 0; n < 27; n++) {
      var unit = (n + 18) % 27;                 // boxes first, they're easiest to see
      for (var d = 1; d <= 9; d++) {
        var spots = places(cand, unit, d);
        if (spots.length === 1) {
          return { level: 1, name: 'Hidden single', cells: spots, digit: d, unit: unit };
        }
      }
    }
    return null;
  }
  function nakedSingle(cand) {
    for (var i = 0; i < 81; i++) {
      if (count(cand[i]) === 1) {
        return { level: 1, name: 'Naked single', cells: [i], digit: digits(cand[i])[0] };
      }
    }
    return null;
  }

  function lockedCandidates(cand) {
    for (var n = 0; n < 27; n++) {
      var unit = (n + 18) % 27;
      for (var d = 1; d <= 9; d++) {
        var spots = places(cand, unit, d);
        if (spots.length < 2 || spots.length > 3) continue;
        // Either a box whose spots share a line, or a line whose spots share a box.
        var shared = unit >= 18
          ? [ROW[spots[0]], 9 + COL[spots[0]]]
          : [18 + BOX[spots[0]]];
        for (var s = 0; s < shared.length; s++) {
          var other = UNITS[shared[s]];
          if (!spots.every(function (i) { return other.indexOf(i) >= 0; })) continue;
          var step = removal(cand, 2, 'Locked candidates', spots, other, bit(d),
            'In ' + unitName(unit) + ', ' + d + ' only fits at ' + cellNames(spots) +
            ', so it can be removed from the rest of ' + unitName(shared[s]) + '.');
          if (step) return step;
        }
      }
    }
    return null;
  }

  var SIZE = { 2: 'pair', 3: 'triple', 4: 'quad' };

  function nakedSubset(cand, k) {
    for (var unit = 0; unit < 27; unit++) {
      var cells = UNITS[unit].filter(function (i) {
        return count(cand[i]) >= 2 && count(cand[i]) <= k;
      });
      var sets = choose(cells, k);
      for (var s = 0; s < sets.length; s++) {
        var mask = sets[s].reduce(function (m, i) { return m | cand[i]; }, 0);
        if (count(mask) !== k) continue;
        var step = removal(cand, k === 2 ? 2 : 3, 'Naked ' + SIZE[k], sets[s], UNITS[unit], mask,
          cellNames(sets[s]) + ' hold only ' + join(digits(mask)) +
          ', so those digits can be removed from the rest of ' + unitName(unit) + '.');
        if (step) return step;
      }
    }
    return null;
  }

  function hiddenSubset(cand, k) {
    for (var unit = 0; unit < 27; unit++) {
      var open = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(function (d) {
        var n = places(cand, unit, d).length;
        return n >= 2 && n <= k;
      });
      var sets = choose(open, k);
      for (var s = 0; s < sets.length; s++) {
        var mask = sets[s].reduce(function (m, d) { return m | bit(d); }, 0);
        var cells = UNITS[unit].filter(function (i) { return cand[i] & mask; });
        if (cells.length !== k) continue;
        var out = cells.filter(function (i) { return cand[i] & ~mask; })
          .map(function (i) { return [i, cand[i] & ~mask]; });
        if (out.length) {
          return {
            level: k === 2 ? 2 : 3, name: 'Hidden ' + SIZE[k], cells: cells, remove: out,
            why: 'In ' + unitName(unit) + ', ' + join(sets[s]) + ' only fit at ' +
              cellNames(cells) + ', so nothing else can go there.'
          };
        }
      }
    }
    return null;
  }

  // X-Wing (k = 2) and Swordfish (k = 3), from rows and from columns.
  function fish(cand, k) {
    for (var d = 1; d <= 9; d++) {
      for (var flip = 0; flip < 2; flip++) {
        var base = flip ? 9 : 0, across = flip ? ROW : COL, cover = flip ? 0 : 9;
        var lines = [];
        for (var n = 0; n < 9; n++) {
          var spots = places(cand, base + n, d);
          if (spots.length >= 2 && spots.length <= k) lines.push({ unit: base + n, spots: spots });
        }
        var sets = choose(lines, k);
        for (var s = 0; s < sets.length; s++) {
          var pattern = [], covers = [];
          sets[s].forEach(function (line) { pattern = pattern.concat(line.spots); });
          pattern.forEach(function (i) {
            if (covers.indexOf(across[i]) < 0) covers.push(across[i]);
          });
          if (covers.length !== k) continue;
          var targets = covers.reduce(function (t, n) { return t.concat(UNITS[cover + n]); }, []);
          var step = removal(cand, k === 2 ? 3 : 4, k === 2 ? 'X-Wing' : 'Swordfish',
            pattern, targets, bit(d),
            'In ' + join(sets[s].map(function (line) { return unitName(line.unit); })) +
            ', ' + d + ' only fits in ' + join(covers.sort().map(function (n) { return unitName(cover + n); })) +
            ', so it can be removed from the rest of ' + (flip ? 'those rows.' : 'those columns.'));
          if (step) return step;
        }
      }
    }
    return null;
  }

  // XY-Wing (two-digit pivot) and XYZ-Wing (three-digit pivot).
  function wing(cand, size) {
    for (var p = 0; p < 81; p++) {
      if (count(cand[p]) !== size) continue;
      var pairs = choose(PEERS[p].filter(function (i) {
        return count(cand[i]) === 2 && count(cand[i] & cand[p]) === size - 1;
      }), 2);
      for (var s = 0; s < pairs.length; s++) {
        var x = pairs[s][0], y = pairs[s][1];
        var z = cand[x] & cand[y];
        if (count(z) !== 1 || count(cand[x] | cand[y] | cand[p]) !== 3) continue;
        if (size === 2 && (z & cand[p])) continue;
        var pattern = [p, x, y], d = digits(z)[0];
        var step = removal(cand, 4, size === 2 ? 'XY-Wing' : 'XYZ-Wing', pattern,
          seenByAll(size === 2 ? [x, y] : pattern), z,
          'With ' + rc(p) + ' as pivot and wings at ' + cellNames([x, y]) +
          ', one of them must be ' + d + ', so ' + d + ' can be removed from every cell that sees ' +
          (size === 2 ? 'both wings.' : 'all three.'));
        if (step) return step;
      }
    }
    return null;
  }

  // Units where a digit has exactly two places left.
  function strongLinks(cand, d) {
    var links = [];
    for (var unit = 0; unit < 27; unit++) {
      var spots = places(cand, unit, d);
      if (spots.length === 2) links.push({ unit: unit, ends: spots });
    }
    return links;
  }

  // Two strong links on one digit, joined by two ends that see each other.
  function turbot(cand) {
    for (var d = 1; d <= 9; d++) {
      var pairs = choose(strongLinks(cand, d), 2);
      for (var s = 0; s < pairs.length; s++) {
        var one = pairs[s][0], two = pairs[s][1];
        for (var e = 0; e < 4; e++) {
          var near1 = one.ends[e & 1], far1 = one.ends[1 - (e & 1)];
          var near2 = two.ends[e >> 1], far2 = two.ends[1 - (e >> 1)];
          if (far1 === far2 || far1 === near2 || far2 === near1 || !sees(near1, near2)) continue;
          var kinds = [Math.floor(one.unit / 9), Math.floor(two.unit / 9)];
          var parallel = kinds[0] === kinds[1];
          var lined = kinds[0] === 0 ? COL[near1] === COL[near2] : ROW[near1] === ROW[near2];
          var name = kinds[1] === 2 || (parallel && !lined) ? 'Turbot Fish' :
            parallel ? 'Skyscraper' : 'Two-String Kite';
          var step = removal(cand, 4, name, [far1, near1, near2, far2], seenByAll([far1, far2]), bit(d),
            d + ' has two places left in ' + unitName(one.unit) + ' and in ' + unitName(two.unit) +
            '. One of ' + cellNames([far1, far2]) + ' must be ' + d +
            ', so it can be removed from every cell that sees both.');
          if (step) return step;
        }
      }
    }
    return null;
  }

  // Two matching two-digit cells, joined by a strong link on one of their digits.
  function wWing(cand) {
    var pairs = choose(ROW.map(function (row, i) { return i; }).filter(function (i) {
      return count(cand[i]) === 2;
    }), 2);
    for (var s = 0; s < pairs.length; s++) {
      var x = pairs[s][0], y = pairs[s][1];
      if (cand[x] !== cand[y] || sees(x, y)) continue;
      var two = digits(cand[x]);
      for (var t = 0; t < 2; t++) {
        var link = two[t], gone = two[1 - t], links = strongLinks(cand, link);
        for (var l = 0; l < links.length; l++) {
          var p = links[l].ends[0], q = links[l].ends[1];
          if (!((sees(x, p) && sees(y, q)) || (sees(x, q) && sees(y, p)))) continue;
          if ([p, q].indexOf(x) >= 0 || [p, q].indexOf(y) >= 0) continue;
          var step = removal(cand, 4, 'W-Wing', [x, y, p, q], seenByAll([x, y]), bit(gone),
            cellNames([x, y]) + ' both hold ' + join(two) + ', and ' + link + ' in ' +
            unitName(links[l].unit) + ' rules out both being ' + link + '. One is ' + gone +
            ', so ' + gone + ' can be removed from every cell that sees both.');
          if (step) return step;
        }
      }
    }
    return null;
  }

  // The easiest step available, or null.
  function nextStep(cand) {
    return hiddenSingle(cand) || nakedSingle(cand) ||
      lockedCandidates(cand) || nakedSubset(cand, 2) || hiddenSubset(cand, 2) ||
      nakedSubset(cand, 3) || hiddenSubset(cand, 3) || fish(cand, 2) ||
      nakedSubset(cand, 4) || hiddenSubset(cand, 4) ||
      wing(cand, 2) || turbot(cand) || wing(cand, 3) || fish(cand, 3) || wWing(cand);
  }

  // Solve by technique alone. Returns null if these techniques aren't enough.
  // Every deduction is forced, so a finished grid is the only solution.
  function solveByLogic(puzzle) {
    var grid = puzzle.slice(), cand = legalCandidates(grid), level = 1, used = {};
    while (grid.indexOf(0) >= 0) {
      var step = nextStep(cand);
      if (!step) return null;
      level = Math.max(level, step.level);
      used[step.name] = (used[step.name] || 0) + 1;
      if (step.digit) {
        var cell = step.cells[0];
        grid[cell] = step.digit;
        cand[cell] = 0;
        PEERS[cell].forEach(function (p) { cand[p] &= ~bit(step.digit); });
      } else {
        step.remove.forEach(function (r) { cand[r[0]] &= ~r[1]; });
      }
    }
    var valid = UNITS.every(function (unit) {
      return unit.reduce(function (m, i) { return m | bit(grid[i]); }, 0) === ALL;
    });
    return valid ? { grid: grid, level: level, used: used } : null;
  }

  function shuffle(list) {
    for (var i = list.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = list[i];
      list[i] = list[j];
      list[j] = t;
    }
    return list;
  }
  // Row (or column) order that keeps the three bands intact.
  function bandOrder() {
    return shuffle([0, 1, 2]).reduce(function (out, band) {
      return out.concat(shuffle([0, 1, 2]).map(function (n) { return band * 3 + n; }));
    }, []);
  }
  // A different-looking puzzle with the same difficulty and still one solution.
  function disguise(text) {
    var rows = bandOrder(), cols = bandOrder(), turn = Math.random() < 0.5;
    var relabel = [0].concat(shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]));
    var out = [];
    for (var r = 0; r < 9; r++) {
      for (var k = 0; k < 9; k++) {
        var from = turn ? cols[k] * 9 + rows[r] : rows[r] * 9 + cols[k];
        out.push(relabel[+text[from]]);
      }
    }
    return out;
  }
  // --- solver: end ---

  // Pre-graded puzzles, each checked offline for a single solution and its level.
  // --- bank: start ---
  var BANK = [
    [ // Easy
      '090017200200603018503020069060000000302000190971362054050000487000100920700004000',
      '002654000040000072000037854020300007090065003307009506006012340930000005208000709',
      '000708900706150420150234080800300000030005700902000310060003072290500030308472060',
      '008200400000000920062409057820034096600090010004000000053106289200003645000020701',
      '004162058005087400000000071356000000087346000001759083002600019603200047000408200',
      '901040826060000307057602019470301098502000040010020600000070000085000734020063000',
      '540006328000000946089020050100005680006040100000018274032850007400309002001060890',
      '034020080000050000217800036385970100940508300100304908600205800008000200723080000',
      '060150027019046305070908406124009000007400039083507000702090003890065200030000090',
      '001023046560004901003916057400200685025060409080490000204607500000100000600300000',
      '000000091000032748070910306054081967001050030030600020013060482029005603040020010',
      '324060000010309074000051823400070050790010230050980741908632000100000000007000402'
    ],
    [ // Medium
      '060000005380060002000009060010706080007000000000040003200800000850300040000010090',
      '063000000900008000000002007006030050009800100100090200005780006000600010040500000',
      '000000049100000030000230700000350002000000000708900600000400000054000000032061500',
      '800000050000400200956000000060000008490007000000000327078060000000301000000782035',
      '009600300000020080407001050000000503000000000052090100008400009100700000000005006',
      '006900001000100204100000070030082010082000000000509600003000040000700300098060000',
      '970050000000006040030000002050910000400072600009000000000000108005008030000090705',
      '000000800040093000003000060070020349050000100000061007500200000007900002031040000',
      '000000006905000004040000935030900040007001060200503010000010000000007002802000050',
      '010006002045000900060023000000000007050618000400700100080000050000860000000005301',
      '000000500080009010503701002300000798006000003200000600070108400001042000000030000',
      '080000700300040015006090000000060254000800300700030060000905000510003000400600002'
    ],
    [ // Hard
      '290000800000005000000080010900000002010300600050094000300050700000600001081003250',
      '000000004000000879002071000005002000070090400190085000801030700000000042000500006',
      '570090000004000000000500012006020000005030840100004039000800051000000320430000000',
      '008501400002000030701600020095000206003000000807009000000804090000035000000700001',
      '570000000003000009090046020030000000006079000020000106000060040000908063000250000',
      '007290003000700600489000000820004300600000020004000061000017900000800002300002000',
      '000480003500000100030000524200050000197000400000002006000900010901030005300020000',
      '000030001400609000900170030209000006000000000300702500005000304601090702004000000',
      '002000090080051000400068005750109060100000000209004003000005300000000009300040800',
      '070005000006000040400060001000080900301906807080700000605007100000600000009003020',
      '003596000000000400060080000000000060100807003600000200300004700004900000007005090',
      '004806090000003004000000700090000002007540060040300070205009608700000000000600030'
    ],
    [ // Expert
      '065070009009102000800060370008000000000047000900008620000500060050000030006000091',
      '000570000000604000049001300100000870200000506007020040000000009050000020600308010',
      '087200050003006070000007020100063000304500000800040003010030000000005006005104700',
      '000010000802005000006003900100039056508070003003002800000700001000020000080100020',
      '000006000010500207000800043051000030089010005670080000000040050700000001003007900',
      '056000400000090000900008070000005040800039010500000702002700001009006000700000020',
      '004000200090060000010300000000000318007090000800000750020075040000203000900001003',
      '000700400049500200000006001000003820200800039070000006010609000080030000604000000',
      '000045000000610000900000010010020000500003008000008600006000035008000709320080100',
      '008000500050600004400300000060000002009405007000070000603500090510004300000001200',
      '007041009102000005000900001006000023200000000003060497004009030000600000360012000',
      '800300060109600500760040900010006080000005400000890000600001000900050070000904000'
    ]
  ];
  // --- bank: end ---

  var LEVELS = ['Easy', 'Medium', 'Hard', 'Expert'];
  var KEY = 'na-sudoku';
  var UNDO_LIMIT = 300;

  // ---------------------------------------------------------------- state

  var game;              // the saved part, see newGame()
  var solution;          // 81 digits
  var selected = -1;     // highlighted cell, -1 until one is chosen
  var notesMode = false;
  var wrong = {};        // cells marked by Check
  var hint = null;       // the hint on show, waiting for a second press
  var lastPick = -1;
  var clockStart = 0;    // 0 while the clock is stopped

  function newGame(level) {
    var bank = BANK[level], pick;
    do pick = Math.floor(Math.random() * bank.length); while (bank.length > 1 && pick === lastPick);
    lastPick = pick;
    var givens = disguise(bank[pick]);
    game = {
      level: level, givens: givens, values: givens.slice(), notes: blank(),
      undo: [], redo: [], elapsed: 0, started: false, hints: 0, done: false
    };
    solution = solveByLogic(givens).grid;
    selected = -1;
    clearMarks();
    clockStart = 0;
  }
  function blank() { return ROW.map(function () { return 0; }); }
  function clearMarks() { wrong = {}; hint = null; }

  function save() {
    try {
      var copy = {};
      Object.keys(game).forEach(function (k) { copy[k] = game[k]; });
      copy.elapsed = elapsed();
      copy.givens = game.givens.join('');
      copy.values = game.values.join('');
      localStorage.setItem(KEY, JSON.stringify(copy));
    } catch (e) { /* storage is blocked or full: play on without saving */ }
  }

  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY));
      if (!s || !/^\d{81}$/.test(s.givens) || !/^\d{81}$/.test(s.values) || !LEVELS[s.level]) return false;
      s.givens = s.givens.split('').map(Number);
      s.values = s.values.split('').map(Number);
      var okValues = s.givens.every(function (v, i) { return !v || v === s.values[i]; });
      var okNotes = Array.isArray(s.notes) && s.notes.length === 81 && s.notes.every(isNote);
      var solved = okValues && okNotes && solveByLogic(s.givens);
      if (!solved) return false;
      var okHistory = isHistory(s.undo) && isHistory(s.redo);
      game = {
        level: s.level, givens: s.givens, values: s.values, notes: s.notes,
        undo: okHistory ? s.undo : [], redo: okHistory ? s.redo : [],
        elapsed: s.elapsed > 0 ? s.elapsed : 0, started: !!s.started,
        hints: s.hints > 0 ? s.hints : 0, done: s.values.join() === solved.grid.join()
      };
      solution = solved.grid;
      return true;
    } catch (e) { return false; }
  }
  function isNote(n) { return Number.isInteger(n) && n >= 0 && n <= ALL; }
  function isDigit(n) { return Number.isInteger(n) && n >= 0 && n <= 9; }
  function isHistory(list) {
    return Array.isArray(list) && list.every(function (move) {
      return Array.isArray(move) && move.every(function (m) {
        return Array.isArray(m) && m[0] >= 0 && m[0] < 81 && Number.isInteger(m[0]) &&
          isDigit(m[1]) && isNote(m[2]) && isDigit(m[3]) && isNote(m[4]);
      });
    });
  }

  // The clock runs from the first move, and only while the tab is visible.
  function elapsed() { return game.elapsed + (clockStart ? Date.now() - clockStart : 0); }
  function startClock() {
    if (!clockStart && !game.done && !document.hidden) clockStart = Date.now();
  }
  function stopClock() {
    game.elapsed = elapsed();
    clockStart = 0;
  }
  function clockText() {
    var s = Math.floor(elapsed() / 1000), h = Math.floor(s / 3600);
    var mm = String(Math.floor(s / 60) % 60).padStart(2, '0'), ss = String(s % 60).padStart(2, '0');
    return (h ? h + ':' : '') + mm + ':' + ss;
  }

  // Every change goes through here. `changes` is a list of [cell, value, notes].
  function commit(changes) {
    var move = changes.filter(function (ch) {
      return game.values[ch[0]] !== ch[1] || game.notes[ch[0]] !== ch[2];
    }).map(function (ch) {
      return [ch[0], game.values[ch[0]], game.notes[ch[0]], ch[1], ch[2]];
    });
    if (!move.length || game.done) return false;
    game.undo.push(move);
    if (game.undo.length > UNDO_LIMIT) game.undo.shift();
    game.redo = [];
    apply(move, 3);
    return true;
  }
  // `at` is where the value sits in each entry: 1 for before, 3 for after.
  function apply(move, at) {
    move.forEach(function (m) {
      game.values[m[0]] = m[at];
      game.notes[m[0]] = m[at + 1];
      delete wrong[m[0]];
    });
    hint = null;
    game.started = true;
    startClock();
    if (game.values.join() === solution.join()) {
      stopClock();
      game.done = true;
    }
    render();
    save();
  }

  // Changes for writing a digit: also clears that note from every peer.
  function placing(cell, d) {
    return [[cell, d, 0]].concat(PEERS[cell].filter(function (p) {
      return game.notes[p] & bit(d);
    }).map(function (p) { return [p, game.values[p], game.notes[p] & ~bit(d)]; }));
  }

  function conflicts(cell) {
    var v = game.values[cell];
    return v > 0 && PEERS[cell].some(function (p) { return game.values[p] === v; });
  }
  function emptyCells() {
    return game.values.reduce(function (out, v, i) { return v ? out : out.concat(i); }, []);
  }

  // -------------------------------------------------------------- elements

  function el(tag, cls, text, attrs) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    Object.keys(attrs || {}).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    return node;
  }
  function button(parent, text, cls, onClick, attrs) {
    var node = el('button', cls, text, attrs);
    node.type = 'button';
    node.addEventListener('click', onClick);
    parent.appendChild(node);
    return node;
  }
  function add(parent, node) { parent.appendChild(node); return node; }

  var panel = el('div', 'sdk-panel');
  var top = add(panel, el('div', 'sdk-top'));
  var levelBar = add(top, el('div', 'sdk-levels', null, { role: 'group', 'aria-label': 'Start a game at a level' }));
  var levelButtons = LEVELS.map(function (name, i) {
    return button(levelBar, name, 'sdk-level', function (e) { askNew(i, e); });
  });
  var topEnd = add(top, el('div', 'sdk-top-end'));
  var clock = add(topEnd, el('span', 'sdk-clock', '00:00', { role: 'timer', 'aria-label': 'Time played', 'aria-live': 'off' }));
  button(topEnd, 'New game', 'sdk-btn', function (e) { askNew(game.level, e); });

  var confirmBox = add(panel, el('div', 'sdk-confirm', null, { role: 'group', 'aria-label': 'Confirm new game' }));
  var confirmText = add(confirmBox, el('p', 'sdk-confirm-text'));
  var confirmActions = add(confirmBox, el('div', 'sdk-confirm-actions'));
  var keepButton = button(confirmActions, 'Keep playing', 'sdk-btn', function () { closeConfirm(); });
  button(confirmActions, 'Start new', 'sdk-btn sdk-strong', function () {
    var level = pending.level;
    closeConfirm();
    startNew(level);
  });
  confirmBox.hidden = true;

  var body = add(panel, el('div', 'sdk-body'));
  var board = add(body, el('div', 'sdk-board', null, { role: 'grid', 'aria-label': 'Sudoku board' }));
  var cells = [];
  for (var r = 0; r < 9; r++) {
    var rowEl = add(board, el('div', 'sdk-row', null, { role: 'row' }));
    for (var k = 0; k < 9; k++) {
      var cellEl = add(rowEl, el('div', 'sdk-cell', null, { role: 'gridcell', tabindex: '-1' }));
      cellEl.dataset.i = r * 9 + k;
      cells.push(cellEl);
    }
  }

  var side = add(body, el('div', 'sdk-side'));
  var pad = add(side, el('div', 'sdk-pad', null, { role: 'group', 'aria-label': 'Number pad' }));
  var padButtons = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (d) {
    var node = button(pad, null, 'sdk-key', function () { enter(d, notesMode); });
    add(node, el('span', 'sdk-key-digit', d));
    add(node, el('span', 'sdk-key-left'));
    return node;
  });
  button(pad, 'Erase', 'sdk-key sdk-key-erase', erase);

  var tools = add(side, el('div', 'sdk-tools', null, { role: 'group', 'aria-label': 'Tools' }));
  var notesButton = button(tools, 'Notes', 'sdk-btn', toggleNotes, { 'aria-pressed': 'false' });
  var undoButton = button(tools, 'Undo', 'sdk-btn', undo);
  var redoButton = button(tools, 'Redo', 'sdk-btn', redo);
  var fillButton = button(tools, 'Fill notes', 'sdk-btn', fillNotes);
  var checkButton = button(tools, 'Check', 'sdk-btn', check);
  var hintButton = button(tools, 'Hint', 'sdk-btn', giveHint);

  var message = add(side, el('div', 'sdk-message'));
  var messageTitle = add(message, el('p', 'sdk-message-title'));
  var messageText = add(message, el('p', 'sdk-message-text'));
  var keysHelp = add(side, el('p', 'sdk-keys',
    'On a keyboard: arrows to move, 1 to 9 to fill, Shift plus a digit for a note, N for notes mode.'));
  var live = add(panel, el('div', 'sdk-live', null, { 'aria-live': 'polite', role: 'status' }));

  // Show a message. The hidden live region reads it out.
  function say(title, text) {
    messageTitle.textContent = title || '';
    messageText.textContent = text || '';
    announce([title, text].filter(Boolean).join('. ').replace(/\.\./g, '.'));
  }
  function announce(text) { live.textContent = text; }

  function label(i) {
    var v = game.values[i], parts = ['Row ' + (ROW[i] + 1), 'column ' + (COL[i] + 1), v || 'empty'];
    if (game.givens[i]) parts.push('given');
    if (game.notes[i]) parts.push('notes ' + digits(game.notes[i]).join(' '));
    if (wrong[i]) parts.push('marked wrong');
    else if (conflicts(i)) parts.push('conflict');
    return parts.join(', ');
  }

  function homeCell() {
    return selected >= 0 ? selected : Math.max(0, game.givens.indexOf(0));
  }

  function render() {
    var focusDigit = selected >= 0 ? game.values[selected] : 0;
    var struck = {};
    if (hint && hint.remove) {
      hint.remove.forEach(function (x) { struck[x[0]] = x[1]; });
      // While a hint is about one digit, highlight that digit instead of the selected one.
      var gone = digits(hint.remove.reduce(function (mask, x) { return mask | x[1]; }, 0));
      focusDigit = gone.length === 1 ? gone[0] : 0;
    }

    cells.forEach(function (node, i) {
      var v = game.values[i], on = function (name, yes) { node.classList.toggle('sdk-' + name, !!yes); };
      on('given', game.givens[i]);
      on('selected', i === selected);
      on('peer', selected >= 0 && sees(i, selected));
      on('same', focusDigit && v === focusDigit && i !== selected);
      on('bad', wrong[i] || conflicts(i));
      on('wrong', wrong[i]);
      on('pattern', hint && hint.cells.indexOf(i) >= 0);
      on('target', struck[i]);
      node.textContent = v || '';
      if (!v && game.notes[i]) {
        var grid = add(node, el('span', 'sdk-notes', null, { 'aria-hidden': 'true' }));
        for (var d = 1; d <= 9; d++) {
          var has = game.notes[i] & bit(d);
          add(grid, el('span', !has ? '' : struck[i] & bit(d) ? 'sdk-struck' :
            d === focusDigit ? 'sdk-note-same' : '', has ? d : ''));
        }
      }
      node.tabIndex = i === homeCell() ? 0 : -1;
      node.setAttribute('aria-label', label(i));
      node.setAttribute('aria-selected', String(i === selected));
      node.setAttribute('aria-readonly', String(!!game.givens[i] || game.done));
    });

    padButtons.forEach(function (node, n) {
      var left = Math.max(0, 9 - game.values.filter(function (v) { return v === n + 1; }).length);
      node.lastChild.textContent = left;
      node.classList.toggle('sdk-used-up', left === 0);
      node.setAttribute('aria-label', (n + 1) + ', ' + left + ' left');
    });
    levelButtons.forEach(function (node, n) {
      node.setAttribute('aria-pressed', String(n === game.level));
    });
    // aria-disabled rather than disabled, so keyboard focus isn't lost on the last undo.
    off(undoButton, !game.undo.length || game.done);
    off(redoButton, !game.redo.length || game.done);
    [notesButton, fillButton, checkButton, hintButton].forEach(function (node) { off(node, game.done); });
    board.classList.toggle('sdk-done', game.done);
    clock.textContent = clockText();
  }
  function off(node, yes) { node.setAttribute('aria-disabled', String(!!yes)); }

  // --------------------------------------------------------------- actions

  function ready() {
    if (game.done) return false;
    if (selected >= 0) return true;
    say('', 'Choose a cell first.');
    return false;
  }

  function enter(d, asNote) {
    if (!ready()) return;
    var i = selected;
    if (game.givens[i]) return announce('Given, can’t be changed');
    if (asNote) {
      if (game.values[i]) return say('', 'Erase the digit to add notes here.');
      commit([[i, 0, game.notes[i] ^ bit(d)]]);
      say('', '');
      return announce('Note ' + d + (game.notes[i] & bit(d) ? ' added' : ' removed'));
    }
    var clearing = game.values[i] === d;
    commit(clearing ? [[i, 0, 0]] : placing(i, d));
    afterMove(clearing ? 'Cleared' : d + (conflicts(i) ? ' entered, conflict' : ' entered'));
  }

  // Messages that depend on the board: solved, full but wrong, or just the move itself.
  function afterMove(spoken) {
    if (game.done) return sayDone(true);
    if (!emptyCells().length) {
      return say('Not quite', 'The board is full, but something is off. Check marks the wrong cells.');
    }
    say('', '');
    announce(spoken);
  }

  function sayDone(fresh) {
    var help = game.hints ? ' with ' + game.hints + (game.hints === 1 ? ' hint' : ' hints') : ' without hints';
    var hardest = Object.keys(solveByLogic(game.givens).used).filter(function (n) { return !/single/.test(n); });
    say('Solved', LEVELS[game.level] + ' in ' + clockText() + help + '.' +
      (hardest.length ? ' This one called for: ' + hardest.join(', ') + '.' : ''));
    if (fresh) board.classList.add('sdk-celebrate');
  }

  function erase() {
    if (!ready()) return;
    if (game.givens[selected]) return announce('Given, can’t be changed');
    if (commit([[selected, 0, 0]])) {
      say('', '');
      announce('Cleared');
    }
  }

  function toggleNotes() {
    if (game.done) return;
    notesMode = !notesMode;
    notesButton.setAttribute('aria-pressed', String(notesMode));
    announce('Notes mode ' + (notesMode ? 'on' : 'off'));
  }

  function undo() { step(game.undo, game.redo, 1, 'Undone'); }
  function redo() { step(game.redo, game.undo, 3, 'Redone'); }
  function step(from, to, at, spoken) {
    if (!from.length || game.done) return;
    var move = from.pop();
    to.push(move);
    apply(move, at);
    afterMove(spoken);
  }

  function fillNotes() {
    if (game.done) return;
    var legal = legalCandidates(game.values);
    var changed = commit(emptyCells().map(function (i) { return [i, 0, legal[i]]; }));
    say('', changed ? 'Every empty cell now shows the digits that still fit.' : 'Your notes are already up to date.');
  }

  function wrongCells() {
    return game.values.reduce(function (out, v, i) {
      return v && v !== solution[i] ? out.concat(i) : out;
    }, []);
  }

  function check() {
    if (game.done) return;
    var bad = wrongCells(), left = emptyCells().length;
    hint = null;
    wrong = {};
    bad.forEach(function (i) { wrong[i] = true; });
    render();
    if (bad.length) {
      say(bad.length === 1 ? '1 cell is wrong' : bad.length + ' cells are wrong',
        bad.length <= 6 ? cellNames(bad) + '.' : 'They’re marked on the board.');
    } else {
      say('No mistakes so far', left + (left === 1 ? ' cell' : ' cells') + ' to go.');
    }
  }

  // First press explains, second press does it.
  function giveHint() {
    if (game.done) return;
    if (hint) return useHint();
    wrong = {};
    hint = findHint();
    game.hints++;
    render();
    save();
    say(hint.name, hint.text);
  }

  function findHint() {
    function place(i) { return 'row ' + (ROW[i] + 1) + ', column ' + (COL[i] + 1); }
    var bad = wrongCells();
    if (bad.length) {
      return {
        name: 'Fix this first', cells: [bad[0]], changes: [[bad[0], 0, 0]], after: 'Cleared ' + place(bad[0]) + '.',
        text: 'The digit in ' + place(bad[0]) + ' is wrong. Press Hint again to clear it.'
      };
    }

    // Once every empty cell has notes, work from those, so your own eliminations count.
    var legal = legalCandidates(game.values), empty = emptyCells();
    var noted = empty.every(function (i) { return game.notes[i]; });
    if (noted) {
      var missing = empty.filter(function (i) { return !(game.notes[i] & bit(solution[i])); });
      if (missing.length) {
        var m = missing[0];
        return {
          name: 'Check your notes', cells: [m], changes: [[m, 0, legal[m]]], after: 'Notes reset in ' + place(m) + '.',
          text: 'The notes in ' + place(m) + ' leave out a digit that still fits. Press Hint again to reset them.'
        };
      }
    }
    var cand = noted ? legal.map(function (mask, i) { return mask & game.notes[i]; }) : legal;
    var found = nextStep(cand);

    if (!found) {                     // not expected with the bank's puzzles
      return single({ name: 'No pattern found', cells: [empty[0]], digit: solution[empty[0]] }, '');
    }
    if (found.digit) {
      return single(found, found.unit == null
        ? 'Only one digit still fits here. '
        : 'One digit has no other place in ' + unitName(found.unit) + '. ');
    }

    // An elimination. Without full notes it has nowhere to show, so fill them in too.
    var next = cand.slice();
    found.remove.forEach(function (x) { next[x[0]] &= ~x[1]; });
    var gone = found.remove.reduce(function (mask, x) { return mask | x[1]; }, 0);
    var where = cellNames(found.remove.map(function (x) { return x[0]; }));
    return {
      name: found.name, cells: found.cells, remove: found.remove,
      changes: empty.map(function (i) { return [i, 0, next[i]]; }),
      after: 'Removed ' + join(digits(gone)) + ' from ' + where + '.',
      text: found.why + ' Press Hint again to ' +
        (noted ? 'update your notes.' : 'fill in notes and take them out.')
    };

    function single(s, why) {
      var i = s.cells[0];
      return {
        name: s.name, cells: [i], changes: placing(i, s.digit),
        after: s.digit + ' in ' + place(i) + '.',
        text: 'Look at ' + place(i) + '. ' + why + 'Press Hint again to fill it.'
      };
    }
  }

  function useHint() {
    var used = hint;
    if (used.cells.length === 1) selected = used.cells[0];
    commit(used.changes);
    if (game.done || !emptyCells().length) return afterMove('');
    say(used.name, used.after);
  }

  // ------------------------------------------------------------- new game

  var pending = null;    // { level, from } while the question is open

  function askNew(level, e) {
    if (game.done || !game.undo.length) return startNew(level);
    var byKeyboard = e.detail === 0;
    pending = { level: level, from: byKeyboard ? e.currentTarget : null };
    confirmText.textContent = 'Start a new ' + LEVELS[level] + ' game? You’ll lose this one.';
    confirmBox.hidden = false;
    announce(confirmText.textContent);
    if (byKeyboard) keepButton.focus();
  }
  function closeConfirm() {
    confirmBox.hidden = true;
    if (pending && pending.from) pending.from.focus();
    pending = null;
  }
  function startNew(level) {
    confirmBox.hidden = true;
    board.classList.remove('sdk-celebrate');
    newGame(level);
    render();
    save();
    welcome();
    announce('New ' + LEVELS[level] + ' game');
  }

  var ABOUT = [
    'Singles are all you need.',
    'You’ll need locked candidates or pairs.',
    'You’ll need triples, quads or an X-Wing.',
    'You’ll need wings, a Swordfish or a Skyscraper. No guessing.'
  ];
  function welcome() {
    messageTitle.textContent = LEVELS[game.level];
    messageText.textContent = ABOUT[game.level] + ' The clock starts with your first move.';
  }

  // --------------------------------------------------------------- input

  function select(i) {
    if (selected === i) return;
    selected = i;
    render();
  }
  function cellFrom(e) {
    var node = e.target.closest('.sdk-cell');
    return node ? +node.dataset.i : -1;
  }
  board.addEventListener('click', function (e) { if (cellFrom(e) >= 0) select(cellFrom(e)); });
  board.addEventListener('focusin', function (e) { if (cellFrom(e) >= 0) select(cellFrom(e)); });

  // Clicking a control with the mouse keeps focus on the board, so typing carries on there.
  panel.addEventListener('mousedown', function (e) {
    if (e.target.closest('button')) e.preventDefault();
  });

  var ARROWS = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };

  board.addEventListener('keydown', function (e) {
    if (handleKey(e)) {
      e.preventDefault();
      e.stopPropagation();       // the page has its own single-key shortcuts
    }
  });

  // Shifted digits and non-Latin layouts (Arabic, for one) fall back to the physical key.
  function readKey(e) {
    if (e.key.length > 1) return e.key;
    if (/^[a-z0-9]$/i.test(e.key)) return e.key.toLowerCase();
    var digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
    if (digit) return digit[1];
    var letter = e.key > '\x7f' && /^Key([A-Z])$/.exec(e.code);
    return letter ? letter[1].toLowerCase() : e.key;
  }

  function handleKey(e) {
    var key = readKey(e);
    if (e.ctrlKey || e.metaKey) {
      if (e.altKey) return false;
      if (key === 'z') { if (e.shiftKey) redo(); else undo(); return true; }
      return false;
    }
    if (e.altKey) return false;

    if (ARROWS[key]) {
      var r = ROW[selected] + ARROWS[key][0], c = COL[selected] + ARROWS[key][1];
      if (r >= 0 && r < 9 && c >= 0 && c < 9) cells[r * 9 + c].focus();
      return true;
    }
    if (key === 'n') { if (!e.repeat) toggleNotes(); return true; }
    if (key === '0' || key === 'Backspace' || key === 'Delete') { erase(); return true; }
    if (/^[1-9]$/.test(key)) {
      var shifted = e.shiftKey && !/^\d$/.test(e.key);
      if (!e.repeat) enter(+key, notesMode || shifted);
      return true;
    }
    return false;
  }

  setInterval(function () { if (clockStart) clock.textContent = clockText(); }, 500);
  var ticking = false;   // was the clock running when the tab was hidden?
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      ticking = clockStart > 0;
      stopClock();
      save();
    } else if (ticking) startClock();
  });
  window.addEventListener('pagehide', save);

  // --------------------------------------------------------------- start

  if (!load()) newGame(1);
  render();
  if (game.done) sayDone(false);
  else if (game.undo.length) {
    messageTitle.textContent = 'Welcome back';
    messageText.textContent = 'Your ' + LEVELS[game.level] + ' game is saved. The clock starts again with your next move.';
  } else welcome();
  live.textContent = '';
  root.classList.add('sdk');
  root.textContent = '';
  root.appendChild(panel);
})();
