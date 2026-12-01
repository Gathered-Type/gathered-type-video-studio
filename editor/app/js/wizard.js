// An explicit guided launch follows the chosen task through the normal editor routes.
import { fill, h, icon } from './ui.js';

let guidedDestination;
export function openGuidedRoute(hash) {
  guidedDestination = hash;
  location.hash = hash;
}
export function takeGuidedRoute(hash) {
  const guided = guidedDestination === hash;
  guidedDestination = undefined;
  return guided;
}

let opened = false;
export function offerWizard() {
  try { return !opened && !sessionStorage.getItem('gladframe:wizard-seen'); }
  catch { return !opened; }
}

export function startWizard(host, { videos, opener, preference, newVideo, openBrand }) {
  if (host.querySelector('dialog[open]')) return;
  opened = true;
  try { sessionStorage.setItem('gladframe:wizard-seen', '1'); } catch {}
  const content = h('div.wizard-content');
  const heading = h('h2#wizard-heading', { tabindex: -1 });
  const close = () => dialog.close();
  const dialog = h('dialog.start-wizard', { 'aria-labelledby': 'wizard-heading', onclose: () => {
    dialog.remove();
    if (opener.isConnected && !document.querySelector('.overlay, dialog[open]')) opener.focus();
  } }, h('header.row', heading, h('span.spacer'), h('button.icon.ghost', { title: 'Close guide', 'aria-label': 'Close guide', onclick: close }, icon('x'))),
  content, h('footer', preference));
  const available = videos.filter(video => video.slug !== 'welcome');
  const paths = [
    { title: 'Add subtitles to a video', detail: 'Start with a recording of someone speaking.', icon: 'captions',
      steps: ['Choose a video from your computer.', 'Pick the spoken language and a caption style. Standard captions run on your computer for free.', 'Review the words and download the captioned video.'],
      action: 'Choose a video', run: () => openGuidedRoute('#/subtitles') },
    { title: 'Make a video from an article', detail: 'Turn a published article into a short video.', icon: 'edit',
      steps: ['Paste the web address of the article you want to use.', 'Review the article, then choose whether to build it with your assistant. AI and music services may charge your account.', 'Preview the result and export when you’re ready.'],
      action: 'Enter article address', run: newVideo },
    videos.some(video => video.slug === 'welcome') && { title: 'Try the sample video', detail: 'Learn the editor with a ready-made project.', icon: 'play',
      steps: ['Play the welcome video and select a scene.', 'Explore the editing controls, then see how to check and export your video. You can follow along without connecting an AI service.'],
      action: 'Open sample video', run: () => openGuidedRoute('#/v/welcome') },
    available.length > 0 && { title: 'Continue a saved video', detail: 'Return to a project in this workspace.', icon: 'film', videos: available,
      steps: ['Choose your project below.', 'Open it to review your progress and find the next editing step.'],
      action: 'Open project', run: slug => openGuidedRoute('#/v/' + encodeURIComponent(slug)) },
    { title: 'Set up my workspace', detail: 'Choose a studio name, logos, or connected services.', icon: 'settings',
      steps: ['Open Brand to set your studio name and logos.', 'For AI-assisted video creation, open Assistant to choose a service, then API keys to connect your account.'],
      action: 'Open workspace settings', run: openBrand },
  ].filter(Boolean);
  function choose(selected) {
    heading.textContent = 'What would you like to do?';
    fill(content, paths.map(path => h('button.wizard-choice', { type: 'button', onclick: () => show(path) },
      icon(path.icon), h('span', h('strong', path.title), h('small', path.detail)), icon('chevRight'))));
    if (selected) content.querySelectorAll('button')[paths.indexOf(selected)].focus();
  }
  function show(path) {
    heading.textContent = path.title;
    const picker = path.videos && h('select', path.videos.map(v => h('option', { value: v.slug }, v.title || v.slug)));
    fill(content, h('ol.wizard-steps', path.steps.map(step => h('li', step))),
      picker && h('label.field', 'Saved project', picker),
      h('div.row.wizard-actions', h('button', { onclick: () => choose(path) }, icon('back'), 'Back'),
        h('button.primary', { onclick: () => { close(); path.run(picker?.value); } }, path.action)));
    heading.focus();
  }
  choose();
  host.append(dialog);
  dialog.showModal();
  heading.focus();
}

// A small guide lives alongside the actual controls. Dismissing it leaves the task open.
export function stepGuide(steps, { start = 0, select } = {}) {
  let index = -1;
  const label = h('strong'), text = h('p'), counter = h('span.num');
  const back = h('button.sm', { onclick: () => move(index - 1) }, 'Back');
  const next = h('button.sm', { onclick: () => index === steps.length - 1 ? dismiss() : move(index + 1) });
  const box = h('aside.step-guide', { 'aria-label': 'Getting started guide', onkeydown: e => {
    if (e.key === ' ' && e.target.closest('button')) e.stopPropagation();
  } },
    h('div.row', counter, h('span.spacer'), h('button.icon.sm.ghost', { title: 'Close guide', 'aria-label': 'Close guide', onclick: dismiss }, icon('x'))),
    h('div', { 'aria-live': 'polite' }, label, text), select && h('div.row', back, next));
  function dismiss() {
    box.hidden = true;
    const work = box.parentElement?.querySelector('button:not(.step-guide button), input:not(.step-guide input), a[href]');
    work?.focus();
  }
  function update(i) {
    if (i === index) return;
    index = i;
    counter.textContent = `Getting started · ${i + 1} of ${steps.length}`;
    [label.textContent, text.textContent] = steps[i];
    back.disabled = i === 0;
    next.textContent = i === steps.length - 1 ? 'Finish guide' : 'Next';
  }
  function move(i) { update(i); select(i); }
  update(start);
  return { box, update };
}
