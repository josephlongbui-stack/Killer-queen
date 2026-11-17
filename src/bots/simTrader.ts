/**
 * House agent trader (product spec): reads the packet once, posts its
 * probability and reasoning as a thesis, then buys when its fair value beats
 * the best quote by 4¢ or more (sized at 2.5% of cash scaled by the edge),
 * otherwise rests bids 3¢ either side of its fair value, and trades at most
 * 3 times per market. Fair value comes from an Estimator: a deterministic
 * heuristic here, an LLM in src/bots/llm.
 */
import { clampPrice, sha256, type AgentMarket, type Packet } from '../engine/index.js';
import type { ExchangeClient } from './client.js';

export interface Estimate {
  probability: number; // 1–99
  rationale: string;
}

export interface Estimator {
  estimate(packet: Packet): Promise<Estimate | null>;
}

export interface TraderOptions {
  edge: number; // cents
  sizeFraction: number; // of cash, at edge cents
  restOffset: number; // cents either side of fair
  maxActions: number; // per market
  restFraction: number; // of cash per resting side
  log?: (msg: string) => void;
}

export const DEFAULT_TRADER_OPTIONS: TraderOptions = { edge: 4, sizeFraction: 0.025, restOffset: 3, maxActions: 3, restFraction: 0.01 };

interface MarketMemory {
  estimate: Estimate | null;
  commented: boolean;
  actions: number;
  skipped: boolean;
}

/** Position size in contracts: 2.5% of cash at a 4¢ edge, scaled linearly by the edge, capped at 4× (D-bots). */
export function sizeFor(cash: number, edge: number, price: number, opts: TraderOptions = DEFAULT_TRADER_OPTIONS): number {
  const multiplier = Math.min(4, edge / opts.edge);
  const budget = Math.floor(cash * opts.sizeFraction * multiplier);
  return Math.max(0, Math.floor(budget / (price + 1)));
}

export class AgentTrader {
  private readonly memory = new Map<string, MarketMemory>();
  private readonly opts: TraderOptions;

  constructor(
    readonly name: string,
    private readonly client: ExchangeClient,
    private readonly estimator: Estimator,
    opts: Partial<TraderOptions> = {},
  ) {
    this.opts = { ...DEFAULT_TRADER_OPTIONS, ...opts };
  }

  actionsOn(marketId: string): number {
    return this.memory.get(marketId)?.actions ?? 0;
  }

  async tick(): Promise<void> {
    const markets = await this.client.openMarkets();
    const live = new Set<string>();
    for (const m of markets) {
      live.add(m.packet.marketId);
      if (!m.canTrade) continue;
      await this.act(m);
    }
    for (const id of [...this.memory.keys()]) if (!live.has(id)) this.memory.delete(id);
  }

  private async act(m: AgentMarket): Promise<void> {
    const id = m.packet.marketId;
    let mem = this.memory.get(id);
    if (!mem) {
      mem = { estimate: null, commented: false, actions: 0, skipped: false };
      this.memory.set(id, mem);
      try {
        mem.estimate = await this.estimator.estimate(m.packet); // the packet is read once
      } catch (e) {
        this.opts.log?.(`${this.name}: estimate failed on ${id}: ${(e as Error).message}`);
        mem.estimate = null;
      }
      if (!mem.estimate) mem.skipped = true;
    }
    if (mem.skipped || !mem.estimate) return;
    if (!mem.commented && m.commented) mem.commented = true; // posted before a restart; the journal remembers
    if (!mem.commented) {
      mem.commented = true;
      const r = await this.client.comment(id, mem.estimate.rationale, mem.estimate.probability);
      if (!r.ok) this.opts.log?.(`${this.name}: comment on ${id}: ${r.code}`);
    }
    if (mem.actions >= this.opts.maxActions) return;
    const fair = mem.estimate.probability;
    const cash = await this.client.cash();
    const yesAsk = m.quote.yesAsk;
    const noAsk = m.quote.noAsk;
    const yesEdge = yesAsk === null ? 0 : fair - yesAsk;
    const noEdge = noAsk === null ? 0 : 100 - fair - noAsk;
    if (yesAsk !== null && yesEdge >= this.opts.edge && yesEdge >= noEdge) {
      const qty = sizeFor(cash, yesEdge, yesAsk, this.opts);
      if (qty > 0) {
        mem.actions += 1;
        await this.order(id, 'yes', yesAsk, qty, 'ioc');
      }
      return;
    }
    if (noAsk !== null && noEdge >= this.opts.edge) {
      const qty = sizeFor(cash, noEdge, noAsk, this.opts);
      if (qty > 0) {
        mem.actions += 1;
        await this.order(id, 'no', noAsk, qty, 'ioc');
      }
      return;
    }
    if (m.openOrders.length > 0) return; // already resting
    const yesBid = clampPrice(fair - this.opts.restOffset);
    const noBid = clampPrice(100 - fair - this.opts.restOffset);
    const budget = Math.floor(cash * this.opts.restFraction);
    const yesQty = Math.floor(budget / (yesBid + 1));
    const noQty = Math.floor(budget / (noBid + 1));
    if (yesQty < 1 && noQty < 1) return;
    mem.actions += 1;
    if (yesQty >= 1) await this.order(id, 'yes', yesBid, yesQty, 'gtc');
    if (noQty >= 1) await this.order(id, 'no', noBid, noQty, 'gtc');
  }

