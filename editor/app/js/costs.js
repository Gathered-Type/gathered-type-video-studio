// What a video has cost (videos/<slug>/costs.jsonl): the header pill and the breakdown dialog.
import { api } from './api.js';
import { h, icon, modal, money } from './ui.js';

const BASIS = {
  billed: ['Billed', 'ok', 'Reported by the provider: fal’s billable units × its price per unit, or OpenRouter’s charge'],
  'price list': ['Price list', 'blue', 'The provider’s flat price (Lyria: $0.08 a song) - Google doesn’t report a cost per request'],
  estimate: ['Estimate', 'warn', 'Worked out afterwards from the takes still on disk (made before costs were recorded) - a lower bound'],
  subscription: ['Subscription', '', 'Covered by your Claude plan; shown at what the same use would cost at API prices'],
};
const WHAT = { music: 'Music', effect: 'Sound effects', assistant: 'Assistant' };
const fmt = v => (v >= 1 ? `$${v.toFixed(2)}` : v >= 0.01 ? `$${v.toFixed(3)}` : v > 0 ? `$${v.toFixed(4)}` : '$0');

function describe(e) {
  const d = e.detail || {};
  if (e.what === 'music') return `${d.take ? `take ${d.take}` : d.file || ''}${d.roll > 1 ? ` · re-roll ${d.roll}` : ''}${d.rolls > 1 ? ` · ${d.rolls} rolls` : ''}${d.seconds ? ` · ${d.seconds} s` : ''}`;
  if (e.what === 'effect') return `${d.sound || ''}${d.units ? ` · ${(+d.units).toFixed(1)} s` : ''}`;
  if (e.what === 'assistant') return d.via || '';
  return '';
}
const shortModel = m => String(m || '').replace(/^fal-ai\//, '').replace(/\/text-to-audio$|\/sound-effects\/v2$/, (x) => (x.includes('sound') ? ' SFX v2' : '')).replace(/-preview$/, '');

export function costPill(E) {
  const b = h('button.pill', { title: 'What this video has cost', onclick: () => openCosts(E.slug) });
  const draw = () => {
    const c = E.status.cost;
    b.hidden = !c || (!c.total && !c.estimated);
    b.replaceChildren(icon('info'), c ? `${money(c.total)}${c.estimated ? ' est.' : ''}` : '');
  };
  E.on('status', draw);
  draw();
  return b;
}

export async function openCosts(slug) {
  const c = await api.get(`/api/videos/${slug}/costs`);
  const paid = c.entries.filter(e => e.basis !== 'subscription'), sub = c.entries.filter(e => e.basis === 'subscription');
  const card = (label, v, note) => h('div', { style: { flex: 1, minWidth: '110px', border: '1px solid var(--line)', borderRadius: '10px', padding: '10px 12px', background: 'var(--bg-2)' } },
    h('div.muted', { style: { fontSize: '12px' } }, label), h('div', { style: { fontSize: '20px', fontWeight: 700, marginTop: '2px' } }, v), note && h('div.muted', { style: { fontSize: '11px' } }, note));
  const rows = [...paid].sort((a, b) => (b.at > a.at ? 1 : b.at < a.at ? -1 : 0)).map(e => {
    const [bl, cls, tip] = BASIS[e.basis] || [e.basis, '', ''];
    return h('tr', h('td.num.muted', new Date(e.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })),
      h('td', WHAT[e.what] || e.what), h('td', shortModel(e.model), h('div.muted', { style: { fontSize: '11px' } }, describe(e))),
      h('td', h('span.chip' + (cls ? '.' + cls : ''), { title: tip }, bl)), h('td.num', { style: { textAlign: 'right' } }, fmt(+e.usd || 0)));
  });
  const body = h('div.stack', { style: { gap: '14px' } },
    h('div.row.wrap', { style: { gap: '10px' } },
      card('Spent on this video', money(c.total), c.estimated ? 'includes estimates' : c.billed ? `${money(c.billed)} billed, the rest at list prices` : null),
      ...Object.entries(c.byWhat).map(([k, v]) => card(WHAT[k] || k, money(v)))),
    paid.length ? h('div', { style: { maxHeight: '48vh', overflowY: 'auto', border: '1px solid var(--line)', borderRadius: '10px' } },
      h('table.t', h('tr', h('th', 'When'), h('th', 'What'), h('th', 'Model'), h('th', ''), h('th', { style: { textAlign: 'right' } }, 'Cost')), rows))
      : h('div.empty', 'Nothing paid for yet. Music takes, sound effects and OpenRouter replies are recorded here as they happen.'),
    sub.length ? h('div.callout', icon('info'), ' ', h('b', `Claude Code: ${sub.length} run${sub.length > 1 ? 's' : ''} covered by your Claude plan`),
      ` - the same use would cost about ${money(c.subscriptionApiUsd)} at API prices. Not counted above.`) : null,
    h('div.hint', 'Recorded in ', h('span.mono', `videos/${slug}/costs.jsonl`), ' as each call happens (tools/costs.py). Cached takes cost nothing and aren’t listed. Renders, checks and the article fetch are free.'));
  await modal({ title: 'Costs', body, wide: true, actions: [{ label: 'Done', primary: true, value: true }] });
}
