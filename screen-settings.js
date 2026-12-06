// Settings: your range, sound, training rules, display, backup and about.

import { h, segmented, toggle, slider, control, listOf, button, sheet, confirmDialog, toast } from './ui.js';
import { noteName, classifyVoice, SAFE_MIN, SAFE_MAX } from './music.js';
import { dayKey } from './store.js';

const GOALS = [5, 10, 15, 20, 30];

export function mount(el, params, ctx) {
  const { store } = ctx;
  const s = () => store.state.settings;
  const set = (key, value) => store.update((st) => { st.settings[key] = value; });
  const nameOpts = () => ({ naming: s().naming, accidentals: s().accidentals });

  const render = () => {
    el.replaceChildren();
    el.append(h('h1', { class: 'large-title' }, 'Settings'));
    el.append(voiceSection(), soundSection(), trainingSection(), displaySection(), dataSection(), aboutSection());
  };

  // ---------- Your voice ----------
  function voiceSection() {
    const profile = store.state.profile ?? { low: 45, high: 62 };
    const typeLine = h('div', { class: 'control-hint' });
    const describe = (low, high) => {
      typeLine.textContent = `Closest voice type: ${classifyVoice(low, high).type.name}. Exercises stay inside this range.`;
    };
    const picker = (value, testid, label) => {
      const sel = h('select', { class: 'picker', testid, 'aria-label': label });
      for (let m = SAFE_MIN; m <= SAFE_MAX; m++) sel.append(h('option', { value: String(m), selected: m === value }, noteName(m, nameOpts())));
      return sel;
    };
    const lowSel = picker(profile.low, 'range-low', 'Lowest note');
    const highSel = picker(profile.high, 'range-high', 'Highest note');
    const onChange = () => {
      const low = Number(lowSel.value);
      const high = Number(highSel.value);
      const current = store.state.profile ?? profile;
      if (high - low < 5) {
        toast('Leave at least five semitones between your lowest and highest notes.');
        lowSel.value = String(current.low);
        highSel.value = String(current.high);
        return;
      }
      store.update((st) => { st.profile = { low, high, source: 'manual', updated: new Date().toISOString() }; });
      describe(low, high);
    };
    lowSel.addEventListener('change', onChange);
    highSel.addEventListener('change', onChange);
    describe(profile.low, profile.high);
    return h('section', null,
      h('h2', { class: 'section-title' }, 'Your voice'),
      listOf(
        h('div', { class: 'control' },
          h('div', { class: 'control-head' }, h('span', { class: 'control-label' }, 'Your range')),
          h('div', { style: { display: 'flex', gap: '10px', alignItems: 'center' } }, lowSel, h('span', { class: 'muted' }, 'to'), highSel),
          typeLine),
        h('a', { class: 'row', href: '#/tools/range-test' },
          h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, 'Take the range test'),
            h('span', { class: 'row-sub', style: { display: 'block' } }, 'Measures your range and sets it for you'))),
      ));
  }

  // ---------- Sound ----------
  function soundSection() {
    return h('section', null,
      h('h2', { class: 'section-title' }, 'Sound and microphone'),
      listOf(
        toggle('I use headphones', s().headphones, (v) => set('headphones', v), {
          testid: 'setting-headphones',
          hint: 'Turn off when singing to the phone speaker. The app then filters the guide notes out of the microphone, which is a little less accurate.',
        }),
        control('Guide sound', segmented([
          { value: 'piano', label: 'Piano' }, { value: 'soft', label: 'Soft' }, { value: 'organ', label: 'Organ' },
        ], s().instrument, (v) => set('instrument', v), { testid: 'setting-instrument', label: 'Guide sound' })),
        slider({ label: 'Guide volume', min: 0, max: 1, step: 0.05, value: s().volume, format: (v) => `${Math.round(v * 100)}%`, onChange: (v) => set('volume', v), testid: 'setting-volume' }),
        slider({ label: 'Metronome volume', min: 0, max: 1, step: 0.05, value: s().clickVolume, format: (v) => `${Math.round(v * 100)}%`, onChange: (v) => set('clickVolume', v), testid: 'setting-click-volume' }),
        slider({
          label: 'Ignore sounds quieter than', min: -70, max: -30, step: 1, value: s().gateDb, format: (v) => `${v} dB`,
          onChange: (v) => set('gateDb', v), testid: 'setting-gate',
          hint: 'Raise this if the app reacts to background noise. Lower it if it misses quiet singing.',
        }),
        slider({
          label: 'Tuning (A4)', min: 415, max: 466, step: 1, value: s().a4, format: (v) => `${v} Hz`,
          onChange: (v) => set('a4', v), testid: 'setting-a4', hint: 'Standard pitch is 440 Hz.',
        }),
        slider({
          label: 'Timing offset', min: -300, max: 300, step: 10, value: s().latencyMs, format: (v) => `${v > 0 ? '+' : ''}${v} ms`,
          onChange: (v) => set('latencyMs', v), testid: 'setting-latency',
          hint: 'Bluetooth headphones add a delay. If drills mark you late when you are on the beat, move this to the right.',
        }),
      ));
  }

  // ---------- Training ----------
  function trainingSection() {
    return h('section', null,
      h('h2', { class: 'section-title' }, 'Training'),
      listOf(
        control('How close counts as in tune', segmented([
          { value: 'relaxed', label: '±50 ¢' }, { value: 'standard', label: '±35 ¢' }, { value: 'strict', label: '±20 ¢' },
        ], s().tolerance, (v) => set('tolerance', v), { testid: 'setting-tolerance', label: 'Tolerance' }),
        'Relaxed, standard or strict. A semitone is 100 cents (¢).'),
        toggle('Accept the right note in another octave', s().octaveFold, (v) => set('octaveFold', v), {
          testid: 'setting-octave', hint: 'Useful if the guide notes sit an octave away from your voice.',
        }),
        control('Daily practice goal', segmented(GOALS.map((m) => ({ value: m, label: `${m} min` })), s().dailyGoalMin,
          (v) => set('dailyGoalMin', Number(v)), { testid: 'setting-goal', label: 'Daily goal' })),
      ));
  }

  // ---------- Display ----------
  function displaySection() {
    return h('section', null,
      h('h2', { class: 'section-title' }, 'Display'),
      listOf(
        control('Note names', segmented([
          { value: 'letter', label: 'C D E' }, { value: 'solfege', label: 'Do Re Mi' },
        ], s().naming, (v) => { set('naming', v); render(); }, { testid: 'setting-naming', label: 'Note names' })),
        control('Black keys', segmented([
          { value: 'sharp', label: 'Sharps ♯' }, { value: 'flat', label: 'Flats ♭' },
        ], s().accidentals, (v) => { set('accidentals', v); render(); }, { testid: 'setting-accidentals', label: 'Black keys' })),
        control('Appearance', segmented([
          { value: 'system', label: 'Automatic' }, { value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' },
        ], s().theme, (v) => set('theme', v), { testid: 'setting-theme', label: 'Appearance' })),
        toggle('Keep the screen on while practicing', s().keepAwake, (v) => set('keepAwake', v), { testid: 'setting-awake' }),
      ));
  }

  // ---------- Data ----------
  async function exportBackup() {
    const name = `vocal-trainer-backup-${dayKey()}.json`;
    const blob = new Blob([store.exportData()], { type: 'application/json' });
    const file = typeof File === 'function' ? new File([blob], name, { type: 'application/json' }) : null;
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Vocal Trainer backup' });
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return;
      }
    }
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    toast('Backup saved');
  }

  function dataSection() {
    const input = h('input', { type: 'file', accept: 'application/json,.json', id: 'restore-file', class: 'visually-hidden', testid: 'import-input' });
    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      if (!file) return;
      const text = await file.text();
      input.value = '';
      const apply = (mode) => {
        const result = store.importData(text, mode);
        if (result.ok) {
          toast('Backup restored');
          render();
        } else {
          toast(result.error, { duration: 6000 });
        }
      };
      sheet({
        title: 'Restore backup',
        content: h('p', { class: 'muted' }, 'Merge keeps everything on this phone and adds what is in the backup. Replace swaps everything for the backup.'),
        actions: [
          { label: 'Merge', onClick: () => apply('merge'), testid: 'restore-merge' },
          { label: 'Replace', variant: 'primary', onClick: () => apply('replace'), testid: 'restore-replace' },
        ],
      });
    });
    const reset = async () => {
      const ok = await confirmDialog('This deletes your range, scores, practice history, custom drills and settings from this phone. Recordings stay in the recorder until you delete them there.', {
        title: 'Reset everything?', confirmLabel: 'Reset', danger: true,
      });
      if (!ok) return;
      store.reset();
      ctx.navigate('/welcome', { replace: true });
    };
    return h('section', null,
      h('h2', { class: 'section-title' }, 'Your data'),
      h('p', { class: 'muted small', style: { margin: '0 4px 12px' } }, 'Everything is stored on this phone only. Back it up to a file to move it to another device or keep it safe.'),
      h('div', { class: 'stack' },
        button('Back up to a file', exportBackup, { variant: 'secondary', block: true, testid: 'export-btn', icon: 'share' }),
        h('label', { class: 'btn btn-secondary btn-block', for: 'restore-file' }, 'Restore from a backup'),
        input,
        button('Reset everything', reset, { variant: 'danger', block: true, testid: 'reset-btn' })));
  }

  // ---------- About ----------
  function aboutSection() {
    return h('section', null,
      h('h2', { class: 'section-title' }, 'About'),
      h('p', { class: 'muted small', style: { margin: '0 4px' } },
        `Open Vocal Trainer ${ctx.version}. Free and open source under the MIT license. No account, no tracking, and your audio never leaves this device.`));
  }

  render();
}
