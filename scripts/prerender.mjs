// Writes the sections the Sitio web publishes (data/site.json) into index.html,
// so the content is in the HTML itself and does not depend on JavaScript.
// Run: node scripts/prerender.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataPath = path.join(root, 'data', 'site.json');
const pagePath = path.join(root, 'index.html');

const CANONICAL = 'https://sourcequarter.github.io/hevrom-fitness-site/';
const DEFAULT_ORDER = ['servicios', 'enfoque', 'planes', 'horarios'];
const DIAS = [null, ['Lunes', 'Lun'], ['Martes', 'Mar'], ['Miércoles', 'Mié'], ['Jueves', 'Jue'], ['Viernes', 'Vie'], ['Sábado', 'Sáb'], ['Domingo', 'Dom']];

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const addMinutes = (hhmm, min) => {
  const t = parseInt(hhmm.slice(0, 2), 10) * 60 + parseInt(hhmm.slice(3, 5), 10) + min;
  return String(Math.floor(t / 60) % 24).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
};

const hora = (hhmm) => {
  const h = parseInt(hhmm.slice(0, 2), 10);
  return (h % 12 || 12) + ':' + hhmm.slice(3, 5) + ' ' + (h < 12 ? 'am' : 'pm');
};

// Same order rule as the page script: the order of the data, then any section it lacks.
function orderOf(sections) {
  const byKind = { serviceCards: 'servicios', plans: 'planes', schedule: 'horarios' };
  const order = [];
  let seenApproach = false;
  for (const x of sections) {
    let id = byKind[x.kind];
    if (x.kind === 'featureRows' && !seenApproach) { seenApproach = true; id = 'enfoque'; }
    if (id && !order.includes(id)) order.push(id);
  }
  for (const id of DEFAULT_ORDER) if (!order.includes(id)) order.push(id);
  return order;
}

function renderServicios(sec) {
  if (!sec || !sec.collection) return '';
  const cards = sec.collection.entries.map((e) => `    <a href="servicios/${esc(slug(e.title))}/" class="cell" style="display:flex;flex-direction:column;justify-content:flex-end;min-height:320px;padding:28px;text-decoration:none;color:var(--w);border:2px solid var(--line);background-size:cover;background-position:center;background-image:linear-gradient(var(--overlay),var(--overlay-strong)),url('${esc(e.image)}');">
      <h3 class="display" style="color:var(--g);font-size:22px;font-weight:400;margin:0 0 10px">${esc(e.title)}</h3>
      <p style="margin:0;color:var(--text-2);font-size:15px;line-height:1.5">${esc(e.text)}</p>
      <span style="margin-top:16px;color:var(--g);font-family:'Bungee',sans-serif;font-size:13px">Ver detalles →</span>
    </a>`).join('\n');
  return `<section id="servicios">
  <h2 class="display" id="servicios-titulo">${esc(sec.title)}</h2>
  <div id="servicios-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:20px">
${cards}
  </div>
</section>`;
}

function renderEnfoque(sec) {
  if (!sec || !sec.collection) return '';
  const textOnly = sec.format === 'text';
  const rows = sec.collection.entries.map((e) => {
    const img = textOnly ? '' : `\n      <img class="enfoque-img" src="${esc(e.image)}" alt="${esc(e.title)}">`;
    const style = textOnly ? ' style="grid-template-columns:1fr"' : '';
    return `    <div class="enfoque"${style}>${img}
      <div>
        <h3 class="display" style="font-size:22px;font-weight:400;color:var(--g);margin:0 0 12px">${esc(e.title)}</h3>
        <p style="color:var(--text-2);font-size:17px;line-height:1.6;margin:0">${esc(e.text)}</p>
      </div>
    </div>`;
  }).join('\n');
  return `<section id="enfoque">
  <h2 class="display" id="enfoque-titulo">${esc(sec.title)}</h2>
  <div id="enfoque-filas">
${rows}
  </div>
</section>`;
}

function renderPlanes(sec) {
  if (!sec) return '';
  const cards = (sec.plans || []).map((p) => `    <div class="plan">
      <h3>${esc(p.name)}</h3>
      <div class="price">${esc(p.price)}<small> ${esc(p.length)}</small></div>
    </div>`).join('\n');
  return `<section id="planes">
  <h2 class="display" id="planes-titulo">${esc(sec.title)}</h2>
  <div class="plans" id="planes-lista">
${cards}
  </div>
  <p style="color:var(--text-3);font-size:15px;margin:28px 0 0">Matrícula: ₡15.000 (100% gratis en noviembre, diciembre y enero). Tu primera clase de prueba es gratis.</p>
</section>`;
}

