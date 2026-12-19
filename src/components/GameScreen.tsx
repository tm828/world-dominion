import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Factory,
  FlaskConical,
  Globe2,
  Landmark,
  LayoutDashboard,
  PanelRightOpen,
  Radar,
  Shield,
  TrainFront,
  Users,
  Wallet,
  Boxes,
} from 'lucide-react';
import { useApp } from '../store';
import type { PanelId } from '../types';
import { getPendingPlayerEvent } from '../sim/events';
import { playerCountry } from '../sim/selectors';
import MapView from './MapView';
import TopBar from './TopBar';
import BottomBar from './BottomBar';
import RightSidebar from './RightSidebar';
import { EventModal, GameOverModal, SaveModal, Toast, TutorialModal } from './GameModals';
import { OverviewPanel, GovernmentPanel, EconomyPanel, StatisticsPanel } from './panels/OverviewPanels';
import { ResearchPanel, IntelligencePanel, TradePanel, PopulationPanel } from './panels/SocietyPanels';
import { IndustryPanel, InfrastructurePanel } from './panels/IndustryPanels';
import { MilitaryPanel } from './panels/MilitaryPanel';
import { DiplomacyPanel } from './panels/DiplomacyPanel';
import { Empty } from './ui';

interface PanelDef {
  id: PanelId;
  name: string;
  short: string;
  icon: typeof LayoutDashboard;
  blurb: string;
}

const PANELS: PanelDef[] = [
  { id: 'overview', name: 'Overview', short: 'Brief', icon: LayoutDashboard, blurb: 'Situation room and national dashboard' },
  { id: 'government', name: 'Government', short: 'Gov', icon: Landmark, blurb: 'Approval, stability, elections and policy' },
  { id: 'economy', name: 'Economy', short: 'Econ', icon: Wallet, blurb: 'Budget, taxes, spending and debt' },
  { id: 'military', name: 'Military', short: 'War', icon: Shield, blurb: 'Department of War, directives and forces' },
  { id: 'diplomacy', name: 'Diplomacy', short: 'Diplo', icon: Globe2, blurb: 'Relations, treaties, sanctions and aid' },
  { id: 'intelligence', name: 'Intelligence', short: 'Intel', icon: Radar, blurb: 'Agency, operations and field reports' },
  { id: 'research', name: 'Research', short: 'R&D', icon: FlaskConical, blurb: 'Technology programme and slots' },
  { id: 'industry', name: 'Industry', short: 'Build', icon: Factory, blurb: 'Construction queue and buildings' },
  { id: 'infrastructure', name: 'Infrastructure', short: 'Infra', icon: TrainFront, blurb: 'Public works, ports and provincial league' },
  { id: 'population', name: 'Population', short: 'Pop', icon: Users, blurb: 'Demography, migration and workforce' },
  { id: 'trade', name: 'Trade', short: 'Trade', icon: Boxes, blurb: 'Resources, market prices and stockpiles' },
  { id: 'statistics', name: 'Statistics', short: 'Stats', icon: BarChart3, blurb: 'Historical trends and world rankings' },
];

function Clock() {
  useEffect(() => {
    let last = performance.now();
    let acc = 0;
    const iv = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.75, (now - last) / 1000);
      last = now;
      const st = useApp.getState();
      const g = st.game;
      if (!g || st.screen !== 'game' || g.meta.paused || g.meta.gameOver) {
        acc = 0;
        return;
      }
      if (getPendingPlayerEvent(g)) {
        acc = 0;
        return;
      }
      const speed = g.meta.speed || 1;
      acc += dt * speed;
      if (acc >= 1) {
        const days = Math.min(20, Math.floor(acc));
        acc -= days;
        st.tick(days);
      }
    }, 100);
    return () => window.clearInterval(iv);
  }, []);
  return null;
}

function PanelBody({ panel }: { panel: PanelId }) {
  const game = useApp((s) => s.game);
  const setPanel = useApp((s) => s.setPanel);
  if (!game) return null;
  const c = playerCountry(game);
  if (!c) return <Empty>No government data available.</Empty>;
  const props = { game, c, goTo: setPanel };
  switch (panel) {
    case 'overview':
      return <OverviewPanel {...props} />;
    case 'government':
      return <GovernmentPanel {...props} />;
    case 'economy':
      return <EconomyPanel {...props} />;
    case 'military':
      return <MilitaryPanel {...props} />;
    case 'diplomacy':
      return <DiplomacyPanel {...props} />;
    case 'intelligence':
      return <IntelligencePanel {...props} />;
    case 'research':
      return <ResearchPanel {...props} />;
    case 'industry':
      return <IndustryPanel {...props} />;
    case 'infrastructure':
      return <InfrastructurePanel {...props} />;
    case 'population':
      return <PopulationPanel {...props} />;
    case 'trade':
      return <TradePanel {...props} />;
    case 'statistics':
      return <StatisticsPanel {...props} />;
    default:
      return null;
  }
}

