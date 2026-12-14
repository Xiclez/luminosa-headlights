import { useEffect, useRef, useState } from "react";
import type { Field } from "./Placeholders";

/**
 * Message editor where data fields are cards you drag into the text.
 * Inside the text they become chips (not editable as letters): drag to move, ✕ or Backspace to remove.
 * Tapping a card (touch screens, keyboard users) inserts it at the cursor.
 * Value in/out is the stored format: plain text with {{key}} tokens.
 */
const MIME = "application/x-lum-field";

function chipEl(f: Field) {
  const s = document.createElement("span");
  s.className = "var-chip";
  s.contentEditable = "false";
  s.draggable = true;
  s.dataset.key = f.key;
  s.innerHTML = `<i></i><b></b><button type="button" class="x" tabindex="-1" aria-label="Quitar">✕</button>`;
  s.querySelector("i")!.textContent = f.icon;
  s.querySelector("b")!.textContent = f.label;
  return s;
}

function render(root: HTMLElement, raw: string, fields: Field[]) {
  root.replaceChildren();
  raw.split(/(\{\{\s*\w+\s*\}\})/).forEach((part) => {
    const m = part.match(/^\{\{\s*(\w+)\s*\}\}$/);
    const f = m && fields.find((x) => x.key === m[1]);
    if (f) return void root.append(chipEl(f));
    part.split("\n").forEach((line, i) => {
      if (i) root.append(document.createElement("br"));
      if (line) root.append(document.createTextNode(line));
    });
  });
}

function serialize(root: HTMLElement): string {
  let out = "";
  const walk = (n: Node) => {
    if (n.nodeType === Node.TEXT_NODE) { out += (n.textContent ?? "").replace(/​/g, ""); return; }
    if (!(n instanceof HTMLElement)) return;
    if (n.dataset.key) { out += `{{${n.dataset.key}}}`; return; }
    if (n.tagName === "BR") { out += "\n"; return; }
    const block = n.tagName === "DIV" || n.tagName === "P";
    if (block && out && !out.endsWith("\n")) out += "\n";
    n.childNodes.forEach(walk);
  };
  root.childNodes.forEach(walk);
  return out.replace(/\s+$/, "").replace(/^[ \t]+/, "");
}

/** Remove a chip without leaving a double space behind. */
function removeChip(chip: Element) {
  const prev = chip.previousSibling, next = chip.nextSibling;
  chip.remove();
  if (prev?.nodeType === Node.TEXT_NODE && next?.nodeType === Node.TEXT_NODE && /\s$/.test(prev.textContent ?? "") && /^ /.test(next.textContent ?? ""))
    next.textContent = next.textContent!.slice(1);
}

function rangeAt(x: number, y: number): Range | null {
  const r = rawRangeAt(x, y);
  const chip = r && (r.startContainer instanceof Element ? r.startContainer : r.startContainer.parentElement)?.closest(".var-chip");
  if (r && chip) { r.setStartAfter(chip); r.collapse(true); }
  return r;
}

function rawRangeAt(x: number, y: number): Range | null {
  const d = document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null };
  if (d.caretPositionFromPoint) {
    const p = d.caretPositionFromPoint(x, y);
    if (!p) return null;
    const r = document.createRange(); r.setStart(p.offsetNode, p.offset); r.collapse(true); return r;
  }
  return document.caretRangeFromPoint?.(x, y) ?? null;
}

