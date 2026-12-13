// Floating menu on the stage: hover with the hand cursor, pinch to select. Also works with the mouse.

export class HoloMenu {
  constructor(stage, items, onSelect) {
    this.stage = stage;
    this.onSelect = onSelect;
    this.el = document.createElement('div');
    this.el.className = 'holo-menu';
    this.buttons = new Map();
    for (const [id, label] of items) {
      const b = document.createElement('button');
      b.textContent = label;
      b.dataset.id = id;
      b.addEventListener('click', () => this.select(id));
      this.el.appendChild(b);
      this.buttons.set(id, b);
    }
    stage.appendChild(this.el);
    this.hovered = null;
  }

  /** Which item is under the cursor (cursor in 0..1 stage coordinates)? */
  hit(cursor) {
    if (!cursor) return null;
    const s = this.stage.getBoundingClientRect();
    const x = s.left + cursor.x * s.width;
    const y = s.top + cursor.y * s.height;
    for (const [id, b] of this.buttons) {
      const r = b.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return id;
    }
    return null;
  }

  hover(cursor) {
    const id = this.hit(cursor);
    if (id === this.hovered) return;
    this.buttons.get(this.hovered)?.classList.remove('hover');
    this.buttons.get(id)?.classList.add('hover');
    this.hovered = id;
  }

  select(id) {
    for (const [k, b] of this.buttons) b.classList.toggle('active', k === id);
    this.onSelect(id);
  }
}
