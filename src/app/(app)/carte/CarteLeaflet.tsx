"use client";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import { COULEURS_FAMILLES } from "@/lib/couleurs";

export interface PointDossier {
  id: string;
  lat: number;
  lng: number;
  client: string;
  famille: string;
  quantite: string;
  prime: number | null;
  planifie: boolean;
}
export interface PointPoseur {
  id: string;
  lat: number;
  lng: number;
  nom: string;
  familles: string;
}

const COULEURS = COULEURS_FAMILLES;

function echapper(t: string): string {
  return t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function CarteLeaflet({ dossiers, poseurs }: { dossiers: PointDossier[]; poseurs: PointPoseur[] }) {
  const conteneur = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let carte: import("leaflet").Map | undefined;
    let annule = false;
    (async () => {
      const L = await import("leaflet");
      if (annule || !conteneur.current) return;
      carte = L.map(conteneur.current, { scrollWheelZoom: true }).setView([46.6, 2.4], 6);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 18,
        attribution: "&copy; contributeurs OpenStreetMap",
      }).addTo(carte);
      for (const d of dossiers) {
        L.circleMarker([d.lat, d.lng], {
          radius: 7,
          color: "#fff",
          weight: 1.5,
          fillColor: COULEURS[d.famille] ?? "#4A5672",
          fillOpacity: d.planifie ? 0.45 : 0.95,
        })
          .bindPopup(
            `<strong>${echapper(d.client)}</strong><br>${echapper(d.quantite)}` +
              (d.prime ? `<br>Prime HT : ${d.prime.toLocaleString("fr-FR")} €` : "") +
              `<br>${d.planifie ? "Pose planifiée" : `<a href="/chantiers/${d.id}">Fiche</a> · <a href="/planning?planifier=${d.id}">Planifier</a>`}`,
          )
          .addTo(carte);
      }
      for (const p of poseurs) {
        L.marker([p.lat, p.lng], {
          icon: L.divIcon({
            className: "",
            html: '<div style="width:22px;height:22px;border-radius:6px;background:#FDC71C;border:2px solid #04255B;box-shadow:0 1px 4px rgba(0,0,0,.3)"></div>',
            iconSize: [22, 22],
            iconAnchor: [11, 11],
          }),
        })
          .bindPopup(`<strong>${echapper(p.nom)}</strong><br>${echapper(p.familles)}<br><a href="/poseurs/${p.id}">Fiche</a>`)
          .addTo(carte);
      }
    })();
    return () => {
      annule = true;
      carte?.remove();
    };
  }, [dossiers, poseurs]);

  return <div ref={conteneur} style={{ height: 620, borderRadius: 14, overflow: "hidden", zIndex: 0 }} role="region" aria-label="Carte des chantiers et des poseurs" />;
}