function renderHorarios(sec) {
  if (!sec) return '';
  const slots = sec.schedule || [];
  const starts = [...new Set(slots.map((x) => x.start))].sort();
  const dayOf = (x) => (x.weekday === 0 ? 7 : x.weekday);
  const usados = [...new Set(slots.map(dayOf))].sort((a, b) => a - b);
  const head = `    <tr><th>Horario</th>${usados.map((d) => `<th><span class="d-long">${DIAS[d][0]}</span><span class="d-short">${DIAS[d][1]}</span></th>`).join('')}</tr>`;
  const rows = starts.map((inicio) => {
    const ref = slots.find((x) => x.start === inicio);
    const fin = ref ? addMinutes(inicio, ref.durationMin) : inicio;
    const cells = usados.map((d) => {
      const hay = slots.some((x) => x.start === inicio && dayOf(x) === d);
      return `<td>${hay ? '\u2713' : 'No hay clase'}</td>`;
    }).join('');
    return `    <tr><td>${esc(hora(inicio))} a ${esc(hora(fin))}</td>${cells}</tr>`;
  }).join('\n');
  return `<section id="horarios">
  <h2 class="display" id="horarios-titulo">${esc(sec.title)}</h2>
  <p style="color:var(--text-3);font-size:15px;margin:-16px 0 24px">Clases grupales de 60 minutos. El estudio permanece cerrado fuera de los horarios de clase.</p>
  <div style="overflow-x:auto"><table id="horarios-tabla">
${head}
${rows}
  </table></div>
</section>`;
}

// Structured data from the same published content: the business, its plans and its services.
function jsonLd(sections) {
  const plans = sections.find((x) => x.kind === 'plans');
  const services = sections.find((x) => x.kind === 'serviceCards');
  const offers = (plans?.plans || []).map((p) => {
    const digits = String(p.price ?? '').replace(/\D/g, '');
    const offer = { '@type': 'Offer', name: String(p.name ?? '').trim(), priceCurrency: 'CRC' };
    if (digits) offer.price = digits;
    return offer;
  });
  const items = (services?.collection?.entries || []).map((e) => ({ '@type': 'Offer', name: e.title, description: e.text || undefined }));
  const graph = {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name: 'Hevrom Fitness Studio',
    url: CANONICAL,
    address: { '@type': 'PostalAddress', streetAddress: 'Plaza Montenegro (100 m oeste del Estadio Alejandro Morera Soto)', addressLocality: 'Alajuela', addressCountry: 'CR' },
  };
  if (offers.length) graph.hasOfferCatalog = { '@type': 'OfferCatalog', name: plans.title, itemListElement: offers };
  if (items.length) graph.makesOffer = items;
  return JSON.stringify(graph, null, 2).replace(/</g, '\\u003c');
}

const data = JSON.parse(await readFile(dataPath, 'utf8'));
const sections = data.sections || [];
const renderers = { servicios: renderServicios, enfoque: renderEnfoque, planes: renderPlanes, horarios: renderHorarios };
const pieces = {};
const dataFor = {
  servicios: sections.find((x) => x.kind === 'serviceCards'),
  enfoque: sections.find((x) => x.kind === 'featureRows'),
  planes: sections.find((x) => x.kind === 'plans'),
  horarios: sections.find((x) => x.kind === 'schedule'),
};
for (const id of DEFAULT_ORDER) pieces[id] = renderers[id](dataFor[id]);
const block = orderOf(sections).map((id) => pieces[id]).filter(Boolean).join('\n\n');

let html = await readFile(pagePath, 'utf8');
const body = /<!-- prerender:start -->[\s\S]*?<!-- prerender:end -->/;
const head = /<!-- prerender:jsonld-start -->[\s\S]*?<!-- prerender:jsonld-end -->/;
if (!body.test(html) || !head.test(html)) throw new Error('prerender markers missing from index.html');
html = html.replace(body, () => `<!-- prerender:start -->\n${block}\n<!-- prerender:end -->`);
html = html.replace(head, () => `<!-- prerender:jsonld-start -->\n<script type="application/ld+json">\n${jsonLd(sections)}\n</script>\n<!-- prerender:jsonld-end -->`);
await writeFile(pagePath, html, 'utf8');
console.log('index.html updated from data/site.json; sections:', orderOf(sections).join(', '));