export function VarEditor({ value, onChange, fields, placeholder, rows = 6 }: {
  value: string; onChange: (raw: string) => void; fields: Field[]; placeholder?: string; rows?: number;
}) {
  const ed = useRef<HTMLDivElement>(null);
  const emitted = useRef<string | null>(null);
  const lastRange = useRef<Range | null>(null);
  const dragged = useRef<HTMLElement | null>(null);
  const [over, setOver] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);

  // rebuild only when the value changes from outside (language switch, discard, load)
  useEffect(() => {
    if (ed.current && value !== emitted.current) { render(ed.current, value, fields); emitted.current = value; }
  }, [value, fields]);

  const emit = () => { const v = serialize(ed.current!); emitted.current = v; onChange(v); };
  const inside = (r: Range | null) => !!r && ed.current!.contains(r.startContainer);

  const remember = () => {
    const s = getSelection();
    if (s?.rangeCount && inside(s.getRangeAt(0))) lastRange.current = s.getRangeAt(0).cloneRange();
  };
  useEffect(() => {
    document.addEventListener("selectionchange", remember);
    return () => document.removeEventListener("selectionchange", remember);
  });

  /** Put a chip at `r` (or the end), with spaces around it so it doesn't glue to words. */
  const insertAt = (f: Field, r: Range | null) => {
    const root = ed.current!;
    const range = inside(r) ? r! : (() => { const x = document.createRange(); x.selectNodeContents(root); x.collapse(false); return x; })();
    range.deleteContents();
    const chip = chipEl(f);
    range.insertNode(chip);
    const prev = chip.previousSibling, next = chip.nextSibling;
    if (prev?.nodeType === Node.TEXT_NODE && prev.textContent && !/\s$/.test(prev.textContent)) chip.before(" ");
    if (!(next?.nodeType === Node.TEXT_NODE && /^[\s.,!?;:)]/.test(next.textContent ?? ""))) chip.after(" ");
    const after = document.createRange();
    after.setStartAfter(chip.nextSibling ?? chip); after.collapse(true);
    const s = getSelection(); s?.removeAllRanges(); s?.addRange(after);
    lastRange.current = after.cloneRange();
    emit();
  };

  // ---- drag & drop ----
  const onDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes(MIME) && !dragging && !dragged.current) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = dragged.current ? "move" : "copy";
    setOver(true);
    const r = rangeAt(e.clientX, e.clientY); // show the caret where it will land
    if (inside(r)) { const s = getSelection(); s?.removeAllRanges(); s?.addRange(r!); }
  };
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault(); setOver(false); setDragging(null);
    const key = e.dataTransfer.getData(MIME);
    const f = fields.find((x) => x.key === key);
    if (!f) return;
    const r = rangeAt(e.clientX, e.clientY);
    const src = dragged.current; dragged.current = null;
    if (src && r && src.contains(r.startContainer)) return; // dropped on itself
    if (src) removeChip(src);
    insertAt(f, r);
  };
  // chips inside the text are draggable too (move)
  const onDragStart = (e: React.DragEvent) => {
    const chip = (e.target as HTMLElement).closest?.<HTMLElement>(".var-chip");
    if (!chip) return;
    dragged.current = chip;
    e.dataTransfer.setData(MIME, chip.dataset.key!);
    e.dataTransfer.effectAllowed = "move";
  };
  const onDragEnd = () => { dragged.current = null; setOver(false); setDragging(null); };

  const onMouseDown = (e: React.MouseEvent) => {
    const x = (e.target as HTMLElement).closest(".x");
    if (x) { e.preventDefault(); removeChip(x.closest(".var-chip")!); emit(); }
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") { e.preventDefault(); document.execCommand("insertLineBreak"); }
  };
  const onPaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
  };

  return (
    <div className="var-editor">
      <div className="var-palette" aria-label="Datos que puedes agregar">
        {fields.map((f) => (
          // a div, not a <button>: Firefox won't drag buttons, and preventing mousedown would cancel the drag
          <div key={f.key} role="button" tabIndex={0} draggable className={`var-card${dragging === f.key ? " lifting" : ""}`}
            onDragStart={(e) => {
              e.dataTransfer.setData(MIME, f.key);
              e.dataTransfer.effectAllowed = "copy";
              setDragging(f.key);
            }}
            onDragEnd={onDragEnd}
            onClick={() => insertAt(f, lastRange.current)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); insertAt(f, lastRange.current); } }}
            title="Arrástrala al mensaje o tócala para agregarla donde está el cursor">
            <span className="ic">{f.icon}</span>
            <span><b>{f.label}</b><small>{f.es.split("\n")[0]}</small></span>
          </div>
        ))}
      </div>
      <div
        ref={ed}
        className={`var-text${over ? " over" : ""}${dragging ? " awaiting" : ""}`}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline
        data-placeholder={placeholder ?? "Escribe tu mensaje…"}
        style={{ minHeight: `${rows * 1.5}em` }}
        onInput={emit}
        onDragOver={onDragOver}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onMouseDown={onMouseDown}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
      />
    </div>
  );
}
