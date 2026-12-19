import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Download, FolderOpen, Home, Play, Save, Trash2 } from 'lucide-react';
import { useApp } from '../store';
import { getPendingPlayerEvent } from '../sim/events';
import { dateFromDay } from '../sim/core';
import { EVENT_CATEGORY_LABELS } from '../sim/constants';
import { fmtMoney, fmtPop } from '../sim/selectors';
import { DIFFICULTIES, SCENARIOS } from '../sim/constants';
import { exportSaveJson, type SaveSummary } from '../db/persistence';
import { Flag, Modal } from './ui';
import { TutorialContent } from './MiscScreens';
import { playerCountry } from '../sim/selectors';

// ---------------------------------------------------------------------------
// Cabinet event / diplomatic proposal modal
// ---------------------------------------------------------------------------
export function EventModal() {
  const game = useApp((s) => s.game);
  const resolveEvent = useApp((s) => s.resolveEvent);
  if (!game) return null;
  const ev = getPendingPlayerEvent(game);
  if (!ev) return null;
  const pid = game.meta.playerCountryId;
  const proposal = ev.proposalId ? game.proposals[ev.proposalId] : null;
  const fromCountry = proposal ? game.countries[proposal.fromId] : null;
  const catLabel = (EVENT_CATEGORY_LABELS as Record<string, string>)[ev.category] ?? ev.category;

  return (
    <Modal
      title={ev.title}
      kicker={
        <span className="modal-kicker-row">
          <span>{ev.proposalId ? 'DIPLOMATIC PROPOSAL' : 'CABINET DECISION REQUIRED'}</span>
          <span>·</span>
          <span>{catLabel}</span>
          <span>·</span>
          <span>{dateFromDay(ev.day).labelLong}</span>
        </span>
      }
      dismissable={false}
      size="md"
      footer={
        <div className="event-pause-note">
          <Clock size={13} /> The clock is paused until your government decides.
        </div>
      }
    >
      {fromCountry && (
        <div className="event-from">
          <Flag country={fromCountry} size="md" />
          <div>
            <strong>{fromCountry.name}</strong>
            <span>formal communication to your government</span>
          </div>
        </div>
      )}
      <p className={`event-desc sev-${ev.severity}`}>{ev.description}</p>
      {proposal?.payload?.terms && (
        <div className="event-terms">
          <h4>Proposed settlement</h4>
          <ul>
            <li>{proposal.payload.terms.whitePeace ? 'White peace — no territorial changes.' : `${proposal.payload.terms.transfers.length} province transfer(s)`}</li>
            {proposal.payload.terms.reparations.map((r, i) => (
              <li key={i}>
                Reparations: {game.countries[r.fromCountryId]?.name ?? r.fromCountryId} pays {fmtMoney(r.amount)} to {game.countries[r.toCountryId]?.name ?? r.toCountryId}
              </li>
            ))}
            {proposal.payload.terms.demilitarise.length > 0 && (
              <li>Demilitarisation: {proposal.payload.terms.demilitarise.map((id) => game.countries[id]?.name ?? id).join(', ')}</li>
            )}
            {proposal.payload.terms.capitulation && <li>Total capitulation terms</li>}
          </ul>
        </div>
      )}
      <div className="event-choices">
        {(ev.choices ?? []).map((ch, i) => (
          <button
            key={i}
            type="button"
            className={`event-choice ${i === 0 && ev.proposalId ? 'primary' : ''}`}
            onClick={() => resolveEvent(ev.id, i)}
          >
            <strong>{ch.label}</strong>
            {ch.description && <span>{ch.description}</span>}
            {ch.effects && <em>{ch.effects}</em>}
          </button>
        ))}
        {(!ev.choices || ev.choices.length === 0) && (
          <button type="button" className="event-choice primary" onClick={() => resolveEvent(ev.id, 0)}>
            <strong>Acknowledge</strong>
          </button>
        )}
      </div>
      {pid && <span className="sr-only">{game.countries[pid]?.name} decision</span>}
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Game over
// ---------------------------------------------------------------------------
export function GameOverModal() {
  const game = useApp((s) => s.game);
  const returnToMenu = useApp((s) => s.returnToMenu);
  const setScreen = useApp((s) => s.setScreen);
  const setModal = useApp((s) => s.setModal);
  const [confirmNew, setConfirmNew] = useState(false);
  if (!game || !game.meta.gameOver) return null;
  const pc = playerCountry(game);
  return (
    <Modal
      title="Your government has fallen"
      kicker="CAMPAIGN OVER"
      dismissable={false}
      size="md"
      footer={
        <div className="modal-actions">
          <button type="button" className="btn" onClick={() => setModal('save')}>
            <FolderOpen size={15} /> Saves
          </button>
          <button type="button" className="btn" onClick={returnToMenu}>
            <Home size={15} /> Main menu
          </button>
          <button
            type="button"
            className={`btn ${confirmNew ? 'btn-danger' : 'btn-primary'}`}
            onClick={() => {
              if (!confirmNew) {
                setConfirmNew(true);
                return;
              }
              returnToMenu();
              setScreen('newgame');
            }}
          >
            <Play size={15} /> {confirmNew ? 'Confirm: new campaign' : 'New campaign'}
          </button>
        </div>
      }
    >
      <p className="event-desc sev-critical">
        {pc?.name ?? 'Your country'} has lost all of its territory. The {pc?.leaderTitle?.toLowerCase() ?? 'government'} has been dissolved after{' '}
        {game.meta.day} days in office.
      </p>
      <p className="muted small">
        Final position: {fmtPop(pc?.population ?? 0)} citizens, {fmtMoney(pc?.gdp ?? 0)} GDP, {game.meta.day} days simulated. You can load an earlier save
        from the save browser, or return to the main menu to begin a new campaign.
      </p>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Save / load modal
// ---------------------------------------------------------------------------
function SaveRow({ s, onLoad, onDelete }: { s: SaveSummary; onLoad: (id: string) => void; onDelete: (id: string) => void }) {
  const [confirm, setConfirm] = useState(false);
  const d = dateFromDay(s.day);
  return (
    <div className="save-row">
      <div className="save-row-main">
        <strong>
          {s.countryName} <span className="muted">· day {s.day}</span>
        </strong>
        <span className="muted small">
          {s.name} · {d.labelLong} · {DIFFICULTIES[s.difficulty as keyof typeof DIFFICULTIES]?.name ?? s.difficulty} · {SCENARIOS[s.scenarioId as keyof typeof SCENARIOS]?.name ?? s.scenarioId} · {new Date(s.updatedAt).toLocaleString()}
        </span>
      </div>
      <div className="save-row-actions">
        <button type="button" className="btn btn-xs btn-primary" onClick={() => onLoad(s.id)}>
          Load
        </button>
        <button
          type="button"
          className={`btn btn-xs ${confirm ? 'btn-danger' : 'btn-ghost'}`}
          onBlur={() => setConfirm(false)}
          onClick={() => {
            if (!confirm) {
              setConfirm(true);
              return;
            }
            onDelete(s.id);
            setConfirm(false);
          }}
        >
          <Trash2 size={12} /> {confirm ? 'Confirm' : ''}
        </button>
      </div>
    </div>
  );
}

export function SaveModal() {
  const modal = useApp((s) => s.modal);
  const game = useApp((s) => s.game);
  const saves = useApp((s) => s.saves);
  const refreshSaves = useApp((s) => s.refreshSaves);
  const saveNow = useApp((s) => s.saveNow);
  const loadSave = useApp((s) => s.loadSave);
  const deleteSaveById = useApp((s) => s.deleteSaveById);
  const setModal = useApp((s) => s.setModal);
  const showToast = useApp((s) => s.showToast);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadedInit, setLoadedInit] = useState(false);

  useEffect(() => {
    if (modal !== 'save' || !game) {
      setLoadedInit(false);
      return;
    }
    void refreshSaves();
    if (!loadedInit) {
      const pc = game.countries[game.meta.playerCountryId];
      setName(`${pc?.name ?? 'Game'} — day ${game.meta.day}`);
      setLoadedInit(true);
    }
  }, [modal, game, refreshSaves, loadedInit]);

  if (modal !== 'save' || !game) return null;

  const doSave = async () => {
    setBusy(true);
    const ok = await saveNow(name);
    setBusy(false);
    if (ok) useApp.setState({ modal: null });
  };

  const doLoad = async (id: string) => {
    if (busy) return;
    setBusy(true);
    const ok = await loadSave(id);
    setBusy(false);
    if (ok) {
      setModal(null);
      showToast('Save loaded.', true);
    }
  };

  const doExport = () => {
    void exportSaveJson(game).then((json) => {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `world-dominion-${game.meta.playerCountryId}-day${game.meta.day}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('Save exported as JSON.', true);
    });
  };

  return (
    <Modal title="Save & load" kicker="ARCHIVE" onClose={() => setModal(null)} size="lg">
      <div className="save-modal-grid">
        <section className="save-new">
          <h3>
            <Save size={15} /> Save this campaign
          </h3>
          <label className="field">
            <span>Save name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Describe this snapshot…" />
          </label>
          <div className="save-new-actions">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void doSave()}>
              <Save size={15} /> {busy ? 'Saving…' : 'Save snapshot'}
            </button>
            <button type="button" className="btn" onClick={doExport} title="Download the current game state as JSON">
              <Download size={15} /> Export JSON
            </button>
          </div>
          <p className="muted small">
            Saves are stored locally in SQLite (sql.js) persisted to IndexedDB in this browser. Autosave overwrites a single slot every 30 simulated days;
            manual snapshots stay separate.
          </p>
        </section>
        <section className="save-existing">
          <h3>Stored saves ({saves.length})</h3>
          <div className="save-rows">
            {saves.length === 0 ? (
              <p className="muted small">No stored saves yet.</p>
            ) : (
              saves.map((s) => <SaveRow key={s.id} s={s} onLoad={(id) => void doLoad(id)} onDelete={(id) => void deleteSaveById(id).then(() => refreshSaves())} />)
            )}
          </div>
        </section>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Tutorial modal
// ---------------------------------------------------------------------------
export function TutorialModal() {
  const modal = useApp((s) => s.modal);
  const setModal = useApp((s) => s.setModal);
  if (modal !== 'tutorial') return null;
  return (
    <Modal
      title="How to play"
      kicker="FIELD MANUAL"
      onClose={() => setModal(null)}
      size="lg"
      footer={
        <div className="modal-actions">
          <button type="button" className="btn btn-primary" onClick={() => setModal(null)}>
            <CheckCircle2 size={15} /> Got it
          </button>
        </div>
      }
    >
      <TutorialContent compact />
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Toast
// ---------------------------------------------------------------------------
export function Toast() {
  const toast = useApp((s) => s.toast);
  useEffect(() => {
    if (!toast) return;
    const id = toast.id;
    const t = window.setTimeout(() => {
      if (useApp.getState().toast?.id === id) useApp.setState({ toast: null });
    }, 3800);
    return () => window.clearTimeout(t);
  }, [toast]);
  if (!toast) return null;
  return (
    <div className={`toast ${toast.ok ? 'ok' : 'bad'}`} role="status" aria-live="polite">
      {toast.ok ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
      <span>{toast.text}</span>
      <button type="button" className="toast-close" onClick={() => useApp.setState({ toast: null })} aria-label="Dismiss">
        ×
      </button>
    </div>
  );
}
