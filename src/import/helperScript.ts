/**
 * The ShiftyPad helper: a bookmarklet the player runs on their own ShiftyPad pages (blablalink.com).
 *
 * It only reads the visible page text (the Nikke's name and the 4 "Change Equipment Effects" blocks),
 * never calls blablalink's servers itself, and sends nothing anywhere: the player copies the result
 * and pastes it into the optimizer, where src/import/shiftypad.ts does the parsing.
 * It's plain JavaScript in a string (not compiled), so the bookmark stays self-contained.
 */
import { HELPER_FORMAT } from './shiftypad.ts'

export const HELPER_SOURCE = `(() => {
  const KEY = 'ol-gear-helper', BOX = 'ol-gear-helper-box', FORMAT = '${HELPER_FORMAT}';
  const load = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || '[]'); } catch (e) { return []; } };
  const save = (l) => { try { sessionStorage.setItem(KEY, JSON.stringify(l)); } catch (e) {} };

  const readPage = () => {
    if (!/\\/shiftyspad\\/nikke$/.test(location.pathname))
      return { err: 'Open one of your Nikkes on ShiftyPad first (ShiftyPad → My Nikkes → a Nikke).' };
    const text = document.body.innerText;
    const lines = text.split('\\n').map((s) => s.trim()).filter(Boolean);
    const r = lines.indexOf('Rarity');
    const name = r > 0 ? lines[r - 1] : '';
    if (!name) return { err: "Couldn't find the Nikke's name. Wait for the page to finish loading, then try again (the site must be in English)." };
    // The 4 equipment slots, in Head / Torso / Arms / Legs order. Overload gear has a pink fade at the
    // bottom of its icon (other gear's is orange); an empty slot just says "No Equipment".
    const slots = [...document.querySelectorAll('.nikkes-detail-equips')];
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
      return { nikke: { name, blocks, gear } };
    }
    // Fallback if the page layout changes: the text alone, stopping at the "Collapse" button after the last piece.
    const blocks = text.split('Change Equipment Effects').slice(1).map((s) => s.split('\\nCollapse')[0].slice(0, 600));
    if (blocks.length !== 4) return { err: "Couldn't find all 4 gear pieces. Open the Equipment tab, then try again." };
    return { nikke: { name, blocks } };
  };

  let box = document.getElementById(BOX);
  const el = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text) e.textContent = text; return e; };
  const btnCss = 'margin:4px 4px 0 0;padding:4px 8px;border:1px solid #4a7dff;border-radius:6px;background:#fff;color:#1d3c99;cursor:pointer;font:12px sans-serif';
  if (!box) {
    box = el('div', 'position:fixed;bottom:12px;right:12px;z-index:2147483647;width:270px;padding:10px 12px;background:#fff;color:#111;border:2px solid #4a7dff;border-radius:10px;box-shadow:0 4px 18px rgba(0,0,0,.25);font:13px/1.4 sans-serif');
    box.id = BOX;
    box.append(el('strong', 'display:block;margin-bottom:4px', 'OL Gear Optimizer helper'));
    const msg = el('div', 'margin-bottom:4px'); msg.dataset.role = 'msg';
    const list = el('div', 'color:#555;font-size:12px;max-height:120px;overflow:auto'); list.dataset.role = 'list';
    const add = el('button', btnCss, 'Add this Nikke');
    const copy = el('button', btnCss + ';background:#4a7dff;color:#fff', 'Copy for the optimizer');
    const clear = el('button', btnCss, 'Clear list');
    const close = el('button', btnCss, 'Close');
    add.onclick = () => addCurrent();
    clear.onclick = () => { save([]); show('List cleared.'); };
    close.onclick = () => box.remove();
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
    box.append(msg, list, add, copy, clear, close);
    document.body.append(box);
  }
  const show = (text) => {
    box.querySelector('[data-role=msg]').textContent = text || '';
    const l = load();
    box.querySelector('[data-role=list]').textContent = l.length ? l.length + ' collected: ' + l.map((n) => n.name).join(', ') : 'Nothing collected yet.';
  };
  const addCurrent = () => {
    const r = readPage();
    if (r.err) return show(r.err);
    const l = load().filter((n) => n.name !== r.nikke.name);
    l.push(r.nikke); save(l);
    show(r.nikke.name + ' added. Use the blue arrow for the next Nikke, then "Add this Nikke" again.');
  };
  addCurrent();
})();`

/** The bookmark's address: "javascript:" followed by the helper, as browsers expect. */
export const HELPER_BOOKMARKLET = 'javascript:' + encodeURIComponent(HELPER_SOURCE)
