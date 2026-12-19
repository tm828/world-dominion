import { useEffect, useState } from 'react';
import { ArrowRight, BookOpen, FolderOpen, Info, Play, Settings as SettingsIcon } from 'lucide-react';
import { useApp } from '../store';
import { listSaves } from '../db/persistence';
import { GAME_VERSION } from '../sim/constants';
import { hasWorld, getWorld } from '../sim/worldData';

export default function MainMenuScreen() {
  const setScreen = useApp((s) => s.setScreen);
  const refreshSaves = useApp((s) => s.refreshSaves);
  const loadSave = useApp((s) => s.loadSave);
  const saves = useApp((s) => s.saves);
  const sound = useApp((s) => s.sound);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void refreshSaves().then(() => {
      void listSaves().then((s) => {
        if (s.length > 0 && useApp.getState().saves.length === 0) useApp.setState({ saves: s });
      });
    });
  }, [refreshSaves]);

  const continueSave = saves[0] ?? null;

  const onContinue = async () => {
    if (!continueSave) return;
    setBusy(true);
    await loadSave(continueSave.id);
    setBusy(false);
  };

  const go = (screen: Parameters<typeof setScreen>[0]) => {
    sound('click');
    setScreen(screen);
  };

  return (
    <div className="menu-screen">
      <div className="menu-grid-bg" aria-hidden="true" />
      <div className="menu-aurora" aria-hidden="true" />
      <div className="menu-inner">
        <header className="menu-brand">
          <div className="menu-kicker">
            <span className="pulse-dot" /> GEOPOLITICAL COMMAND SYSTEM · {GAME_VERSION}.0
          </div>
          <h1 className="menu-title">
            WORLD <span>DOMINION</span>
          </h1>
          <p className="menu-tag">
            Take the helm of a modern state. Steer the economy, the cabinet and the world&apos;s balance of power — while your
            Department of War commands the guns.
          </p>
        </header>

        <nav className="menu-actions" aria-label="Main menu">
          <button type="button" className="menu-btn menu-btn-primary" onClick={onContinue} disabled={!continueSave || busy}>
            <Play size={18} />
            <span>
              <strong>{continueSave ? 'Continue' : 'Continue'}</strong>
              <em>
                {continueSave
                  ? `${continueSave.countryName} · day ${continueSave.day}${continueSave.autosave ? ' · autosave' : ''}`
                  : 'No saved game yet'}
              </em>
            </span>
            <ArrowRight size={18} className="menu-btn-arrow" />
          </button>
          <button type="button" className="menu-btn" onClick={() => go('newgame')}>
            <span className="menu-btn-icon">+</span>
            <span>
              <strong>New Game</strong>
              <em>Choose any nation, scenario and difficulty</em>
            </span>
            <ArrowRight size={18} className="menu-btn-arrow" />
          </button>
          <button type="button" className="menu-btn" onClick={() => go('load')}>
            <FolderOpen size={18} />
            <span>
              <strong>Load Game</strong>
              <em>{saves.length > 0 ? `${saves.length} saved game${saves.length === 1 ? '' : 's'}` : 'No saved games on this device'}</em>
            </span>
            <ArrowRight size={18} className="menu-btn-arrow" />
          </button>
          <button type="button" className="menu-btn" onClick={() => go('settings')}>
            <SettingsIcon size={18} />
            <span>
              <strong>Settings</strong>
              <em>Audio, autosave and display options</em>
            </span>
            <ArrowRight size={18} className="menu-btn-arrow" />
          </button>
          <div className="menu-row">
            <button type="button" className="menu-btn menu-btn-small" onClick={() => go('tutorial')}>
              <BookOpen size={16} />
              <span>
                <strong>Tutorial</strong>
                <em>How to play</em>
              </span>
            </button>
            <button type="button" className="menu-btn menu-btn-small" onClick={() => go('credits')}>
              <Info size={16} />
              <span>
                <strong>Credits &amp; Data</strong>
                <em>Sources and licences</em>
              </span>
            </button>
          </div>
        </nav>

        <aside className="menu-brief">
          <div className="menu-brief-head">
            <span className="pulse-dot teal" /> SITUATION BRIEF
          </div>
          <ul>
            <li>
              <strong>258</strong> countries · <strong>4,603</strong> provinces on a live vector map
            </li>
            <li>12 ministries, 10 resources, 30 technologies, 13 building types</li>
            <li>Your Department of War declares war, commands units and negotiates peace</li>
            <li>All games run locally in your browser — saves stay on this device</li>
          </ul>
          {saves.length > 0 && (
            <div className="menu-saves">
              <span>Most recent save</span>
              <strong>
                {continueSave?.countryName} · day {continueSave?.day}
              </strong>
              <em>{continueSave?.autosave ? `Autosave, ${new Date(continueSave.updatedAt).toLocaleString()}` : new Date(continueSave.updatedAt).toLocaleString()}</em>
            </div>
          )}
        </aside>
      </div>
      <footer className="menu-foot">
        <span>WORLD DOMINION v{GAME_VERSION}.0 · Prototype build</span>
        <span>
          Population &amp; GDP estimates from Natural Earth. Politics, militaries and resources are fictional scenario assumptions.
        </span>
        <span>{saves.some((s) => s.autosave) ? 'Autosave enabled' : 'Autosave off'}</span>
      </footer>
    </div>
  );
}
