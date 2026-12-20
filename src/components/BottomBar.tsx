import { useMemo, useState } from 'react';
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, Bell, ChevronDown, ChevronUp, Globe2, LineChart, Radio, Swords } from 'lucide-react';
import { useApp } from '../store';
import type { Notification, PanelId } from '../types';
import { dateFromDay } from '../sim/core';
import { fmtMoney, fmtSigned, playerWars, relationRows } from '../sim/selectors';
import { warSideOf } from '../sim/core';
import { Badge, Flag } from './ui';

type Tab = 'feed' | 'wars' | 'alerts' | 'diplomacy' | 'trend';

const CATEGORY_ICON: Record<string, typeof Bell> = {
  economy: LineChart,
  military: Swords,
  diplomacy: Globe2,
  domestic: Bell,
  research: Radio,
  intel: Radio,
  world: Globe2,
};

function NotifRow({ n, panel }: { n: Notification; panel: PanelId }) {
  const setPanel = useApp((s) => s.setPanel);
  const Icon = CATEGORY_ICON[n.category] ?? Bell;
  return (
    <button type="button" className={`feed-row sev-${n.severity}`} onClick={() => setPanel(panel)} title="Open related ministry">
      <span className="feed-icon">
        <Icon size={13} />
      </span>
      <span className="feed-date mono">{dateFromDay(n.day).label}</span>
      <span className="feed-text">{n.text}</span>
    </button>
  );
}

