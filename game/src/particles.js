// Bounce Lab — particles. A tiny pool of short-lived dots used for bomb
// bursts, vortex swirls and landing puffs. Purely cosmetic: particles never
// touch the physics world, they just make forces visible.

export class Particles {
  constructor() {
    this.items = [];
  }

  burst(x, y, count, palette, speed = 420) {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const v = speed * (0.25 + Math.random() * 0.95);
      this.items.push({
        x,
        y,
        vx: Math.cos(angle) * v,
        vy: Math.sin(angle) * v - 120,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.5,
        size: 2 + Math.random() * 4.5,
        color: palette[i % palette.length],
        gravity: 900,
        drag: 1.6,
      });
    }
  }

  puff(x, y, count = 6) {
    for (let i = 0; i < count; i += 1) {
      this.items.push({
        x: x + (Math.random() - 0.5) * 26,
        y,
        vx: (Math.random() - 0.5) * 90,
        vy: -30 - Math.random() * 70,
        life: 0,
        maxLife: 0.4 + Math.random() * 0.35,
        size: 3 + Math.random() * 5,
        color: 'rgba(160,150,135,0.55)',
        gravity: -60,
        drag: 2.4,
      });
    }
  }

  swirl(x, y, tangentX, tangentY) {
    this.items.push({
      x: x + (Math.random() - 0.5) * 30,
      y: y + (Math.random() - 0.5) * 30,
      vx: tangentX * (0.5 + Math.random() * 0.6),
      vy: tangentY * (0.5 + Math.random() * 0.6),
      life: 0,
      maxLife: 0.35 + Math.random() * 0.3,
      size: 2 + Math.random() * 3,
      color: '#7c5cd6',
      gravity: 0,
      drag: 0.6,
    });
  }

  update(dt) {
    const kept = [];
    for (const p of this.items) {
      p.life += dt;
      if (p.life >= p.maxLife) continue;
      const damp = Math.max(0, 1 - p.drag * dt);
      p.vx *= damp;
      p.vy = p.vy * damp + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      kept.push(p);
    }
    this.items = kept;
  }

  draw(ctx) {
    for (const p of this.items) {
      const t = 1 - p.life / p.maxLife;
      ctx.globalAlpha = Math.min(1, t * 1.6);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.5 + t * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  get count() {
    return this.items.length;
  }
}
