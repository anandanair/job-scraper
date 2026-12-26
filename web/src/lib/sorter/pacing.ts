/** Google's free limits are 200 requests and 50,000 tokens a minute. Stays a little under them. */
export const GOOGLE_PACE = { requests: 180, tokens: 45_000 };

const MINUTE = 60_000;
const CHARS_PER_TOKEN = 3.5; // a little pessimistic for English

export const estimateTokens = (text: string): number => Math.ceil(text.length / CHARS_PER_TOKEN);

export interface Clock {
  now: () => number;
  sleep: (ms: number) => Promise<unknown>;
}

export const realClock: Clock = { now: Date.now, sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)) };

/** Spreads requests so that no minute goes over the limits. */
export class Pacer {
  private sent: { at: number; tokens: number }[] = [];

  constructor(
    private readonly limits: { requests: number; tokens: number },
    private readonly clock: Clock = realClock
  ) {}

  /** Waits until this request fits. Call the result with the real number of tokens afterwards. */
  async take(tokens: number): Promise<(actual: number) => void> {
    const wanted = Math.min(tokens, this.limits.tokens); // a huge request goes alone
    for (;;) {
      const now = this.clock.now();
      this.sent = this.sent.filter((s) => now - s.at < MINUTE);
      const used = this.sent.reduce((sum, s) => sum + s.tokens, 0);
      if (this.sent.length === 0 || (this.sent.length < this.limits.requests && used + wanted <= this.limits.tokens)) break;
      await this.clock.sleep(this.sent[0].at + MINUTE - now);
    }
    const entry = { at: this.clock.now(), tokens: wanted };
    this.sent.push(entry);
    return (actual) => {
      if (actual > 0) entry.tokens = actual;
    };
  }
}
