
/* ---------- 5b. Maps: Leaflet + OpenStreetMap (free, no key), loaded only when a map appears ---------- */
let LEAFLET_P = null;
function loadLeaflet() {
  if (window.L && window.L.map) return Promise.resolve(window.L);
  if (LEAFLET_P) return LEAFLET_P;
  LEAFLET_P = new Promise((res, rej) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(css);
    const s = document.createElement('script'); s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; s.onload = () => res(window.L); s.onerror = () => { LEAFLET_P = null; rej(new Error('map')); }; document.head.appendChild(s);
  });
  return LEAFLET_P;
}
const PIN_HTML = '<div style="width:30px;height:30px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#B5482F;border:3px solid #fff;box-shadow:0 4px 10px rgba(0,0,0,.3)"></div>';
/** pick a point: tap the map, drag the pin, or use GPS. onChange(lat, lng) */
async function mapPicker(el, lat, lng, onChange) {
  try {
    const Lf = await loadLeaflet(); if (!document.body.contains(el)) return null;
    const m = Lf.map(el, { attributionControl: true }).setView([lat, lng], 15);
    Lf.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
    const icon = Lf.divIcon({ html: PIN_HTML, className: '', iconSize: [30, 30], iconAnchor: [15, 30] });
    const mk = Lf.marker([lat, lng], { draggable: true, icon }).addTo(m);
    const set = (ll) => { mk.setLatLng(ll); onChange(+ll.lat.toFixed(6), +ll.lng.toFixed(6)); };
    mk.on('dragend', () => set(mk.getLatLng())); m.on('click', (e) => set(e.latlng));
    setTimeout(() => m.invalidateSize(), 150);
    return { map: m, set: (a, b) => { m.setView([a, b], 16); set({ lat: a, lng: b }); } };
  } catch (e) { el.innerHTML = `<div class="empty small">${tr('الخريطة مش متاحة دلوقتي. اكتب العلامة المميزة بالتفصيل.', 'Map unavailable. Add a detailed landmark.')}</div>`; return null; }
}
async function mapShow(el, points) {
  try {
    const Lf = await loadLeaflet(); if (!document.body.contains(el)) return;
    const m = Lf.map(el, { scrollWheelZoom: false }); Lf.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
    const icon = Lf.divIcon({ html: PIN_HTML, className: '', iconSize: [30, 30], iconAnchor: [15, 30] });
    const ll = points.filter((p) => p.lat).map((p) => { Lf.marker([p.lat, p.lng], { icon }).addTo(m).bindTooltip(esc(p.label || ''), { permanent: points.length > 1 }); return [p.lat, p.lng]; });
    if (ll.length > 1) m.fitBounds(ll, { padding: [40, 40] }); else if (ll.length) m.setView(ll[0], 15);
    setTimeout(() => m.invalidateSize(), 150);
  } catch (e) { el.innerHTML = `<div class="empty small">${points.map((p) => `<a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="${mapLink(p)}">${ic('map', 'sm')} ${esc(p.label || '')}</a>`).join(' ')}</div>`; }
}
function gps() { return new Promise((res, rej) => { if (!navigator.geolocation) return rej(new Error('gps')); navigator.geolocation.getCurrentPosition((p) => res({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) }), rej, { enableHighAccuracy: true, timeout: 10000 }); }); }
