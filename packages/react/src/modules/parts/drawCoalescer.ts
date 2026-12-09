// The text an answer draws while it streams: the newest text is drawn about every 80 ms, in place of once
// per delta, and a cancelled draw leaves nothing for later.

export const STREAM_PARSE_MS = 80;

type Draw = (text: string) => void;

export class DrawAfter {
  private latest = '';
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly draw: Draw;
  private readonly delay: number;

  constructor(draw: Draw, delay = STREAM_PARSE_MS) {
    this.draw = draw;
    this.delay = delay;
  }

  // Keeps the newest text, and draws it once the delay from the first pending piece is over.
  push(text: string): void {
    this.latest = text;
    if (this.timer !== null) {
      return;
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      this.draw(this.latest);
    }, this.delay);
  }

  // Drops a draw still waiting. The next push starts a new delay.
  cancel(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
