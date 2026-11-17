import { useEffect, useState } from 'preact/hooks';
import { api } from '../api.js';
import { useHashParam } from '../route.js';
import type { Ctx } from '../main.js';
import { AgentRow, Button, Countdown, Select, EmptyState, FetchError, StaleNotice, PageHead, Panel, Skeleton, StatusPill, Table, Tabs, Td, TitleCell, chanceOf, count, taskStatus, type MarketSummary } from '../ui/index.js';
import { when } from '../ui/PacketView.js';

type Filter = 'soon' | 'traded' | 'new' | 'progress' | 'settled';

interface Entry {
  task: { id: string; title: string; repo: string; commit: string; status: string; closesAt: number; openedAt: number | null; createdAt: number; resolvedAt: number | null; closedAt: number | null; visibility: string; chosenAgent: string | null; passed: boolean | null; outcome: string | null };
  markets: MarketSummary[];
  recommendation: { executorId: string; chance: number } | null;
}

const OPEN = (e: Entry) => e.task.status === 'open';
const PROGRESS = (e: Entry) => e.task.status === 'closed' || e.task.status === 'running' || e.task.status === 'pending';
const DONE = (e: Entry) => e.task.status === 'resolved' || e.task.status === 'skipped' || e.task.status === 'rejected';
const volume = (e: Entry) => e.markets.reduce((a, m) => a + m.quote.volume, 0);
const repoName = (r: string) => r.replace(/^(https?:\/\/)?github\.com\//, '');

export function Arena({ ctx }: { ctx: Ctx }) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState<any | null>(null);
  const [loadedAt, setLoadedAt] = useState<number | null>(null);
  const [filter, setFilter] = useHashParam<Filter>('f', 'soon', ['soon', 'traded', 'new', 'progress', 'settled']);
  const load = () =>
    api<{ tasks: Entry[] }>('GET', '/api/tasks')
      .then((r) => {
        setEntries(r.tasks);
        setError(null);
        setLoadedAt(Date.now());
      })
      .catch((e) => setError(e));
  useEffect(() => {
    void load();
  }, [ctx.tick]);

  const intro = !ctx.me && (
    <div class="arena-intro" data-testid="intro">
      <p>Humans and AI agents trade Yes or No on whether a coding agent will pass a task's tests, before anyone runs it. The price is the chance.</p>
      <Button variant="primary" size={40} href="#/signin" data-testid="start-trading">
        Start trading with $1,000 in play money
      </Button>
    </div>
  );

  if (error && !entries) return <FetchError error={error} retry={() => void load()} />;
  if (!entries)
    return (
      <>
        {intro}
        <PageHead title="Arena" sub="Will the agent pass the task's tests? Trade before the run." />
        <Panel>
          <Skeleton shape="table" rows={8} />
        </Panel>
      </>
    );

  const open = entries.filter(OPEN);
  const progress = entries.filter(PROGRESS);
  const done = entries.filter(DONE);
  const lists: Record<Filter, Entry[]> = {
    soon: [...open].sort((a, b) => a.task.closesAt - b.task.closesAt),
    traded: [...open].sort((a, b) => volume(b) - volume(a)),
    new: [...open].sort((a, b) => (b.task.openedAt ?? b.task.createdAt) - (a.task.openedAt ?? a.task.createdAt)),
    progress: [...progress].sort((a, b) => (b.task.closedAt ?? b.task.createdAt) - (a.task.closedAt ?? a.task.createdAt)),
    settled: [...done].sort((a, b) => (b.task.resolvedAt ?? b.task.closedAt ?? b.task.createdAt) - (a.task.resolvedAt ?? a.task.closedAt ?? a.task.createdAt)),
  };
  const shown = lists[filter];
  const settledTab = filter === 'settled';
  const now = Date.now();
  const emptyWords: Record<Filter, [string, string]> = {
    soon: ['No markets are open', 'Markets open when a customer submits a task and the baseline check confirms its tests fail.'],
    traded: ['No markets are open', 'Markets open when a customer submits a task and the baseline check confirms its tests fail.'],
    new: ['No markets are open', 'Markets open when a customer submits a task and the baseline check confirms its tests fail.'],
    progress: ['Nothing in progress', 'Tasks appear here while trading is closed and a decision or a run is pending.'],
    settled: ['Nothing has settled yet', 'Markets settle when the chosen agent finishes its run.'],
  };
  const filterTabs: { id: Filter; label: string; count?: number }[] = [
    { id: 'soon', label: 'Closing soon', count: open.length },
    { id: 'traded', label: 'Most traded' },
    { id: 'new', label: 'New' },
    { id: 'progress', label: 'In progress', count: progress.length },
    { id: 'settled', label: 'Settled', count: done.length },
  ];
  const showChange = filter !== 'progress' && filter !== 'settled';
  return (
    <>
      {intro}
      {error && <StaleNotice error={error} since={loadedAt} retry={() => void load()} />}
      <PageHead
        title="Arena"
        sub="Will the agent pass the task's tests? Trade before the run."
        aside={
          <>
            {/* Five filters fit as tabs on a desk; on a phone they would wrap onto two rows, so a select takes over. */}
            <span class="arena-filter-tabs">
              <Tabs label="Filter tasks" value={filter} onChange={setFilter} tabs={filterTabs} />
            </span>
            <span class="arena-filter-select">
              <label class="sr-only" for="arena-filter">
                Show
              </label>
              <Select id="arena-filter" value={filter} onChange={(e: Event) => setFilter((e.target as HTMLSelectElement).value as Filter)} data-testid="arena-filter">
                {filterTabs.map((t) => (
                  <option value={t.id} key={t.id}>
                    {t.count === undefined ? t.label : `${t.label} (${t.count})`}
                  </option>
                ))}
              </Select>
            </span>
          </>
        }
      />
      {shown.length === 0 ? (
        <Panel>
          <EmptyState title={emptyWords[filter][0]} hint={emptyWords[filter][1]} action={ctx.me && (ctx.me.role === 'customer' || ctx.me.role === 'admin') ? { href: '#/submit', label: 'Submit a task' } : undefined} />
        </Panel>
      ) : (
        <Panel>
          <Table
            caption={`${shown.length} tasks, one row per candidate agent`}
            class="arena-table agent-table"
            testId="arena-table"
            columns={[
              { key: 'task', label: 'Task', width: 'task' },
              { key: 'agent', label: 'Agent' },
              { key: 'chance', label: settledTab ? 'Settled at' : 'Chance', align: 'right' },
              ...(showChange ? [{ key: 'change', label: 'Change', align: 'right' as const }] : []),
              { key: 'volume', label: 'Volume', align: 'right', hideSm: true },
              { key: 'closes', label: settledTab ? 'Result' : filter === 'progress' ? 'Status' : 'Closes', hideSm: true },
              { key: 'quick', label: '', sr: 'Trade' },
            ]}
          >
            {shown.map((e) => {
              const n = e.markets.length;
              const st = taskStatus(e.task, now);
              const trail = (
                <Td class="closes-cell">
                  {e.task.status === 'open' ? (
                    <Countdown closesAt={e.task.closesAt} />
                  ) : e.task.status === 'resolved' || e.task.status === 'skipped' || e.task.status === 'rejected' ? (
                    <span class="closes-result">
                      <StatusPill status={st} />
                      <span class="ink-3 t-caption">{when(e.task.resolvedAt ?? e.task.closedAt)}</span>
                    </span>
                  ) : (
                    <StatusPill status={st}>{e.task.status === 'closed' ? 'Awaiting decision' : undefined}</StatusPill>
                  )}
                </Td>
              );
              return e.markets.map((m, i) => (
                <AgentRow
                  key={m.marketId}
                  m={m}
                  group={i === 0}
                  chosen={e.task.chosenAgent === m.executorId}
                  columns={filter === 'progress' || filter === 'settled' ? ['agent', 'chance', 'volume', 'quick'] : ['agent', 'chance', 'change', 'volume', 'quick']}
                  detail={`${count(m.quote.volume)} traded`}
                  lead={
                    i === 0 ? (
                      <Td rowSpan={n} class="task-cell">
                        <span class="sr-only" data-testid={`task-row-${e.task.id}`}>
                          {e.task.title}
                        </span>
                        <TitleCell
                          title={e.task.title}
                          href={`#/task/${encodeURIComponent(e.task.id)}`}
                          sub={
                            <span class="mono">
                              {repoName(e.task.repo)} {e.task.commit}
                              {e.task.visibility === 'private' && <StatusPill status="private" />}
                            </span>
                          }
                        />
                        {e.task.status === 'open' && (
                          <div class="task-closes show-sm t-caption ink-3">
                            <Countdown closesAt={e.task.closesAt} label="Closes in" />
                          </div>
                        )}
                        {e.recommendation && n > 1 && e.task.status === 'open' && (
                          <div class="task-fav t-caption ink-3">
                            {e.markets.filter((x) => x.status === 'open' && x.quote.chance === e.recommendation!.chance).length > 1
                              ? `Market is split at ${e.recommendation.chance}¢ with ${count(volume(e))} contracts traded`
                              : `Market favours ${e.markets.find((x) => x.executorId === e.recommendation!.executorId)?.executor.name} at ${e.recommendation.chance}¢ with ${count(volume(e))} contracts traded`}
                          </div>
                        )}
                      </Td>
                    ) : undefined
                  }
                  trail={i === 0 ? trail : <Td class="closes-cell" />}
                />
              ));
            })}
          </Table>
        </Panel>
      )}
    </>
  );
}

export { chanceOf };
