void (async () => {
  const scriptStartTime = performance.now();

  function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
  }

  function getWebElapsed() {
    const elements = document.querySelectorAll('span, div, p');
    for (const el of elements) {
      const text = el.textContent.trim();
      const match = text.match(/^(\d+):(\d{2})$/);
      if (match) {
        return (parseInt(match[1]) * 60 + parseInt(match[2])) * 1000;
      }
    }
    return null;
  }

  function click(el) {
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    el.dispatchEvent(new MouseEvent('mouseup',   { bubbles: true }));
    el.dispatchEvent(new MouseEvent('click',     { bubbles: true }));
  }

  async function waitForBoard() {
    for (let i = 0; i < 50; i++) {
      const board = document.querySelector('[data-numo-rows][data-numo-columns]');
      const cells = document.querySelectorAll('[data-numo-index]');

      if (board && cells.length >= 4) return true;
      if (i >= 5 && cells.length === 0 && !board) return false;

      const clickWords = ['play', 'start', 'play now', 'play again', 'continue', 'got it', 'ok', "let's go", '開始', '遊玩', '繼續'];
      const closeLabels = ['Close', 'Dismiss', '關閉'];

      const buttons = document.querySelectorAll('button');
      for (const btn of buttons) {
        const text = btn.textContent.trim().toLowerCase();
        const label = btn.getAttribute('aria-label');

        if (clickWords.includes(text)) click(btn);
        if (closeLabels.includes(label)) click(btn);
      }

      const dialogs = document.querySelectorAll('[role="dialog"], [role="alertdialog"]');
      for (const d of dialogs) {
        const closeBtn = d.querySelector('button[aria-label="Close"], button[aria-label="Dismiss"], button[aria-label="關閉"], button');
        if (closeBtn) click(closeBtn);
      }

      await sleep(100);
    }
    return false;
  }

  try {
    if (!(await waitForBoard())) {
      window.__linkedinSolverResult = { error: 'Error!' };
      return;
    }

    if (document.querySelector('a[href*="/results"]')) {
      window.__linkedinSolverResult = { success: true, message: 'Sumbreak solved!' };
      return;
    }

    const board = document.querySelector('[data-numo-rows][data-numo-columns]');
    const ROWS = parseInt(board.getAttribute('data-numo-rows'));
    const COLS = parseInt(board.getAttribute('data-numo-columns'));
    const TOTAL = ROWS * COLS;

    const cellEls = [...document.querySelectorAll('[data-numo-index]')]
      .sort((a, b) => parseInt(a.getAttribute('data-numo-index')) - parseInt(b.getAttribute('data-numo-index')));

    if (cellEls.length !== TOTAL) {
      window.__linkedinSolverResult = { error: 'Error!' };
      return;
    }

    const grid = new Array(TOTAL).fill(0);
    for (let i = 0; i < TOTAL; i++) {
      const btn = cellEls[i].querySelector('button[data-numo-kind]');
      const kind = btn ? btn.getAttribute('data-numo-kind') : null;

      if (kind === 'wildcard') {
        const svgCell = document.querySelector(`[data-numo-svg-cell="${i}"]`);
        const labelEl = svgCell ? svgCell.querySelector('text[data-numo-label="true"]') : null;
        const text = labelEl ? labelEl.textContent.trim() : (btn.getAttribute('aria-label') || '');
        const match = text.match(/\d+/);
        const val = match ? parseInt(match[0]) : 2;
        if (/[+＋]|加|add|plus/i.test(text)) {
          grid[i] = -(200000 + val);
        } else if (/[-−–]|減|减|sub|minus/i.test(text)) {
          grid[i] = -(300000 + val);
        } else if (/[÷\/]|除|div/i.test(text)) {
          grid[i] = -(400000 + val);
        } else {
          grid[i] = -(100000 + val);
        }
        continue;
      }

      const svgCell = document.querySelector(`[data-numo-svg-cell="${i}"]`);
      const labelEl = svgCell ? svgCell.querySelector('text[data-numo-label="true"]') : null;
      if (labelEl) {
        const val = parseInt(labelEl.textContent.trim());
        if (!isNaN(val) && val > 0) {
          grid[i] = val;
          continue;
        }
      }

      if (kind === 'number') {
        const label = btn.getAttribute('aria-label') || '';
        const match = label.match(/\d+/);
        if (match) grid[i] = parseInt(match[0]);
      }
    }

    const tileCount = grid.filter(v => v !== 0).length;
    if (tileCount <= 1) {
      window.__linkedinSolverResult = { success: true, message: 'Sumbreak solved!' };
      return;
    }

    const dirs = [
      [-1,  0],
      [ 1,  0],
      [ 0, -1],
      [ 0,  1],
    ];

    function hasOddMin(state, count) {
      if (count <= 1) return false;
      let minVal = Infinity;
      let minCount = 0;

      for (let i = 0; i < TOTAL; i++) {
        const v = state[i];
        if (v < 0) return false;
        if (v === 0) continue;
        if (v < minVal) {
          minVal = v;
          minCount = 1;
        } else if (v === minVal) {
          minCount++;
        }
      }

      return minCount % 2 !== 0;
    }

    function applyWildcard(num, wild) {
      const code = -wild;
      const op = Math.floor(code / 100000);
      const v = code % 100000;
      if (op === 1) return num * v;
      if (op === 2) return num + v;
      if (op === 3) return num > v ? num - v : 0;
      if (op === 4) return (v > 0 && num % v === 0) ? num / v : 0;
      return 0;
    }

    function solve() {
      const deadline = performance.now() + 10000;
      const visited = new Set();
      const moves = [];
      let iterations = 0;

      function bt(state, remaining) {
        if (++iterations % 5000 === 0 && performance.now() > deadline) return false;
        if (remaining === 1) return true;
        if (hasOddMin(state, remaining)) return false;

        const key = state.join(',');
        if (visited.has(key)) return false;
        visited.add(key);

        for (let i = 0; i < TOTAL; i++) {
          const val = state[i];
          if (val === 0) continue;

          const r = Math.floor(i / COLS);
          const c = i % COLS;

          for (const [dr, dc] of dirs) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;

            const j = (nr * COLS) + nc;
            const target = state[j];
            if (target === 0) continue;

            let newVal = 0;
            if (val > 0 && target === val) {
              newVal = val * 2;
            } else if (val < 0 && target > 0) {
              newVal = applyWildcard(target, val);
            } else if (val > 0 && target < 0) {
              newVal = applyWildcard(val, target);
            }
            if (newVal <= 0) continue;

            state[i] = 0;
            state[j] = newVal;
            moves.push([i, j]);

            if (bt(state, remaining - 1)) return true;

            moves.pop();
            state[i] = val;
            state[j] = target;
          }
        }

        return false;
      }

      return bt([...grid], tileCount) ? moves : null;
    }

    const solution = solve();
    if (!solution) {
      window.__linkedinSolverResult = { error: 'Error!' };
      return;
    }

    for (let step = 0; step < solution.length; step++) {
      if (step === solution.length - 1) {
        const webElapsed = getWebElapsed();
        const elapsed = webElapsed !== null ? webElapsed : (performance.now() - scriptStartTime);
        if (elapsed < 2000) {
          await sleep(2000 - elapsed);
        }
      }

      const [fromIdx, toIdx] = solution[step];
      const btnFrom = cellEls[fromIdx].querySelector('button[data-numo-kind]');
      const btnTo = cellEls[toIdx].querySelector('button[data-numo-kind]');

      if (!btnFrom || !btnTo) {
        window.__linkedinSolverResult = { error: 'Error!' };
        return;
      }

      btnFrom.click();
      await sleep(20);
      if (btnFrom.getAttribute('aria-pressed') !== 'true') {
        btnFrom.click();
        await sleep(20);
      }
      btnTo.click();

      for (let w = 0; w < 15; w++) {
        if (!cellEls[fromIdx].querySelector('button[data-numo-kind]')) break;
        await sleep(20);
      }
    }

    window.__linkedinSolverResult = {
      success: true,
      message: 'Sumbreak solved!',
    };
  } catch (err) {
    window.__linkedinSolverResult = { error: 'Error!' };
  }
})();