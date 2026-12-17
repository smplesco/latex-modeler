// anywidget front end for latexmodeler.FigureWidget: an iframe of the LaTeX Modeler viewer (embed.html) that gets
// the page code by postMessage, and gets it again, keeping the camera, whenever Python changes `source`.
function render({ model, el }) {
  const f = document.createElement('iframe');
  const q = new URLSearchParams(Object.entries(model.get('options') || {}).map(([k, v]) => [k, String(v)]));
  f.src = model.get('viewer') + (q.size ? '?' + q : '');
  f.setAttribute('sandbox', 'allow-scripts allow-popups allow-popups-to-escape-sandbox allow-downloads');
  f.allow = 'fullscreen';
  Object.assign(f.style, { width: '100%', border: '0', borderRadius: '6px', display: 'block' });
  const size = () => { f.style.height = (model.get('height') || 480) + 'px'; };
  size();
  el.appendChild(f);
  const send = keepView => f.contentWindow?.postMessage({ type: 'lmdl:doc', name: model.get('name'), source: model.get('source'), keepView }, '*');
  const onMsg = e => {
    if (e.source !== f.contentWindow) return;
    if (e.data?.type === 'lmdl:waiting') send(false);
    else if (e.data?.type === 'lmdl:ready') { model.set('error', e.data.error || ''); model.save_changes(); }
  };
  window.addEventListener('message', onMsg);
  model.on('change:source', () => send(true));
  model.on('change:name', () => send(true));
  model.on('change:height', size);
  return () => window.removeEventListener('message', onMsg);
}
export default { render };
