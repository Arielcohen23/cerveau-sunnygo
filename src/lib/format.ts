const nombre = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const euros = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

export const fmtNombre = (n: number | null | undefined) => (n === null || n === undefined ? "—" : nombre.format(n));
export const fmtEuros = (n: number | null | undefined) => (n === null || n === undefined ? "—" : euros.format(n));

/** Montant compact : 1 446 417 → « 1,45 M€ », 37 000 → « 37 k€ ». */
export function fmtEurosCourt(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} M€`;
  if (Math.abs(n) >= 10_000) return `${Math.round(n / 1000).toLocaleString("fr-FR")} k€`;
  return euros.format(n);
}

/** « 2026-12-23 » → « 23/12/2026 » */
export function fmtDate(d: string | null | undefined): string {
  if (!d) return "—";
  const [y, m, j] = d.slice(0, 10).split("-");
  return `${j}/${m}/${y}`;
}

export function fmtDateLongue(d: string): string {
  return new Date(d + "T12:00:00Z").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

export const ORDRE_CRITICITE: Record<string, number> = { critique: 0, haute: 1, moyenne: 2, info: 3 };
