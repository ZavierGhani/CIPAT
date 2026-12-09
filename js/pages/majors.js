(async function () {
  const $ = (id) => document.getElementById(id);
  const say = (t, k) => { $('msg').textContent = t; $('msg').className = 'msg ' + (k || ''); };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!db) return say('Supabase is not connected yet. Open js/config.js and paste your project URL and public key.', 'err');
  const session = await requireSession();
  if (!session) return;
  const profile = await getProfile();
  $('hello').textContent = 'Hi, ' + (profile && profile.name ? profile.name : 'player');
  $('out').onclick = signOut;

  const catalog = await (await fetch('../data/majors.json')).json();
  const byId = Object.fromEntries(catalog.playable.map((m) => [m.id, m]));
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  };

  // ---- icons (file names are case-sensitive on Cloudflare) ----
  const OBJ = '../assets/img/objects/';
  const ICON = { it: 'laptop.png', law: 'gavel.png', 'english-ed': 'book.png' };
  const SOON_ICON = { Medicine: 'Stethoscope.png', 'Mechanical Engineering': 'gear.png' };
  const LOCK = ['...####...', '..##..##..', '..##..##..', '..##..##..', '.########.', '.########.', '.###..###.', '.###..###.', '.########.', '.########.'];
  function pixelLock() {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 10 10');
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('aria-hidden', 'true');
    let d = '';
    LOCK.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '#') d += 'M' + x + ' ' + y + 'h1v1h-1z'; }));
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    p.setAttribute('fill', 'currentColor');
    svg.append(p);
    return svg;
  }
  function icon(file, size) {
    const i = el('img');
    i.src = OBJ + file; i.alt = ''; i.width = size; i.height = size;
    i.loading = 'lazy'; i.decoding = 'async';
    return i;
  }

  function card(m, reason) {
    const c = el('article', 'major' + (reason ? ' suggested' : ''));
    const tile = el('span', 'mtile t-' + m.id);
    if (ICON[m.id]) tile.append(icon(ICON[m.id], 56));
    c.append(tile, el('h3', '', m.name), el('p', '', m.blurb));
    if (reason) c.append(el('p', 'why', reason));
    const b = el('button', 'btn', 'Explore');
    b.type = 'button';
    b.setAttribute('aria-label', 'Explore ' + m.name);
    b.onclick = () => pick(m);
    c.append(b);
    return c;
  }

  catalog.playable.forEach((m) => $('grid').append(card(m)));
  catalog.comingSoon.forEach((name) => {
    const li = el('li', 'soon-chip');
    const ic = el('span', 'soon-ic');
    ic.append(SOON_ICON[name] ? icon(SOON_ICON[name], 24) : pixelLock());
    li.append(ic, el('span', '', name), el('small', '', 'Soon'));
    $('soon').append(li);
  });

  // ---- example chips + counter ----
  const EXAMPLES = [
    { text: 'I like solving puzzles', matches: [['it', 'Try using logic to break a programming problem into steps.']] },
    { text: 'I enjoy debating', matches: [['law', 'Try building an argument from the facts in a mock case.']] },
    { text: 'I love teaching', matches: [['english-ed', 'Try planning a short English lesson and checking what a pupil understood.']] },
    { text: 'I want to build apps', matches: [['it', 'Explore how students plan, code, and test a software project.']] },
    { text: 'I like helping people', matches: [
      ['english-ed', 'Explore helping a learner understand a new idea.'],
      ['law', 'Try listening to a client and working out what guidance they need.']
    ] },
    { text: 'I am curious how things work', matches: [['it', 'Start by exploring how a request travels from a computer to a server.']] }
  ];
  const normalizeInterest = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const suggestedExamples = (text) => {
    const input = ' ' + normalizeInterest(text) + ' ';
    const matches = new Map();
    EXAMPLES.forEach((example) => {
      if (input.includes(' ' + normalizeInterest(example.text) + ' ')) {
        example.matches.forEach(([id, reason]) => {
          if (byId[id] && !matches.has(id)) matches.set(id, reason);
        });
      }
    });
    return Array.from(matches, ([id, reason]) => ({ id, reason }));
  };
  const updateCount = () => { $('count').textContent = $('interest').value.length + ' / 500'; };
  EXAMPLES.forEach(({ text }) => {
    const b = el('button', 'ex-chip', text);
    b.type = 'button';
    b.onclick = () => {
      const v = $('interest').value.trim().replace(/[.\s]+$/, '');
      $('interest').value = (v ? v + '. ' + text : text).slice(0, 500);
      updateCount();
      $('interest').focus();
    };
    $('chips').append(b);
  });
  $('interest').addEventListener('input', updateCount);
  updateCount();

  async function pick(m) {
    say('Setting up your simulation...');
    const { data, error } = await db.from('simulations')
      .insert({ user_id: session.user.id, major_id: m.id }).select().single();
    if (error) return say('Could not start this major. ' + friendly(error), 'err');
    location.href = profile && profile.character ? 'validate.html' : 'character.html';
  }

  function matchByKeywords(text) {
    const aliases = new Map([
      ['progamming', 'programming'],
      ['programing', 'programming'],
      ['pemrograman', 'programming']
    ]);
    const words = new Set(text.toLowerCase().split(/[^a-z0-9]+/)
      .map((word) => aliases.get(word) || word));
    const scored = catalog.playable
      .map((m) => ({ id: m.id, hit: m.keywords.filter((k) => words.has(k)) }))
      .filter((s) => s.hit.length)
      .sort((a, b) => b.hit.length - a.hit.length)
      .slice(0, 3);
    const suggestions = new Map(suggestedExamples(text).map((match) => [match.id, match]));
    scored.forEach((s) => {
      if (!suggestions.has(s.id)) {
        suggestions.set(s.id, { id: s.id, reason: 'Your interests include ' + s.hit.slice(0, 3).join(', ') + '.' });
      }
    });
    return Array.from(suggestions.values()).slice(0, 3);
  }

  async function suggest() {
    const text = $('interest').value.trim();
    if (text.length < 3) return say('Write a few words about what you like, what you are good at, or the job you imagine.', 'err');
    say('');
    const btn = $('suggest');
    btn.disabled = true; btn.textContent = 'Thinking...';
    $('found').hidden = true;
    $('thinking').hidden = false;
    const isExample = EXAMPLES.some((example) => normalizeInterest(example.text) === normalizeInterest(text));
    let results;
    if (!isExample) {
      try {
        const suggested = await askAI('recommend', { text, majors: catalog.playable });
        if (Array.isArray(suggested)) {
          results = suggested.filter((item) => item && byId[item.id] && item.reason?.trim());
        }
      } catch (error) { /* Continue with the local suggestions. */ }
    }
    if (!results?.length) results = matchByKeywords(text);
    $('thinking').hidden = true;
    btn.disabled = false; btn.textContent = 'Suggest majors';
    const box = $('results');
    box.replaceChildren();
    results.forEach((r) => { if (byId[r.id]) box.append(card(byId[r.id], r.reason)); });
    if (!box.children.length) return say('Try one of the examples above, or tell us which activity you enjoy and what you like about it.');
    box.classList.remove('reveal'); void box.offsetWidth; box.classList.add('reveal');
    $('found').hidden = false;
    $('found').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
  }
  $('suggest').onclick = suggest;
})();