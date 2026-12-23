// The moving picture behind the sign-in screen. Every line is an account that trades at random, without an edge:
// it reaches the target at the top ($4,000 away) or busts at the bottom ($2,000 away), so about a third get there.
// Decoration only: made-up lines, never anything from the ledger.

const UP = 4, DOWN = -2, ROOM = 50;      // in $1,000; below ROOM pixels of height there is no picture
const DARK = { ink: '235,235,245', gain: '50,209,125', loss: '255,105,97' }, LIGHT = { ink: '40,40,60', gain: '8,140,85', loss: '214,60,54' };
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());

// One account: y at each step, and won: 1 at the target, -1 at a bust, 0 when it ran off the screen first.
export function account(steps) {
  const y = [0], size = Math.sqrt(14 / steps);
  for (let i = 1; i <= steps; i++) {
    y.push(y[i - 1] + gauss() * size);
    if (y[i] >= UP) { y[i] = UP; return { y, won: 1 }; }
    if (y[i] <= DOWN) { y[i] = DOWN; return { y, won: -1 }; }
  }
  return { y, won: 0 };
}

// Draws on `canvas` above `below` (an element) until the canvas leaves the page.
export function futures(canvas, below) {
  const g = canvas.getContext('2d'), still = matchMedia('(prefers-reduced-motion:reduce)');
  let W = 0, H = 0, steps, lines, last = 0, floor = null;
  const born = age => ({ ...account(steps), age, speed: steps * (0.075 + Math.random() * 0.05) });
  function size() {
    const d = Math.min(2, devicePixelRatio || 1), w = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = w * d; canvas.height = H * d;
    g.setTransform(d, 0, 0, d, 0, 0);
    if (w === W) return;
    W = w; steps = W > 700 ? 190 : 84;
    lines = Array.from({ length: W > 700 ? 80 : 34 }, () => { const p = born(0); p.age = Math.random() * ((p.y.length - 1) / p.speed + 4); return p; });       // under way from the first look
  }
  function draw(dt) {
    const C = document.documentElement.dataset.theme === 'dark' ? DARK : LIGHT, rgba = (c, a) => `rgba(${C[c]},${a})`;
    const to = below.getBoundingClientRect().top - 32, top = Math.max(40, H * 0.07);
    floor = floor === null || still.matches ? to : floor + (to - floor) * Math.min(1, dt * 9);     // follows the form when it opens
    const high = floor - top, X = i => i / steps * W * 1.02, Y = q => floor - (q - DOWN) / (UP - DOWN) * high;
    g.clearRect(0, 0, W, H);
    g.globalAlpha = Math.max(0, Math.min(1, (high - ROOM) / 80));
    for (const [q, c] of [[UP, 'gain'], [DOWN, 'loss']]) {
      const s = g.createLinearGradient(0, 0, W, 0);
      s.addColorStop(0, rgba(c, 0)); s.addColorStop(0.5, rgba(c, 0.4)); s.addColorStop(1, rgba(c, 0));
      g.fillStyle = s; g.fillRect(0, Y(q), W, 1);
    }
    lines.forEach((p, k) => {
      p.age += dt;
      const end = p.y.length - 1, over = p.age - end / p.speed, done = over >= 0 && p.won, win = done && p.won > 0;
      if (p.age <= 0) return;
      if (over > 5) { lines[k] = born(-Math.random() * 2); return; }
      const at = Math.min(end, p.age * p.speed), n = Math.floor(at), x = X(at), y = Y(p.y[n] + (p.y[Math.min(n + 1, end)] - p.y[n]) * (at - n));
      const fade = over < 0 ? 1 : Math.max(0, 1 - over / (win ? 5 : 2)), c = !done ? 'ink' : win ? 'gain' : 'loss', a = (win ? 0.85 : 0.4) * fade;
      const s = g.createLinearGradient(0, 0, Math.max(x, 1), 0);
      s.addColorStop(0, rgba(c, a * 0.15)); s.addColorStop(1, rgba(c, a));
      g.beginPath(); g.moveTo(0, Y(0));
      for (let i = 1; i < n; i++) g.quadraticCurveTo(X(i), Y(p.y[i]), X(i + 0.5), Y((p.y[i] + p.y[i + 1]) / 2));
      if (n) g.lineTo(X(n), Y(p.y[n]));
      g.lineTo(x, y);
      g.strokeStyle = s; g.lineWidth = win ? 1.8 : 1.1; g.lineJoin = 'round'; g.stroke();
      const ring = done ? over / 0.8 : 1;
      if (ring < 1) { g.beginPath(); g.arc(x, y, 3 + ring * 22, 0, 7); g.strokeStyle = rgba(c, (1 - ring) * 0.6); g.lineWidth = 1.5; g.stroke(); }
      g.beginPath(); g.arc(x, y, win ? 3 : 2, 0, 7); g.fillStyle = rgba(c, fade); g.fill();
    });
  }
  function frame(now) {
    if (!canvas.isConnected) return;
    if (canvas.clientWidth !== W || canvas.clientHeight !== H) size();
    if (W && H) draw(still.matches ? 0 : Math.min(0.05, (now - last) / 1000));
    last = now;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
