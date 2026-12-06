// My drills: make your own drills by tapping notes, typing degrees or note
// names, or importing a melody from a MIDI file.

import { h, append, button, listOf, row, segmented, slider, control, confirmDialog } from './ui.js';
import { Keyboard } from './keyboard.js';
import { Scheduler } from './audio.js';
import { drillFromDegrees, drillFromNotes, createRun } from './drills.js';
import { parseMidi, extractMelody, melodyToDrill } from './midi.js';
import { addCustomDrill, removeCustomDrill, checkAchievements } from './store.js';
import { parseNote, parseDegrees, noteName } from './music.js';
import { patternText, contour } from './screen-train.js';

const LENGTHS = [{ value: 0.5, label: 'Half beat' }, { value: 1, label: 'One beat' }, { value: 2, label: 'Two beats' }];

function listView(el, ctx) {
  const drills = ctx.store.state.customDrills;
  append(el,
    h('h1', { class: 'large-title' }, 'My drills'),
    h('p', { class: 'lede' }, 'Turn any melody into a drill. It moves through your range and is scored like the built-in drills.'),
    button('New drill', () => ctx.navigate('/tools/my-drills/new'), { block: true, icon: 'plus', testid: 'md-new' }),
    h('h2', { class: 'section-title' }, 'Your drills'),
    drills.length
      ? listOf(drills.map((d) => h('a', { class: 'row drill-row', href: `#/tools/my-drills/${encodeURIComponent(d.id)}`, testid: 'md-item' },
        contour(d),
        h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, d.name), h('span', { class: 'row-sub', style: { display: 'block' } }, patternText(d))),
        h('span', { class: 'row-end' }, 'Edit'))))
      : h('p', { class: 'muted' }, 'No drills yet. Make one from notes you tap, notes you type, or a MIDI file.'),
  );
}

// Typed text: note names ("C4 E4 G4") or scale degrees ("1 3 5").
export function parseTyped(text) {
  const tokens = String(text).split(/[\s,]+/).filter(Boolean);
  if (tokens.length < 2) return { error: 'Enter at least two notes.' };
  if (tokens.some((t) => /[a-gA-G]/.test(t))) {
    const notes = tokens.map(parseNote);
    if (notes.includes(null)) return { error: 'Use note names with an octave, like C4 E4 G4.' };
    return { kind: 'notes', notes };
  }
  const semis = parseDegrees(text);
  if (!semis) return { error: 'Use scale degrees from 1 to 15, like 1 3 5 8, or note names like C4 E4 G4.' };
  return { kind: 'degrees', count: semis.length };
}

