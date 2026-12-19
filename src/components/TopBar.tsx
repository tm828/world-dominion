import { useEffect } from 'react';
import { BookOpen, FastForward, FolderOpen, Menu, Pause, Play, Save } from 'lucide-react';
import { useApp } from '../store';
import { dateFromDay } from '../sim/core';
import { budgetBalancePct, fmtMoney, fmtPop, fmtSigned, playerCountry, treasuryClass } from '../sim/selectors';
import { Flag } from './ui';

const SPEEDS = [1, 2, 5, 10];

export default function TopBar() {
  const game = useApp((s) => s.game);
  const togglePause = useApp((s) => s.togglePause);
  const setSpeed = useApp((s) => s.setSpeed);
  const setModal = useApp((s) => s.setModal);
  const returnToMenu = useApp((s) => s.returnToMenu);
  const savedFlash = useApp((s) => s.savedFlash);
  const sound = useApp((s) => s.sound);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const st = useApp.getState();
      if (st.screen !== 'game' || !st.game) return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePause();
      } else if (e.key >= '1' && e.key <= '4') {
        const sp = SPEEDS[Number(e.key) - 1];
        if (sp) {
          setSpeed(sp);
          if (st.game.meta.paused) useApp.getState().setPaused(false);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePause, setSpeed]);

  if (!game) return null;
  const c = playerCountry(game);
  if (!c) return null;
  const date = dateFromDay(game.meta.day);
  const balPct = budgetBalancePct(c);
  const paused = game.meta.paused;

  return (
    <header className="topbar">
      <div className="topbar-identity">
        <button
          type="button"
          className="icon-btn topbar-menu"
          onClick={() => {
            sound('click');
            returnToMenu();
          }}
          title="Main menu"
          aria-label="Main menu"
        >
          <Menu size={18} />
        </button>
        <Flag country={c} size="md" />
        <div className="topbar-country">
          <strong>{c.name}</strong>
          <span>
            {c.leaderTitle} · {date.labelLong}
          </span>
        </div>
        <span className="topbar-day">DAY {game.meta.day}</span>
      </div>

      <div className="topbar-metrics">
        <div className="top-metric" title="National treasury (millions of USD)">
          <span>Treasury</span>
          <strong className={`mono tone-text-${treasuryClass(c.treasury)}`}>{fmtMoney(c.treasury)}</strong>
          <em className={balPct >= 0 ? 'pos' : 'neg'}>
            {fmtSigned(balPct, 2)}% GDP
          </em>
        </div>
        <div className="top-metric" title="Annual gross domestic product">
          <span>GDP</span>
          <strong className="mono">{fmtMoney(c.gdp)}</strong>
          <em className={c.gdpGrowth >= 0 ? 'pos' : 'neg'}>{fmtSigned(c.gdpGrowth, 1)}%</em>
        </div>
        <div className="top-metric" title="Population">
          <span>Population</span>
          <strong className="mono">{fmtPop(c.population)}</strong>
          <em>{c.unemployment.toFixed(1)}% unemp.</em>
        </div>
        <div className="top-metric" title="Political stability">
          <span>Stability</span>
          <strong className="mono">{Math.round(c.stability)}</strong>
          <em className={c.stability >= 55 ? 'pos' : 'neg'}>{c.stability >= 65 ? 'Solid' : c.stability >= 45 ? 'Fair' : 'Fragile'}</em>
        </div>
        <div className="top-metric" title="Government approval">
          <span>Approval</span>
          <strong className="mono">{Math.round(c.approval)}%</strong>
          <em className={c.approval >= 50 ? 'pos' : 'neg'}>{c.approval >= 55 ? 'Popular' : c.approval >= 40 ? 'Mixed' : 'Unpopular'}</em>
        </div>
      </div>

      <div className="topbar-controls">
        <div className="speed-group" role="group" aria-label="Time controls">
          <button type="button" className={`speed-btn ${paused ? 'active' : ''}`} onClick={togglePause} title={paused ? 'Resume (Space)' : 'Pause (Space)'} aria-label={paused ? 'Resume' : 'Pause'}>
            {paused ? <Play size={15} /> : <Pause size={15} />}
          </button>
          {SPEEDS.map((sp) => (
            <button
              key={sp}
              type="button"
              className={`speed-btn ${!paused && game.meta.speed === sp ? 'active' : ''}`}
              onClick={() => {
                setSpeed(sp);
                if (paused) useApp.getState().setPaused(false);
              }}
              title={`${sp}× speed (${sp} day${sp > 1 ? 's' : ''}/sec)`}
            >
              {sp}×
            </button>
          ))}
        </div>
        <span className={`clock-state ${paused ? 'paused' : 'running'}`}>
          {paused ? 'PAUSED' : (
            <>
              <FastForward size={12} /> RUNNING
            </>
          )}
        </span>
        <button type="button" className="top-action" onClick={() => setModal('save')} title="Save / load game">
          <Save size={15} /> <span>Save</span>
          {savedFlash > 0 && Date.now() - savedFlash < 2500 && <i className="saved-dot" />}
        </button>
        <button type="button" className="top-action" onClick={() => setModal('tutorial')} title="How to play">
          <BookOpen size={15} /> <span>Help</span>
        </button>
        <button type="button" className="top-action" onClick={() => useApp.getState().setScreen('load')} title="Load game">
          <FolderOpen size={15} /> <span>Load</span>
        </button>
      </div>
    </header>
  );
}