export default function BottomBar() {
  const game = useApp((s) => s.game);
  const bottomOpen = useApp((s) => s.bottomOpen);
  const toggleBottom = useApp((s) => s.toggleBottom);
  const setPanel = useApp((s) => s.setPanel);
  const openPanel = (id: PanelId) => {
    setPanel(id);
    if (bottomOpen) toggleBottom();
  };
  const [tab, setTab] = useState<Tab>('feed');
  const [feedFilter, setFeedFilter] = useState<'all' | 'economy' | 'military' | 'diplomacy' | 'domestic'>('all');

  const wars = useMemo(() => (game ? playerWars(game) : []), [game]);
  const alerts = useMemo(
    () => (game ? game.notifications.filter((n) => n.category === 'military' && (n.severity === 'warning' || n.severity === 'critical')).slice(-40).reverse() : []),
    [game],
  );
  const dipFeed = useMemo(
    () => (game ? game.notifications.filter((n) => n.category === 'diplomacy').slice(-40).reverse() : []),
    [game],
  );
  const feed = useMemo(() => {
    if (!game) return [];
    const list = game.notifications.slice(-120).reverse();
    if (feedFilter === 'all') return list;
    return list.filter((n) => n.category === feedFilter);
  }, [game, feedFilter]);
  const feedCounts = useMemo(() => {
    if (!game) return { feed: 0, wars: 0, alerts: 0, dip: 0 };
    return {
      feed: game.notifications.length,
      wars: wars.length,
      alerts: alerts.length,
      dip: game.notifications.filter((n) => n.category === 'diplomacy').length,
    };
  }, [game, wars.length, alerts.length]);

  if (!game) return null;
  const pid = game.meta.playerCountryId;
  const latest = game.notifications.length > 0 ? game.notifications[game.notifications.length - 1] : null;
  const recentDip = relationRows(game, pid).slice(0, 5);
  const chartData = game.history.slice(-36).map((h) => ({
    label: h.date.slice(2),
    gdp: Math.round(h.gdp),
    approval: Math.round(h.approval),
    stability: Math.round(h.stability),
    debtRatio: Math.round(h.debtRatio * 10) / 10,
  }));

  const tabs: { id: Tab; label: string; icon: typeof Bell; count?: number; tone?: string }[] = [
    { id: 'feed', label: 'Notifications', icon: Bell, count: feedCounts.feed },
    { id: 'wars', label: 'Active wars', icon: Swords, count: feedCounts.wars, tone: wars.length > 0 ? 'bad' : undefined },
    { id: 'alerts', label: 'Military alerts', icon: AlertTriangle, count: feedCounts.alerts, tone: alerts.length > 0 ? 'warn' : undefined },
    { id: 'diplomacy', label: 'Diplomacy', icon: Globe2, count: feedCounts.dip },
    { id: 'trend', label: 'Trends', icon: LineChart },
  ];

  return (
    <footer className={`bottombar ${bottomOpen ? 'open' : 'collapsed'}`}>
      <div className="bottom-strip">
        <div className="bottom-tabs" role="tablist" aria-label="Briefing panels">
          {tabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={bottomOpen && tab === t.id}
                className={`bottom-tab ${bottomOpen && tab === t.id ? 'active' : ''} ${t.tone ? `tone-${t.tone}` : ''}`}
                onClick={() => {
                  if (bottomOpen && tab === t.id) {
                    toggleBottom();
                  } else {
                    setTab(t.id);
                    if (!bottomOpen) toggleBottom();
                  }
                }}
              >
                <Icon size={14} />
                <span>{t.label}</span>
                {t.count !== undefined && t.count > 0 && <em>{t.count}</em>}
              </button>
            );
          })}
        </div>
        {!bottomOpen && latest && (
          <button
            type="button"
            className="bottom-ticker"
            onClick={() => {
              setTab('feed');
              toggleBottom();
            }}
            title="Open notifications"
          >
            <span className={`pulse-dot ${latest.severity === 'critical' || latest.severity === 'warning' ? 'red' : 'teal'}`} />
            <span className="mono">{dateFromDay(latest.day).label}</span>
            <span>{latest.text}</span>
          </button>
        )}
        {bottomOpen && latest && (
          <div className="bottom-latest">
            <span className={`pulse-dot ${latest.severity === 'critical' || latest.severity === 'warning' ? 'red' : 'teal'}`} />
            <span className="mono">{dateFromDay(latest.day).label}</span>
            <span className="bottom-latest-text">{latest.text}</span>
          </div>
        )}
        <button type="button" className="icon-btn bottom-toggle" onClick={toggleBottom} aria-label={bottomOpen ? 'Collapse briefing bar' : 'Expand briefing bar'} title={bottomOpen ? 'Collapse' : 'Expand'}>
          {bottomOpen ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
        </button>
      </div>

      {bottomOpen && (
        <div className="bottom-body">
          {tab === 'feed' && (
            <div className="bottom-pane feed-pane">
              <div className="chip-row">
                {(['all', 'economy', 'military', 'diplomacy', 'domestic'] as const).map((f) => (
                  <button key={f} type="button" className={`chip chip-sm ${feedFilter === f ? 'active' : ''}`} onClick={() => setFeedFilter(f)}>
                    {f === 'all' ? 'All' : f[0].toUpperCase() + f.slice(1)}
                  </button>
                ))}
              </div>
              <div className="feed-list">
                {feed.length === 0 ? (
                  <p className="muted small">No notifications yet. Run the clock — monthly reports and world events will land here.</p>
                ) : (
                  feed.slice(0, 60).map((n) => <NotifRow key={n.id} n={n} panel={n.category === 'military' ? 'military' : n.category === 'diplomacy' ? 'diplomacy' : n.category === 'economy' ? 'economy' : n.category === 'research' ? 'research' : n.category === 'intel' ? 'intelligence' : 'overview'} />)
                )}
              </div>
            </div>
          )}

          {tab === 'wars' && (
            <div className="bottom-pane">
              {wars.length === 0 ? (
                <p className="muted small">No active wars. The Department of War reports forces at readiness. Open the Military panel to set doctrine, standing orders or request a war authorisation.</p>
              ) : (
                <div className="bottom-war-grid">
                  {wars.map(({ war, view, days }) => {
                    const side = warSideOf(war, pid);
                    const enemySide = side === 'attacker' ? 'defender' : 'attacker';
                    const enemies = (enemySide === 'attacker' ? war.attackers : war.defenders).map((s) => s.countryId);
                    return (
                      <button key={war.id} type="button" className="bottom-war-card" onClick={() => openPanel('military')}>
                        <div className="bottom-war-head">
                          <strong>{war.name}</strong>
                          <Badge tone={view >= 0 ? 'teal' : 'bad'}>{fmtSigned(view, 0)}</Badge>
                        </div>
                        <div className="bottom-war-flags">
                          {enemies.slice(0, 5).map((id) => (
                            <Flag key={id} country={game.countries[id]} size="sm" />
                          ))}
                          <span className="muted small">vs you · {days} days</span>
                        </div>
                        <div className="war-progress-track small">
                          <div className="war-progress-mid" />
                          <div
                            className={`war-progress-fill ${view >= 0 ? 'pos' : 'neg'}`}
                            style={
                              view >= 0
                                ? { left: '50%', width: `${Math.min(50, Math.abs(view) / 2)}%` }
                                : { left: `${50 - Math.min(50, Math.abs(view) / 2)}%`, width: `${Math.min(50, Math.abs(view) / 2)}%` }
                            }
                          />
                        </div>
                        <span className="muted small">
                          {war.occupations.filter((o) => o.byCountryId === pid).length} occupied · click to open war directives
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'alerts' && (
            <div className="bottom-pane feed-pane">
              <div className="feed-list">
                {alerts.length === 0 ? (
                  <p className="muted small">No military alerts. The Department of War will report battles, declarations and peace overtures here.</p>
                ) : (
                  alerts.map((n) => <NotifRow key={n.id} n={n} panel="military" />)
                )}
              </div>
            </div>
          )}

          {tab === 'diplomacy' && (
            <div className="bottom-pane diplo-bottom">
              <div className="feed-list">
                {dipFeed.length === 0 ? (
                  <p className="muted small">No diplomatic traffic yet. Treaty proposals, sanctions and peace offers will appear here.</p>
                ) : (
                  dipFeed.slice(0, 40).map((n) => <NotifRow key={n.id} n={n} panel="diplomacy" />)
                )}
              </div>
              <div className="dip-mini">
                <h4>Closest & most hostile</h4>
                <div className="dip-mini-list">
                  {[...recentDip.slice(0, 3), ...relationRows(game, pid).slice(-3).reverse()].map((r) => (
                    <div key={r.country.id} className="dip-mini-row">
                      <Flag country={r.country} size="sm" />
                      <span>{r.country.name}</span>
                      <strong className={`mono ${r.relation.score >= 0 ? 'pos' : 'neg'}`}>{Math.round(r.relation.score)}</strong>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'trend' && (
            <div className="bottom-pane trend-pane">
              {chartData.length < 2 ? (
                <p className="muted small">History builds up on the 1st of each month. Run the clock to collect trend data.</p>
              ) : (
                <>
                  <div className="trend-chart">
                    <h4>GDP ($M)</h4>
                    <ResponsiveContainer width="100%" height={104}>
                      <AreaChart data={chartData} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
                        <defs>
                          <linearGradient id="bbGdp" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#4fb8b0" stopOpacity={0.45} />
                            <stop offset="100%" stopColor="#4fb8b0" stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <XAxis dataKey="label" tick={{ fill: '#7e90a8', fontSize: 10 }} tickLine={false} axisLine={false} minTickGap={30} />
                        <YAxis hide domain={['auto', 'auto']} />
                        <Tooltip contentStyle={{ background: '#0d1828', border: '1px solid #2b405c', borderRadius: 4, fontSize: 12 }} formatter={(v: number) => [fmtMoney(v), 'GDP']} />
                        <Area type="monotone" dataKey="gdp" stroke="#4fb8b0" strokeWidth={2} fill="url(#bbGdp)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="trend-chart">
                    <h4>Approval & stability</h4>
                    <ResponsiveContainer width="100%" height={104}>
                      <AreaChart data={chartData} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
                        <XAxis dataKey="label" tick={{ fill: '#7e90a8', fontSize: 10 }} tickLine={false} axisLine={false} minTickGap={30} />
                        <YAxis hide domain={[0, 100]} />
                        <Tooltip contentStyle={{ background: '#0d1828', border: '1px solid #2b405c', borderRadius: 4, fontSize: 12 }} />
                        <Area type="monotone" dataKey="approval" stroke="#e0a94a" strokeWidth={2} fill="rgba(224,169,74,0.12)" />
                        <Area type="monotone" dataKey="stability" stroke="#5a9fd9" strokeWidth={2} fill="rgba(90,159,217,0.08)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="trend-chart">
                    <h4>Debt / GDP (%)</h4>
                    <ResponsiveContainer width="100%" height={104}>
                      <AreaChart data={chartData} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
                        <XAxis dataKey="label" tick={{ fill: '#7e90a8', fontSize: 10 }} tickLine={false} axisLine={false} minTickGap={30} />
                        <YAxis hide domain={['auto', 'auto']} />
                        <Tooltip contentStyle={{ background: '#0d1828', border: '1px solid #2b405c', borderRadius: 4, fontSize: 12 }} formatter={(v: number) => [`${v}%`, 'Debt / GDP']} />
                        <Area type="monotone" dataKey="debtRatio" stroke="#d9685c" strokeWidth={2} fill="rgba(217,104,92,0.14)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="trend-foot">
                    <button type="button" className="link-btn" onClick={() => openPanel('statistics')}>
                      Open full statistics <ChevronUp size={12} />
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </footer>
  );
}