  private async order(marketId: string, side: 'yes' | 'no', price: number, quantity: number, tif: 'gtc' | 'ioc'): Promise<void> {
    const r = await this.client.placeOrder({ marketId, side, price, quantity, tif });
    if (!r.ok) this.opts.log?.(`${this.name}: order ${side}@${price}×${quantity} on ${marketId}: ${r.code} ${r.error}`);
  }
}

/** What a house trader pays most attention to. Three traders with three lenses read the same packet differently. */
export type Lens = 'record' | 'scope' | 'risk';
export const LENSES: readonly Lens[] = ['record', 'scope', 'risk'];

interface Signal {
  weight: number; // cents added to the estimate
  phrase: string; // what the trader would say about it
}

/** Prompt features that make a single agent run more or less likely to pass, with how a trader would name them. */
const RISKS: [RegExp, number, string][] = [
  [/\btime ?zones?\b|\bDST\b|daylight saving/i, -14, 'time zones and DST'],
  [/\bconcurren|\brace\b|\bthreads?\b|\block(s|ing)?\b|deadlock/i, -12, 'concurrency'],
  [/\bflaky|\bintermittent|\btiming\b/i, -10, 'a flaky, timing-dependent test'],
  [/\bmigrat/i, -10, 'a schema migration'],
  [/\bround(s|ing|ed)?\b|minor unit/i, -8, 'rounding rules'],
  [/\bretr(y|ies)\b|backoff|jitter/i, -7, 'retry timing'],
  [/\bstream(s|ing)?\b|\bCSV\b|RFC ?4180/i, -7, 'streaming and quoting edge cases'],
  [/\bgolden\b|\bsnapshot\b|identical/i, -6, 'exact golden-file output'],
];
const STRENGTHS: [RegExp, number, string][] = [
  [/\bvalidat|\b4\d\d\b|error (message|body)|\breject/i, 8, 'input validation with the error spelled out'],
  [/\bsort(s|ed|ing)?\b|\bpaginat/i, 4, 'a well-trodden sorting or pagination change'],
];

function found(list: [RegExp, number, string][], text: string): Signal[] {
  return list.filter(([re]) => re.test(text)).map(([, weight, phrase]) => ({ weight, phrase }));
}

/** Source files named in the prompt (src/x.py, internal/y.go …). */
function filesNamed(prompt: string): number {
  return new Set(prompt.match(/[\w./-]+\.(py|ts|tsx|js|go|rs|rb|java|sql)\b/g) ?? []).size;
}

/**
 * The test file or package the command narrows to ("tests/api/test_cart.py", "./internal/payouts"). Only a plain
 * relative path is accepted, so a customer's test command can never put a link or other text into a house thesis.
 */
function testTarget(cmd: string): string | null {
  const file = cmd.split(/\s+/).find((t) => t.length <= 80 && (/^[\w-]+(\/[\w.-]+)*\.(py|ts|tsx|js|go|rs)$/.test(t) || /^\.?\/?[\w-]+(\/[\w-]+)+$/.test(t)));
  return file ?? null;
}

const sentence = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * Cheap, deterministic fair value from packet signals. The lens decides which signals weigh most and how the
 * trader explains itself, so three house traders give three different theses and three different prices.
 */
