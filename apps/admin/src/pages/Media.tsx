import { useEffect, useRef, useState } from "react";
import { NavLink, useParams } from "react-router-dom";
import { api, upload } from "../api";
import { Err, PageHead, toast, useAction, useApi } from "../components/ui";

type Item = {
  id: string; kind: "photo" | "video"; status: "processing" | "ready" | "failed"; url: string | null; poster: string | null;
  captionEn: string; captionEs: string; place: string; active: boolean; error: string | null;
};
type Upload = { key: string; name: string; pct: number; error?: string };

const KINDS = {
  photos: {
    kind: "photo", label: "Fotos antes / después", accept: "image/*",
    help: "Sube tus fotos de antes y después (ya juntas y editadas en una sola imagen). Aparecen en el sitio en este orden, en la sección de fotos debajo del antes/después 3D.",
  },
  videos: {
    kind: "video", label: "Videos", accept: "video/*",
    help: "Sube tus videos tal cual salen del teléfono (MP4 o MOV, hasta 600 MB). El servidor los convierte para que se reproduzcan en cualquier navegador; tardan uno o dos minutos en aparecer. Se ven en la sección “Trabajos recientes” y se reproducen ahí mismo.",
  },
} as const;

export default function Media() {
  const { kind: tab = "photos" } = useParams();
  const cfg = KINDS[tab as keyof typeof KINDS] ?? KINDS.photos;
  const { data, error, reload, setData } = useApi<Item[]>(`/admin/media?kind=${cfg.kind}`);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  // videos being transcoded: check again until they're ready
  const processing = data?.some((x) => x.status === "processing");
  useEffect(() => {
    if (!processing) return;
    const i = setInterval(reload, 5000);
    return () => clearInterval(i);
  }, [processing, reload]);

  const addFiles = async (files: FileList | File[]) => {
    for (const file of [...files]) {
      const key = `${file.name}-${file.size}-${Date.now()}`;
      setUploads((u) => [...u, { key, name: file.name, pct: 0 }]);
      try {
        await upload(`/admin/media?kind=${cfg.kind}`, file, (pct) => setUploads((u) => u.map((x) => (x.key === key ? { ...x, pct } : x))));
        setUploads((u) => u.filter((x) => x.key !== key));
        reload();
      } catch (e) {
        setUploads((u) => u.map((x) => (x.key === key ? { ...x, error: (e as Error).message } : x)));
      }
    }
  };

  const move = async (i: number, d: number) => {
    if (!data) return;
    const next = [...data];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setData(next);
    await api("/admin/media/reorder", { body: { ids: next.map((x) => x.id) } }).catch(() => reload());
  };

  return (
    <>
      <PageHead title="Galería del sitio" />
      <div className="tabs">
        {Object.entries(KINDS).map(([k, v]) => <NavLink key={k} to={`/media/${k}`} className={cfg === v ? "on" : ""}>{v.label}</NavLink>)}
      </div>
      <p className="muted small help">{cfg.help}</p>

      <div
        className={`dropzone${drag ? " on" : ""}`}
        onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }}
      >
        <b>{cfg.kind === "photo" ? "Subir fotos" : "Subir videos"}</b>
        <span className="muted small">Arrastra los archivos aquí o toca para elegirlos</span>
        <input ref={input} type="file" accept={cfg.accept} multiple hidden onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }} />
      </div>

      {uploads.map((u) => (
        <div key={u.key} className="upload-row">
          <span className="ellipsis">{u.name}</span>
          {u.error ? <span className="neg small">{u.error}</span> : <div className="meter"><i style={{ width: `${u.pct}%` }} /></div>}
          <span className="small muted">{u.error ? <button className="link small" onClick={() => setUploads((x) => x.filter((y) => y.key !== u.key))}>Quitar</button> : `${u.pct}%`}</span>
        </div>
      ))}

      <Err msg={error} />
      {data && data.length === 0 && <p className="muted empty">Todavía no hay {cfg.kind === "photo" ? "fotos" : "videos"}.</p>}
      <div className="media-grid">
        {data?.map((m, i) => <MediaCard key={m.id} m={m} first={i === 0} last={i === data.length - 1} onMove={(d) => move(i, d)} onChanged={reload} />)}
      </div>
    </>
  );
}

function MediaCard({ m, first, last, onMove, onChanged }: { m: Item; first: boolean; last: boolean; onMove: (d: number) => void; onChanged: () => void }) {
  const [f, setF] = useState({ captionEs: m.captionEs, captionEn: m.captionEn, place: m.place });
  const { busy, err, run } = useAction();
  const dirty = f.captionEs !== m.captionEs || f.captionEn !== m.captionEn || f.place !== m.place;
  const patch = (body: object) => run(async () => { await api(`/admin/media/${m.id}`, { method: "PATCH", body }); onChanged(); });

  return (
    <section className={`card media-card${m.active ? "" : " dim"}`}>
      <div className="media-thumb">
        {m.status === "processing" && <div className="media-state"><span className="spinner" /> Procesando video…</div>}
        {m.status === "failed" && <div className="media-state neg">No se pudo convertir este video. Bórralo y súbelo de nuevo en MP4.</div>}
        {m.status === "ready" && (m.kind === "photo"
          ? <a href={m.url!} target="_blank" rel="noreferrer"><img src={m.poster ?? m.url!} alt="" loading="lazy" /></a>
          : <video src={m.url!} poster={m.poster ?? undefined} controls preload="none" playsInline />)}
      </div>
      <div className="form">
        <label>Texto (español)<input maxLength={120} value={f.captionEs} onChange={(e) => setF({ ...f, captionEs: e.target.value })} placeholder="Tacoma 2015, como nueva" /></label>
        <label>Texto (inglés)<input maxLength={120} value={f.captionEn} onChange={(e) => setF({ ...f, captionEn: e.target.value })} placeholder="2015 Tacoma, good as new" /></label>
        <label>Lugar<input maxLength={60} value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} placeholder="Midland, TX" /></label>
      </div>
      <Err msg={err} />
      <div className="row between">
        <label className="check small"><input type="checkbox" checked={m.active} disabled={busy} onChange={(e) => patch({ active: e.target.checked })} /> Visible en el sitio</label>
        <div className="row">
          {dirty && <button className="primary sm" disabled={busy} onClick={() => patch(f)}>Guardar</button>}
          <button className="ghost sm" disabled={first} onClick={() => onMove(-1)} aria-label="Mover antes">←</button>
          <button className="ghost sm" disabled={last} onClick={() => onMove(1)} aria-label="Mover después">→</button>
          <button className="ghost sm danger" disabled={busy} onClick={() => confirm("¿Borrar este archivo del sitio?") && run(async () => {
            await api(`/admin/media/${m.id}`, { method: "DELETE" }); toast("Borrado"); onChanged();
          })}>Borrar</button>
        </div>
      </div>
    </section>
  );
}
