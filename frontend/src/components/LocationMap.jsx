import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
export default function LocationMap({
  office,
  location,
  radius = 20,
  onPick
}) {
  const container = useRef(null),
    map = useRef(null),
    layers = useRef(null),
    callback = useRef(onPick);
  callback.current = onPick;
  useEffect(() => {
    const instance = L.map(container.current).setView([25.6, 85.1], 12);
    map.current = instance;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      referrerPolicy: 'strict-origin-when-cross-origin',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(instance);
    layers.current = L.layerGroup().addTo(instance);
    instance.on('click', event => callback.current?.({
      latitude: event.latlng.lat,
      longitude: event.latlng.lng
    }));
    const timer = setTimeout(() => instance.invalidateSize(), 100);
    return () => {
      clearTimeout(timer);
      instance.remove();
      map.current = null;
    };
  }, []);
  useEffect(() => {
    if (!map.current) return;
    layers.current.clearLayers();
    const points = [];
    if (office && Number.isFinite(office.latitude) && Number.isFinite(office.longitude)) {
      const point = [office.latitude, office.longitude];
      points.push(point);
      L.circle(point, {
        radius: Number(radius) || 20,
        color: '#086bd9',
        fillOpacity: .12
      }).addTo(layers.current);
      L.circleMarker(point, {
        radius: 8,
        color: '#ff8a00',
        fillOpacity: 1
      }).bindTooltip('Office').addTo(layers.current);
    }
    if (location) {
      const point = [location.latitude, location.longitude];
      points.push(point);
      L.circleMarker(point, {
        radius: 7,
        color: '#087f5b',
        fillOpacity: 1
      }).bindTooltip('Your GPS location').addTo(layers.current);
      L.circle(point, {
        radius: location.accuracy || 0,
        color: '#087f5b',
        weight: 1,
        fillOpacity: .06
      }).addTo(layers.current);
    }
    if (points.length === 1) map.current.setView(points[0], 17);else if (points.length > 1) map.current.fitBounds(points, {
      padding: [35, 35],
      maxZoom: 18
    });
  }, [office, location, radius]);
  return <div ref={container} className="attendance-map" aria-label={onPick ? 'Click map to set office location' : 'Office and current GPS location map'} />;
}