export default function GameScreen() {
  const game = useApp((s) => s.game);
  const panel = useApp((s) => s.panel);
  const setPanel = useApp((s) => s.setPanel);
  const leftCollapsed = useApp((s) => s.leftCollapsed);
  const toggleLeft = useApp((s) => s.toggleLeft);
  const rightOpen = useApp((s) => s.rightOpen);
  const toggleRight = useApp((s) => s.toggleRight);
  const screen = useApp((s) => s.screen);
  const pendingEvent = useMemo(() => (game ? getPendingPlayerEvent(game) : null), [game]);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const activeRef = useRef<HTMLButtonElement | null>(null);
  const panelScrollRef = useRef<HTMLDivElement | null>(null);

  const active = PANELS.find((p) => p.id === panel) ?? PANELS[0];

  useEffect(() => {
    panelScrollRef.current?.scrollTo({ top: 0 });
  }, [panel]);

  useEffect(() => {
    if (!pendingEvent) return;
    setMobileNavOpen(false);
  }, [pendingEvent]);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' });
  }, [panel]);

  if (!game || screen !== 'game') return null;

  return (
    <div className={`game-shell ${leftCollapsed ? 'left-collapsed' : ''} ${rightOpen ? 'right-open' : 'right-collapsed'} ${mobileNavOpen ? 'mobile-nav' : ''}`}>
      <Clock />
      <TopBar />
      <div className="game-main">
        <aside className="left-rail" aria-label="Ministries">
          <div className="rail-head">
            <button type="button" className="icon-btn" onClick={toggleLeft} title={leftCollapsed ? 'Expand ministry panel' : 'Collapse ministry panel'} aria-label={leftCollapsed ? 'Expand ministry panel' : 'Collapse ministry panel'}>
              {leftCollapsed ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
            </button>
            {!leftCollapsed && <span>MINISTRIES</span>}
          </div>
          <nav className="rail-nav">
            {PANELS.map((p) => {
              const Icon = p.icon;
              const on = p.id === panel && !leftCollapsed;
              return (
                <button
                  key={p.id}
                  ref={on ? activeRef : undefined}
                  type="button"
                  className={`rail-btn ${on ? 'active' : ''}`}
                  onClick={() => {
                    setPanel(p.id);
                    if (leftCollapsed) toggleLeft();
                  }}
                  title={`${p.name} — ${p.blurb}`}
                  aria-label={p.name}
                >
                  <Icon size={18} />
                  <span>{p.short}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {!leftCollapsed && (
          <aside className="left-panel">
            <header className="panel-head">
              <div>
                <span className="panel-kicker">MINISTRY</span>
                <h2>{active.name}</h2>
                <p>{active.blurb}</p>
              </div>
              <button type="button" className="icon-btn" onClick={toggleLeft} title="Collapse panel" aria-label="Collapse panel">
                <ChevronLeft size={16} />
              </button>
            </header>
            <div className="panel-scroll" ref={panelScrollRef}>
              <PanelBody panel={panel} />
            </div>
          </aside>
        )}

        <main className="map-area">
          <MapView variant="game" />
          {leftCollapsed && (
            <button type="button" className="map-reopen left" onClick={toggleLeft} title="Open ministries">
              <ChevronRight size={16} /> Ministries
            </button>
          )}
          {!rightOpen && (
            <button type="button" className="map-reopen right" onClick={toggleRight} title="Open context panel">
              <PanelRightOpen size={16} /> Details
            </button>
          )}
          <button type="button" className="mobile-nav-toggle" onClick={() => setMobileNavOpen((v) => !v)} aria-label="Ministries menu">
            <LayoutDashboard size={16} /> Ministries
          </button>
          {mobileNavOpen && (
            <div className="mobile-nav-sheet">
              {PANELS.map((p) => {
                const Icon = p.icon;
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={p.id === panel ? 'active' : ''}
                    onClick={() => {
                      setPanel(p.id);
                      setMobileNavOpen(false);
                    }}
                  >
                    <Icon size={16} /> {p.name}
                  </button>
                );
              })}
            </div>
          )}
        </main>

        <RightSidebar />
      </div>
      <BottomBar />

      <EventModal />
      <GameOverModal />
      <SaveModal />
      <TutorialModal />
      <Toast />
    </div>
  );
}