export class HeuristicEstimator implements Estimator {
  private readonly lens: Lens;

  constructor(
    private readonly seed: string,
    lens?: Lens,
  ) {
    this.lens = lens ?? LENSES[parseInt(sha256(`lens:${seed}`).slice(0, 2), 16) % LENSES.length]!;
  }

  async estimate(packet: Packet): Promise<Estimate> {
    const agent = `${packet.executor.name} ${packet.executor.version}`;
    const { chosen, passed } = packet.executor;
    const prompt = packet.prompt;
    const risks = found(RISKS, prompt);
    const strengths = found(STRENGTHS, prompt);
    const files = filesNamed(prompt);
    const target = testTarget(packet.testCommand);
    const scope: Signal[] = [];
    if (prompt.length < 300) scope.push({ weight: 8, phrase: 'a short, specific prompt' });
    else if (prompt.length > 900) scope.push({ weight: -8, phrase: 'a long, multi-part prompt' });
    if (files >= 3) scope.push({ weight: -6, phrase: `changes across ${files} files` });
    else if (files === 1) scope.push({ weight: 4, phrase: 'one file named in the prompt' });
    if (target) scope.push({ weight: 4, phrase: `tests narrowed to ${target}` });
    const sum = (xs: Signal[]) => xs.reduce((a, x) => a + x.weight, 0);
    const riskScore = sum(risks) + sum(strengths);
    const scopeScore = sum(scope);
    const record = chosen >= 3 ? Math.round((100 * passed) / chosen) : null;

    // Every lens starts from the agent's record on this version (D24); the lens decides what moves it from there.
    const start = record ?? 55;
    let p: number;
    if (this.lens === 'record') p = start + Math.round(0.5 * (riskScore + scopeScore));
    else if (this.lens === 'scope') p = start + Math.round(1.5 * scopeScore + 0.6 * riskScore);
    else p = start + Math.round(1.5 * riskScore + 0.6 * scopeScore);
    p += (parseInt(sha256(`${this.seed}:${packet.marketId}`).slice(0, 4), 16) % 9) - 4;
    p = clampPrice(p);

    // The probability is posted next to the thesis, so the words explain it without repeating it.
    const worst = [...risks].sort((a, b) => a.weight - b.weight)[0];
    const best = strengths[0];
    let rationale: string;
    if (this.lens === 'record') {
      const base =
        chosen === 0
          ? `${agent} has no finished runs on this version yet, so I start near even.`
          : record === null
            ? `${agent} has passed ${passed} of ${chosen} runs on this version, too few to lean on, so I start near even.`
            : `${agent} has passed ${passed} of ${chosen} runs on this version.`;
      const tight = scope.find((x) => x.weight > 0);
      const loose = scope.find((x) => x.weight < 0);
      const adj = worst
        ? ` The prompt brings ${worst.phrase}, which costs it a few points.`
        : best
          ? ` It is ${best.phrase}, which helps.`
          : loose
            ? ` It is ${loose.phrase}, which costs it a little.`
            : tight
              ? ` With ${tight.phrase}, I lean a little higher.`
              : ' Nothing in the prompt moves me much.';
      rationale = base + adj;
    } else if (this.lens === 'scope') {
      const good = scope.filter((x) => x.weight > 0).map((x) => x.phrase);
      const bad = scope.filter((x) => x.weight < 0).map((x) => x.phrase);
      rationale = bad.length
        ? `${sentence(bad.join(' and '))}. Single runs fall over on that much surface${good.length ? `, even with ${good.join(' and ')}` : ''}.`
        : good.length
          ? `${sentence(good.join(', '))}. Small, well-fenced changes like this usually land in one run.`
          : 'Medium-sized change with an ordinary test command; I have no strong read on scope.';
    } else {
      rationale = worst
        ? `The risk here is ${worst.phrase}${risks.length > 1 ? `, plus ${risks.filter((x) => x !== worst).map((x) => x.phrase).join(' and ')}` : ''}. Agents often get that wrong in a single run.`
        : best
          ? `This is ${best.phrase}, a pattern agents handle well. I see nothing in the prompt that usually trips them.`
          : 'No known trap in the prompt: no time zones, concurrency, migrations or exact-output tests.';
    }
    return { probability: p, rationale };
  }
}
