'use client';

import { useEffect, useRef, useState } from 'react';

const MEXICO_CENTER = { lat: 23.6345, lng: -102.5528 };
const GOOGLE_MAPS_API_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

let googleMapsLoadingPromise = null;

function loadGoogleMaps() {
  if (typeof window !== 'undefined' && window.google?.maps?.importLibrary) {
    return Promise.resolve(window.google);
  }
  if (!googleMapsLoadingPromise) {
    googleMapsLoadingPromise = new Promise((resolve, reject) => {
      window.gm_authFailure = () => reject(new Error('Google rechazó la API key (revisa restricciones/billing/APIs habilitadas)'));
      window.__initGoogleMaps = () => resolve(window.google);
      const script = document.createElement('script');
      script.src = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_MAPS_API_KEY}&v=weekly&loading=async&libraries=places&callback=__initGoogleMaps`;
      script.async = true;
      script.onerror = () => reject(new Error('No se pudo cargar el script de Google Maps'));
      document.head.appendChild(script);
    });
  }
  return googleMapsLoadingPromise;
}

async function calcularRuta(o, d) {
  const response = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': GOOGLE_MAPS_API_KEY,
      'X-Goog-FieldMask': 'routes.distanceMeters',
    },
    body: JSON.stringify({
      origin: { location: { latLng: { latitude: o.lat, longitude: o.lng } } },
      destination: { location: { latLng: { latitude: d.lat, longitude: d.lng } } },
      travelMode: 'DRIVE',
    }),
  });
  const data = await response.json();
  const metros = data.routes?.[0]?.distanceMeters;
  if (!metros) throw new Error('Routes API no encontró ruta');
  return metros / 1000;
}

function haversineKm(a, b) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Selector de origen/destino sobre Google Maps. Usa el nuevo
 * PlaceAutocompleteElement (Places API (New)) para buscar negocios y
 * direcciones de México, y Routes API para la distancia real por carretera.
 * El pin define la distancia; la etiqueta de texto queda editable aparte.
 */
export default function RouteMapPicker({ initialOrigen = '', initialDestino = '', onConfirm, onClose }) {
  const mapDivRef = useRef(null);
  const searchContainerRefs = useRef({ origen: null, destino: null });
  const mapObjRef = useRef(null);
  const geocoderRef = useRef(null);
  const markerClassRef = useRef(null);
  const markersRef = useRef({ origen: null, destino: null });
  const activeTargetRef = useRef('origen');

  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [activeTarget, setActiveTarget] = useState('origen');
  const [origenLabel, setOrigenLabel] = useState(initialOrigen);
  const [destinoLabel, setDestinoLabel] = useState(initialDestino);
  const [origenPoint, setOrigenPoint] = useState(null);
  const [destinoPoint, setDestinoPoint] = useState(null);
  const [distanceKm, setDistanceKm] = useState(null);
  const [routeMode, setRouteMode] = useState(null);
  const [calculating, setCalculating] = useState(false);

  useEffect(() => {
    activeTargetRef.current = activeTarget;
  }, [activeTarget]);

  useEffect(() => {
    if (!GOOGLE_MAPS_API_KEY) {
      setLoadError('Falta configurar NEXT_PUBLIC_GOOGLE_MAPS_API_KEY');
      return;
    }
    let cancelled = false;

    (async () => {
      try {
        const google = await loadGoogleMaps();
        if (cancelled) return;

        const { Map } = await google.maps.importLibrary('maps');
        const { PlaceAutocompleteElement } = await google.maps.importLibrary('places');
        const { Geocoder } = await google.maps.importLibrary('geocoding');
        const { Marker } = await google.maps.importLibrary('marker');
        if (cancelled) return;

        markerClassRef.current = Marker;
        geocoderRef.current = new Geocoder();

        const map = new Map(mapDivRef.current, { center: MEXICO_CENTER, zoom: 5 });
        mapObjRef.current = map;

        map.addListener('click', (e) => {
          const latlng = { lat: e.latLng.lat(), lng: e.latLng.lng() };
          placePoint(activeTargetRef.current, latlng, { reverseGeo: true });
        });

        ['origen', 'destino'].forEach((target) => {
          const container = searchContainerRefs.current[target];
          if (!container) return;
          const autocompleteEl = new PlaceAutocompleteElement({ includedRegionCodes: ['mx'] });
          autocompleteEl.style.width = '100%';
          container.appendChild(autocompleteEl);
          autocompleteEl.addEventListener('gmp-select', async ({ placePrediction }) => {
            try {
              const place = placePrediction.toPlace();
              await place.fetchFields({ fields: ['displayName', 'formattedAddress', 'location'] });
              if (!place.location) return;
              const latlng = { lat: place.location.lat(), lng: place.location.lng() };
              const label = place.displayName && place.formattedAddress
                ? `${place.displayName}, ${place.formattedAddress}`
                : place.formattedAddress || place.displayName;
              setActiveTarget(target);
              placePoint(target, latlng, { label });
            } catch (err) {
              console.error('[RouteMapPicker] Error al resolver lugar seleccionado:', err);
            }
          });
        });

        setLoaded(true);
      } catch (err) {
        console.error('[RouteMapPicker] Error cargando Google Maps:', err);
        if (!cancelled) setLoadError(err.message || 'No se pudo cargar Google Maps. Revisa la API key y las APIs habilitadas.');
      }
    })();

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function placePoint(target, latlng, { reverseGeo = false, label = null } = {}) {
    const map = mapObjRef.current;
    const Marker = markerClassRef.current;
    if (!map || !Marker) return;

    const existing = markersRef.current[target];
    if (existing) {
      existing.setPosition(latlng);
    } else {
      const marker = new Marker({
        position: latlng,
        map,
        draggable: true,
        icon: `https://maps.google.com/mapfiles/ms/icons/${target === 'origen' ? 'green' : 'red'}-dot.png`,
      });
      marker.addListener('dragend', () => {
        const pos = { lat: marker.getPosition().lat(), lng: marker.getPosition().lng() };
        setPointState(target, pos);
        reverseGeocode(pos).then((address) => setLabel(target, address));
      });
      markersRef.current[target] = marker;
    }

    setPointState(target, latlng);
    if (label) {
      setLabel(target, label);
    } else if (reverseGeo) {
      reverseGeocode(latlng).then((address) => setLabel(target, address));
    }

    const other = target === 'origen' ? markersRef.current.destino : markersRef.current.origen;
    if (other) {
      const bounds = new window.google.maps.LatLngBounds();
      bounds.extend(latlng);
      bounds.extend(other.getPosition());
      map.fitBounds(bounds, 60);
    } else {
      map.setCenter(latlng);
      map.setZoom(13);
    }
  }

  function reverseGeocode(latlng) {
    return new Promise((resolve) => {
      if (!geocoderRef.current) return resolve(`${latlng.lat.toFixed(5)}, ${latlng.lng.toFixed(5)}`);
      geocoderRef.current.geocode({ location: latlng }, (results, status) => {
        if (status === 'OK' && results?.[0]) {
          resolve(results[0].formatted_address);
        } else {
          resolve(`${latlng.lat.toFixed(5)}, ${latlng.lng.toFixed(5)}`);
        }
      });
    });
  }

  function setPointState(target, point) {
    if (target === 'origen') setOrigenPoint(point);
    else setDestinoPoint(point);
  }

  function setLabel(target, text) {
    if (target === 'origen') setOrigenLabel(text);
    else setDestinoLabel(text);
  }

  useEffect(() => {
    if (!origenPoint || !destinoPoint) {
      setDistanceKm(null);
      setRouteMode(null);
      return;
    }
    let cancelled = false;
    setCalculating(true);
    calcularRuta(origenPoint, destinoPoint)
      .then((km) => {
        if (cancelled) return;
        // Siempre se redondea hacia arriba (13.2 -> 14): es la base para
        // asignar combustible/viáticos, mejor sobrar que faltar.
        setDistanceKm(Math.ceil(km));
        setRouteMode('carretera');
      })
      .catch((err) => {
        console.error('[RouteMapPicker] calcularRuta falló:', err);
        if (cancelled) return;
        const km = haversineKm(origenPoint, destinoPoint);
        setDistanceKm(Math.ceil(km));
        setRouteMode('recta');
      })
      .finally(() => {
        if (!cancelled) setCalculating(false);
      });
    return () => { cancelled = true; };
  }, [origenPoint, destinoPoint]);

  const puedeConfirmar = origenPoint && destinoPoint && distanceKm != null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center">
          <h3 className="text-lg font-semibold text-gray-900">Marcar ruta en el mapa</h3>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600">✕</button>
        </div>

        <div className="p-6 space-y-4">
          {loadError && (
            <div className="bg-red-50 border border-red-200 rounded-md px-4 py-3 text-sm text-red-700">{loadError}</div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {['origen', 'destino'].map((target) => (
              <div key={target}>
                <button
                  type="button"
                  onClick={() => setActiveTarget(target)}
                  className={`text-xs font-semibold mb-1 px-2 py-0.5 rounded ${activeTarget === target
                    ? (target === 'origen' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800')
                    : 'bg-gray-100 text-gray-500'}`}
                >
                  {target === 'origen' ? '📍 Origen' : '🏁 Destino'} {activeTarget === target && '(clic en el mapa)'}
                </button>
                <div
                  ref={(el) => { searchContainerRefs.current[target] = el; }}
                  onFocus={() => setActiveTarget(target)}
                  className="w-full"
                />
                <input
                  type="text"
                  value={target === 'origen' ? origenLabel : destinoLabel}
                  onChange={(e) => setLabel(target, e.target.value)}
                  placeholder="Etiqueta (se llena al buscar o marcar en el mapa)"
                  className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md text-sm"
                />
              </div>
            ))}
          </div>

          <div ref={mapDivRef} className="relative z-0 w-full h-96 rounded-md border border-gray-300 bg-gray-100" />

          <div className="flex items-center justify-between bg-gray-50 rounded-md px-4 py-3">
            {calculating ? (
              <p className="text-sm text-gray-500">Calculando distancia...</p>
            ) : distanceKm != null ? (
              <p className="text-sm text-gray-800">
                <span className="font-semibold">{distanceKm} km</span>{' '}
                {routeMode === 'carretera' ? '(ruta por carretera)' : '(línea recta aproximada, no se pudo calcular ruta)'}
              </p>
            ) : (
              <p className="text-sm text-gray-500">Marca origen y destino para calcular la distancia.</p>
            )}
          </div>
        </div>

        <div className="px-6 py-4 border-t border-gray-200 flex justify-end gap-3">
          <button type="button" onClick={onClose} className="px-4 py-2 border border-gray-300 rounded-md text-sm font-medium text-gray-700 hover:bg-gray-50">
            Cancelar
          </button>
          <button
            type="button"
            disabled={!puedeConfirmar}
            onClick={() => onConfirm({ origen: origenLabel, destino: destinoLabel, km: distanceKm })}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-sm font-medium disabled:opacity-50"
          >
            Usar estos datos
          </button>
        </div>
      </div>
    </div>
  );
}