function editor(el, id, ctx) {
  const { store, engine } = ctx;
  const settings = store.state.settings;
  const profile = store.state.profile ?? { low: 45, high: 62 };
  const nameOf = (m) => noteName(m, { naming: settings.naming, accidentals: settings.accidentals });
  const existing = id === 'new' ? null : store.state.customDrills.find((d) => d.id === id);
  if (id !== 'new' && !existing) {
    append(el, h('h1', { class: 'large-title' }, 'Drill not found'), button('Back', () => ctx.navigate('/tools/my-drills')));
    return undefined;
  }
  const srcType = existing && existing.source ? existing.source.type : null;
  let mode = srcType === 'degrees' ? 'type' : srcType === 'midi' ? 'midi' : 'tap';
  let bpm = existing ? existing.bpm : 96;
  let length = 1;
  let tapNotes = [];
  if (existing && mode === 'tap') {
    const base = existing.baseMidi ?? 60;
    tapNotes = existing.steps.filter((s) => !s.rest).map((s) => ({ midi: base + s.s, beats: s.b }));
  }
  let typed = srcType === 'degrees' ? existing.source.text : '';
  let midiFile = null;
  let midiTrack = 0;
  let midiDrill = null;

  const nameInput = h('input', { class: 'text-input', testid: 'md-name', placeholder: 'Name your drill', value: existing ? existing.name : '', 'aria-label': 'Drill name' });
  const panel = h('div', { class: 'md-panel' });
  const status = h('div', { class: 'md-status' });
  const bpmSlider = slider({ label: 'Tempo', min: 40, max: 200, step: 2, value: bpm, format: (v) => `${v} BPM`, onChange: (v) => { bpm = v; }, onInput: (v) => { bpm = v; } });

  const setError = (message) => {
    status.replaceChildren(message ? h('p', { class: 'md-error', testid: 'md-error', role: 'alert' }, message) : '');
  };
  const setInfo = (message) => status.replaceChildren(h('p', { class: 'muted small' }, message));

  // ---------- Tap ----------
  function tapPanel() {
    const chips = h('div', { class: 'note-chips', 'aria-live': 'polite' });
    const renderChips = () => {
      chips.replaceChildren(...(tapNotes.length
        ? tapNotes.map((n) => h('span', { class: 'note-chip' }, `${nameOf(n.midi)}${n.beats === 1 ? '' : n.beats === 0.5 ? ' ½' : ' ×2'}`))
        : [h('span', { class: 'muted small' }, 'Tap keys to add notes.')]));
    };
    const kbWrap = h('div');
    new Keyboard(kbWrap, {
      low: 43, high: 79, nameOf, range: profile,
      onActivate: () => engine.start().catch(() => {}),
      onPress: (m) => {
        engine.start().catch(() => {});
        engine.playNote(m, { dur: 0.5 });
        tapNotes.push({ midi: m, beats: length });
        renderChips();
      },
    }).scrollTo(Math.round((profile.low + profile.high) / 2));
    renderChips();
    panel.replaceChildren(
      control('Note length', segmented(LENGTHS, length, (v) => { length = Number(v); }, { label: 'Note length' })),
      kbWrap,
      chips,
      h('div', { class: 'btn-row' },
        button('Undo', () => { tapNotes.pop(); renderChips(); }, { variant: 'secondary' }),
        button('Clear', () => { tapNotes = []; renderChips(); }, { variant: 'secondary' })),
    );
    setError(null);
  }

  // ---------- Type ----------
  function typePanel() {
    const area = h('textarea', { class: 'text-input', testid: 'md-text', placeholder: '1 3 5 8 5 3 1   or   C4 E4 G4 C5', 'aria-label': 'Notes', rows: 3 });
    area.value = typed;
    const check = () => {
      typed = area.value;
      if (!typed.trim()) {
        setInfo('Type scale degrees (1 is the key note, 8 is an octave up; ♭3 or b3 for a minor third) or note names.');
        return;
      }
      const r = parseTyped(typed);
      if (r.error) setError(r.error);
      else setInfo(`${r.kind === 'degrees' ? r.count : r.notes.length} notes.`);
    };
    area.addEventListener('input', check);
    panel.replaceChildren(area);
    check();
  }

  // ---------- MIDI ----------
  function midiPanel() {
    const fileInput = h('input', { type: 'file', accept: '.mid,.midi,audio/midi,audio/x-midi', testid: 'md-file', class: 'visually-hidden', id: 'md-file' });
    const trackBox = h('div');
    const useTrack = () => {
      const t = midiFile.tracks[midiTrack];
      const melody = extractMelody(t, midiFile.ticksPerBeat);
      midiDrill = melodyToDrill(t.name || 'Imported melody', melody, midiFile.bpm);
      bpm = Math.round(midiFile.bpm);
      const input = bpmSlider.querySelector('input');
      input.value = String(bpm);
      input.dispatchEvent(new Event('input'));
      setInfo(`${melody.notes.length} notes at ${bpm} BPM.${melody.truncated ? ' Only the first 64 notes are used.' : ''}`);
    };
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (!file) return;
      midiDrill = null;
      trackBox.replaceChildren();
      try {
        const parsed = parseMidi(await file.arrayBuffer());
        const withNotes = parsed.tracks.map((t, i) => ({ t, i })).filter((x) => x.t.notes.length);
        if (!withNotes.length) throw new Error('empty');
        midiFile = parsed;
        midiTrack = withNotes[0].i;
        const select = h('select', { class: 'picker', testid: 'md-track', 'aria-label': 'Track' },
          withNotes.map(({ t, i }) => h('option', { value: String(i) }, `${t.name || `Track ${i + 1}`} (${t.notes.length} note${t.notes.length === 1 ? '' : 's'})`)));
        select.addEventListener('change', () => { midiTrack = Number(select.value); useTrack(); });
        trackBox.replaceChildren(control('Track to sing', select, 'Chords are reduced to their top note.'));
        useTrack();
      } catch (e) {
        midiFile = null;
        setError(e.message === 'empty' ? 'That MIDI file has no notes in it.' : "That file couldn't be read as a MIDI file.");
      }
    });
    panel.replaceChildren(
      h('p', { class: 'muted small' }, srcType === 'midi' && !midiDrill ? 'This drill came from a MIDI file. Choose another file to replace its notes.' : 'Pick a .mid file from Files. You choose which track to sing.'),
      h('label', { class: 'btn btn-secondary btn-block', for: 'md-file' }, 'Choose a MIDI file'),
      fileInput,
      trackBox,
    );
    setError(null);
  }

  const panels = { tap: tapPanel, type: typePanel, midi: midiPanel };
  const tabs = segmented([
    { value: 'tap', label: 'Tap', testid: 'md-tab-tap' },
    { value: 'type', label: 'Type', testid: 'md-tab-type' },
    { value: 'midi', label: 'MIDI file', testid: 'md-tab-midi' },
  ], mode, (v) => { mode = v; panels[v](); }, { label: 'How to enter notes' });

  // ---------- Build, preview, save ----------
  function build() {
    const name = nameInput.value.trim();
    const drillId = existing ? existing.id : undefined;
    if (mode === 'tap') {
      if (tapNotes.length < 2) return { error: 'Add at least two notes.' };
      const notes = tapNotes.map((n, i) => ({ ...n, beats: i === tapNotes.length - 1 ? Math.max(n.beats, 1) : n.beats }));
      return { drill: drillFromNotes(name || 'My drill', notes, { bpm, id: drillId, source: { type: 'notes' } }) };
    }
    if (mode === 'type') {
      const r = parseTyped(typed);
      if (r.error) return r;
      if (r.kind === 'degrees') return { drill: drillFromDegrees(name || 'My drill', typed.trim(), { bpm, id: drillId }) };
      const notes = r.notes.map((midi, i) => ({ midi, beats: i === r.notes.length - 1 ? 2 : 1 }));
      return { drill: drillFromNotes(name || 'My drill', notes, { bpm, id: drillId, source: { type: 'notes' } }) };
    }
    if (midiDrill) return { drill: { ...midiDrill, id: drillId ?? midiDrill.id, name: name || midiDrill.name, bpm } };
    if (existing && srcType === 'midi') return { drill: { ...existing, name: name || existing.name, bpm } };
    return { error: 'Choose a MIDI file first.' };
  }

  const scheduler = new Scheduler(engine);
  const preview = () => {
    const r = build();
    if (r.error) return setError(r.error);
    engine.start().catch(() => {});
    scheduler.clear();
    const seg = createRun(r.drill, { level: 'easy', low: profile.low, high: profile.high, bpm, metronome: false, maxKeys: 1, direction: 'up' }).next();
    scheduler.add(seg.sounds.filter((s) => s.kind !== 'click'), engine.now() + 0.1);
  };

  const save = () => {
    const r = build();
    if (r.error) return setError(r.error);
    let earned = [];
    store.update((s) => {
      addCustomDrill(s, r.drill);
      earned = checkAchievements(s);
    });
    ctx.toast(earned.length ? 'Drill saved. Achievement: Composer' : 'Drill saved. Find it in Train under My drills.');
    ctx.navigate('/tools/my-drills');
    return undefined;
  };

  append(el,
    h('h1', { class: 'large-title' }, existing ? 'Edit drill' : 'New drill'),
    listOf(control('Name', nameInput), bpmSlider),
    h('h2', { class: 'section-title' }, 'Notes'),
    h('div', { class: 'stack' }, tabs, panel, status),
    h('div', { class: 'stack', style: { marginTop: '22px' } },
      button('Preview', preview, { block: true, variant: 'secondary', icon: 'play', testid: 'md-preview' }),
      button('Save drill', save, { block: true, testid: 'md-save' }),
      existing ? button('Delete drill', async () => {
        if (!(await confirmDialog(`"${existing.name}" will be removed, along with its place in Train.`, { title: 'Delete this drill?', confirmLabel: 'Delete', danger: true }))) return;
        store.update((s) => removeCustomDrill(s, existing.id));
        ctx.navigate('/tools/my-drills', { replace: true });
      }, { block: true, variant: 'danger', testid: 'md-delete' }) : null),
  );
  panels[mode]();
  return () => scheduler.clear();
}

export function mount(el, params, ctx) {
  if (params.id) return editor(el, params.id, ctx);
  return listView(el, ctx);
}
