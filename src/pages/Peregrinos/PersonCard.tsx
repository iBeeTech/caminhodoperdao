import React from "react";
import { theme } from "../../styles/theme";
import Medal from "../Peregrino/components/Medal";
import { MapPerson } from "./api";

const c = theme.colors;

/** Iniciais para quem não tem foto no perfil. */
export function initials(name: string): string {
  const partes = name.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "?";
  const ultima = partes.length > 1 ? partes[partes.length - 1][0] : "";
  return (partes[0][0] + ultima).toUpperCase();
}

export const Avatar: React.FC<{ person: MapPerson; size: number }> = ({ person, size }) => {
  const base: React.CSSProperties = {
    width: size,
    height: size,
    borderRadius: "50%",
    border: `3px solid ${c.gold}`,
    boxSizing: "border-box",
    flexShrink: 0,
  };
  if (person.photoUrl) {
    return <img src={person.photoUrl} alt="" style={{ ...base, objectFit: "cover" }} loading="lazy" />;
  }
  return (
    <span
      aria-hidden="true"
      style={{
        ...base,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        background: c.secondary,
        color: c.surface,
        fontWeight: 700,
        fontSize: Math.round(size * 0.38),
      }}
    >
      {initials(person.name)}
    </span>
  );
};

const s: Record<string, React.CSSProperties> = {
  card: {
    background: `linear-gradient(160deg, ${c.gradientStart}, ${c.gradientEnd})`,
    color: c.surface,
    borderRadius: theme.radius.lg,
    padding: "16px",
    marginTop: 12,
  },
  head: { display: "flex", alignItems: "center", gap: 14 },
  name: { margin: 0, fontSize: 20, fontWeight: 800 },
  where: { margin: "2px 0 0", fontSize: 14, color: "rgba(255,255,255,0.8)" },
  medals: { display: "flex", gap: 4, overflowX: "auto", padding: "12px 0 4px" },
  none: { margin: "12px 0 0", fontSize: 14, color: "rgba(255,255,255,0.8)" },
  close: {
    marginLeft: "auto",
    background: "transparent",
    border: "1px solid rgba(255,255,255,0.5)",
    color: c.surface,
    borderRadius: 999,
    padding: "6px 12px",
    cursor: "pointer",
    fontSize: 14,
  },
};

function caminhadas(n: number): string {
  if (n === 0) return "ainda sem caminhadas declaradas";
  return n === 1 ? "1 caminhada" : `${n} caminhadas`;
}

/** O cartão que abre ao tocar na foto: nome, cidade e medalhas. */
const PersonCard: React.FC<{ person: MapPerson; onClose: () => void }> = ({ person, onClose }) => (
  <section style={s.card} aria-label={`Peregrino ${person.name}`}>
    <div style={s.head}>
      <Avatar person={person} size={64} />
      <div>
        <p style={s.name}>{person.name}</p>
        <p style={s.where}>
          {person.city === "Outras cidades" ? person.state : `${person.city}/${person.state}`} ·{" "}
          {caminhadas(person.walks)}
        </p>
      </div>
      <button type="button" style={s.close} onClick={onClose}>
        Fechar
      </button>
    </div>
    {person.badges.length > 0 ? (
      <div style={s.medals}>
        {person.badges.map(b => (
          <Medal key={b.id} label={b.label} description="" tier={b.tier} year={b.year} symbol={b.symbol} />
        ))}
      </div>
    ) : (
      <p style={s.none}>Ainda sem medalhas.</p>
    )}
  </section>
);

export default PersonCard;
