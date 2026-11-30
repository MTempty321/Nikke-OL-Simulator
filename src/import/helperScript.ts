/**
 * The ShiftyPad helper: a bookmarklet the player runs on their own ShiftyPad pages (blablalink.com).
 *
 * It only reads what the page shows (the Nikke's name and her 4 gear slots), never calls
 * blablalink's servers itself, and sends nothing anywhere: the player copies the result and pastes it
 * into the optimizer, where src/import/shiftypad.ts does the parsing. "Add all" presses the page's own
 * blue "next Nikke" arrow, waiting for each page to load, until it's back at a Nikke it already read.
 * It's plain JavaScript in a string (not compiled), so the bookmark stays self-contained.
 */
import { HELPER_FORMAT } from './shiftypad.ts'

/** How long "Add all" waits between checks, and before giving up on a page (ms). Tests make them shorter. */
export const HELPER_TIMING = { poll: 200, nameTimeout: 10000, loadTimeout: 10000 }

export const HELPER_SOURCE = `(() => {
  const KEY = 'ol-gear-helper', SKIP = 'ol-gear-helper-skip', BOX = 'ol-gear-helper-box', FORMAT = '${HELPER_FORMAT}';
  const T = window.olGearHelperTiming || { poll: ${HELPER_TIMING.poll}, nameTimeout: ${HELPER_TIMING.nameTimeout}, loadTimeout: ${HELPER_TIMING.loadTimeout} };
  const load = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || '[]'); } catch (e) { return []; } };
  const save = (l) => { try { sessionStorage.setItem(KEY, JSON.stringify(l)); } catch (e) {} };
  const skipping = () => { try { return sessionStorage.getItem(SKIP) !== 'no'; } catch (e) { return true; } };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const onNikkePage = () => /\\/shiftyspad\\/nikke$/.test(location.pathname);
  // ShiftyPad keeps the previous and next Nikkes loaded beside the visible one: read only the visible one.
  const root = () => document.querySelector('.swiper-slide-active') || document.body;
  const pageInfo = () => {
    const lines = root().innerText.split('\\n').map((s) => s.trim()).filter(Boolean);
    const r = lines.indexOf('Rarity'), q = lines.indexOf('Squad');
    const name = r > 0 ? lines[r - 1] : '';
    // Two Nikkes can share a name (e.g. two "Rei"s), so name + voice actor tells them apart.
    return { name, key: name + '|' + (lines.find((x) => /^CV:/.test(x)) || ''), squad: q >= 0 ? lines[q + 1] || '' : '' };
  };
  const pageName = () => pageInfo().name;
  const pageKey = () => pageInfo().key;
  const slotEls = () => [...root().querySelectorAll('.nikkes-detail-equips')];
  // Loaded = the name is there and all 4 slots show either their effects or "No Equipment".
  const loaded = () => !!pageName() && slotEls().length === 4 && slotEls().every((s) => /Change Equipment Effects|No Equipment/.test(s.innerText));

  const readPage = () => {
    if (!onNikkePage()) return { err: 'Open one of your Nikkes on ShiftyPad first (ShiftyPad → My Nikkes → a Nikke).' };
    const { name, key, squad } = pageInfo();
    if (!name) return { err: "Couldn't find the Nikke's name. Wait for the page to finish loading, then try again (the site must be in English)." };
    // The 4 equipment slots, in Head / Torso / Arms / Legs order. Overload gear has a pink fade at the
    // bottom of its icon (exactly this colour; lower tiers are orange, purple, blue...); an empty slot says "No Equipment".
    const slots = slotEls();
    if (slots.length === 4) {
      const blocks = [], gear = [];
      for (const s of slots) {
        const t = s.innerText;
        const at = t.indexOf('Change Equipment Effects');
        if (at < 0) {
          if (!/No Equipment/.test(t)) return { err: "Couldn't read the gear pieces. Wait for the page to finish loading, then try again." };
          blocks.push(''); gear.push('none'); continue;
        }
        const fades = [s, ...s.querySelectorAll('*')].map((e) => e.style.backgroundImage || getComputedStyle(e).backgroundImage).filter((b) => b && b.indexOf('gradient') >= 0);
        const pink = fades.some((b) => /255,\\s*42,\\s*118/.test(b));
        blocks.push(t.slice(at + 'Change Equipment Effects'.length, at + 600));
        gear.push(pink || !fades.length ? 'overload' : 'other');
      }
      return { nikke: { name, key, blocks, gear }, squad };
    }
    // Fallback if the page layout changes: the text alone, stopping at the "Collapse" button after the last piece.
    const blocks = root().innerText.split('Change Equipment Effects').slice(1).map((s) => s.split('\\nCollapse')[0].slice(0, 600));
    if (blocks.length !== 4) return { err: "Couldn't find all 4 gear pieces. Open the Equipment tab, then try again." };
    return { nikke: { name, key, blocks }, squad };
  };

  /** Adds (or, with the skip option, skips) the Nikke on the page. Returns 'added', 'skipped' or an error message. */
  const take = () => {
    const r = readPage();
    if (r.err) return { err: r.err };
    if (skipping() && r.nikke.gear && r.nikke.gear.indexOf('overload') < 0) return { skipped: r.nikke.name };
    // The same Nikke again replaces her; a different one with the same name gets her squad added to the name.
    const l = load().filter((n) => (n.key ? n.key !== r.nikke.key : n.name !== r.nikke.name));
    if (r.squad && l.some((n) => n.name === r.nikke.name)) r.nikke.name += ' (' + r.squad + ')';
    l.push(r.nikke); save(l);
    return { added: r.nikke.name };
  };

  let box = document.getElementById(BOX);
  const el = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text) e.textContent = text; return e; };
  const btnCss = 'margin:4px 4px 0 0;padding:4px 8px;border:1px solid #4a7dff;border-radius:6px;background:#fff;color:#1d3c99;cursor:pointer;font:12px sans-serif';
  if (!box) {
    box = el('div', 'position:fixed;bottom:12px;right:12px;z-index:2147483647;width:280px;padding:10px 12px;background:#fff;color:#111;border:2px solid #4a7dff;border-radius:10px;box-shadow:0 4px 18px rgba(0,0,0,.25);font:13px/1.4 sans-serif');
    box.id = BOX;
    box.append(el('strong', 'display:block;margin-bottom:4px', 'OL Gear Optimizer helper'));
    const msg = el('div', 'margin-bottom:4px'); msg.dataset.role = 'msg';
    const list = el('div', 'color:#555;font-size:12px;max-height:120px;overflow:auto'); list.dataset.role = 'list';
    const skipLabel = el('label', 'display:block;margin-top:4px;font-size:12px;cursor:pointer');
    const skipBox = el('input'); skipBox.type = 'checkbox'; skipBox.checked = skipping(); skipBox.dataset.role = 'skip';
    skipBox.onchange = () => { try { sessionStorage.setItem(SKIP, skipBox.checked ? 'yes' : 'no'); } catch (e) {} };
    skipLabel.append(skipBox, ' Skip Nikkes with no Overload gear');
    const add = el('button', btnCss, 'Add this Nikke');
    const all = el('button', btnCss + ';font-weight:bold', 'Add all'); all.dataset.role = 'all';
    const copy = el('button', btnCss + ';background:#4a7dff;color:#fff', 'Copy for the optimizer');
    const clear = el('button', btnCss, 'Clear list');
    const close = el('button', btnCss, 'Close');
    add.onclick = () => addCurrent();
    all.onclick = () => (box.dataset.running ? (box.dataset.running = '') : addAll());
    clear.onclick = () => { save([]); show('List cleared.'); };
    close.onclick = () => { box.dataset.running = ''; box.remove(); };
    copy.onclick = async () => {
      const l = load();
      if (!l.length) return show('Nothing collected yet. Open a Nikke and press "Add this Nikke".');
      const data = JSON.stringify({ format: FORMAT, version: 1, nikkes: l });
      const done = () => show('Copied ' + l.length + ' Nikke(s). In the optimizer, open "ShiftyPad import" and paste.');
      box.querySelectorAll('textarea').forEach((t) => t.remove());
      // Some sites block the newer clipboard API, so try the classic copy first (it needs the click to be fresh).
      const ta = el('textarea', 'width:100%;height:60px;margin-top:4px;font-size:11px'); ta.value = data; box.append(ta); ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      if (!ok) { try { await navigator.clipboard.writeText(data); ok = true; } catch (e) {} }
      if (ok) { ta.remove(); return done(); }
      ta.select();
      show('Copying was blocked: press Ctrl+C to copy the selected text below, then paste it in the optimizer.');
    };
    box.append(msg, list, skipLabel, add, all, copy, clear, close);
    document.body.append(box);
  }
  const show = (text) => {
    box.querySelector('[data-role=msg]').textContent = text || '';
    const l = load();
    box.querySelector('[data-role=list]').textContent = l.length ? l.length + ' collected: ' + l.map((n) => n.name).join(', ') : 'Nothing collected yet.';
  };
  const addCurrent = () => {
    const r = take();
    if (r.err) return show(r.err);
    if (r.skipped) return show(r.skipped + ' skipped: no Overload gear. (Untick "Skip Nikkes with no Overload gear" to add her anyway.)');
    show(r.added + ' added. Use the blue arrow for the next Nikke, then "Add this Nikke" again, or press "Add all".');
  };

  const waitFor = async (test, ms) => {
    for (let t = 0; t < ms; t += T.poll) { if (!box.dataset.running) return false; if (test()) return true; await sleep(T.poll); }
    return test();
  };
  const nextArrow = () => {
    const a = [...document.querySelectorAll('div.fixed.bottom-0 .fade-element')];
    return a.length ? a[a.length - 1] : null;
  };
  // Goes through the Nikkes with the page's own "next" arrow, one page at a time, until it's back at one it has read.
  const addAll = async () => {
    if (!onNikkePage()) return show('Open the first Nikke of your list on ShiftyPad, then press "Add all".');
    const allBtn = box.querySelector('[data-role=all]');
    box.dataset.running = 'yes'; allBtn.textContent = 'Stop';
    const seen = new Set(), unread = []; let added = 0, skipped = 0, end = '';
    // The list can include Nikkes the player doesn't have yet: their page shows "Network Error". They're noted and the run carries on.
    const failed = () => !!pageName() && /Network Error/.test(root().innerText);
    while (box.dataset.running) {
      let ok = await waitFor(() => loaded() || failed(), T.loadTimeout);
      // An error message can linger from the previous page, so give the gear a few more seconds first.
      if (ok && !loaded()) ok = await waitFor(loaded, T.poll * 15);
      if (!box.dataset.running) break;
      await sleep(T.poll); // let the last bits settle
      const { name, key } = pageInfo();
      if (!name) { end = 'The page took too long to load, so I stopped. Press "Add all" to carry on.'; break; }
      // By name and voice actor, not the page address: it can lag behind what's shown.
      if (seen.has(key)) { end = 'Back at the first Nikke: done.'; break; }
      seen.add(key);
      if (ok && loaded()) {
        const r = take();
        if (r.err) unread.push(name);
        else if (r.added) added++;
        else skipped++;
      } else unread.push(name);
      show('Going through your Nikkes... ' + added + ' added, ' + skipped + ' skipped. Now: ' + name + '. Press "Stop" to stop.');
      const next = nextArrow();
      if (!next) { end = 'No next arrow on this page: done.'; break; }
      next.click();
      if (!(await waitFor(() => pageKey() !== key, T.nameTimeout))) { end = box.dataset.running ? 'That was the last Nikke: done.' : ''; break; }
      await sleep(T.poll * 2); // the old Nikke's gear clears a moment after the name changes
    }
    box.dataset.running = ''; allBtn.textContent = 'Add all';
    const missed = unread.length ? ' No gear data for ' + unread.join(', ') + ' (usually Nikkes you don\\'t have yet), so they were left out.' : '';
    show((end || 'Stopped.') + ' ' + added + ' added, ' + skipped + ' skipped.' + missed + ' Press "Copy for the optimizer" when ready.');
  };
  if (!box.dataset.running) addCurrent();
})();`

/** The bookmark's address: "javascript:" followed by the helper, as browsers expect. */
export const HELPER_BOOKMARKLET = 'javascript:' + encodeURIComponent(HELPER_SOURCE)
