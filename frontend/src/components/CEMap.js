"use client";

import { MapContainer, TileLayer, CircleMarker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";

export default function CEMap({ points }) {
  return (
    <div style={{ height: "260px", width: "100%" }}>
      <MapContainer
        center={[12.97, 77.59]}
        zoom={11}
        scrollWheelZoom={true}
        style={{ height: "260px", width: "100%" }}>
        <TileLayer
          attribution='&copy; OpenStreetMap contributors'
          url='https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
        />

        {points.map((p) => (
          <CircleMarker
            key={p.id}
            center={[p.lat, p.lng]}
            radius={6 + p.demand / 30}
            pathOptions={{ color: p.demand > 90 ? "#ef4444" : "#1E3A8A" }}>
            <Popup>
              <strong>{p.name}</strong>
              <br />
              Demand: {p.demand}%
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}
