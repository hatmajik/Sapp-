// Tools tab: everything that isn't a drill.

import { h, listOf, row } from './ui.js';

const TOOLS = [
  { id: 'monitor', title: 'Pitch monitor', sub: 'See the note you are singing, live', icon: 'wave' },
  { id: 'piano', title: 'Piano', sub: 'Play reference notes and check them against your voice', icon: 'piano' },
  { id: 'range-test', title: 'Vocal range test', sub: 'Find your lowest and highest notes', icon: 'range' },
  { id: 'pitch-test', title: 'Pitch accuracy test', sub: 'Sing five short melodies and get a score', icon: 'target' },
  { id: 'sustain', title: 'Sustain training', sub: 'Hold one note as steadily as you can', icon: 'hold' },
  { id: 'recorder', title: 'Recorder', sub: 'Record yourself and see your pitch, range and vibrato', icon: 'record' },
  { id: 'my-drills', title: 'My drills', sub: 'Make drills from notes you type or a MIDI file', icon: 'pencil' },
];

export function mount(el) {
  el.append(
    h('h1', { class: 'large-title' }, 'Tools'),
    h('p', { class: 'lede' }, 'Headphones give the most accurate results.'),
    listOf(TOOLS.map((t) => row({ title: t.title, sub: t.sub, href: `#/tools/${t.id}`, iconName: t.icon, testid: `tool-${t.id}` }))),
  );
}
