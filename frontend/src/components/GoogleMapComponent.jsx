import React, { useEffect, useRef, useState } from 'react';

const DARK_TACTICAL_STYLE = [
  { elementType: "geometry", stylers: [{ color: "#182234" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#182234" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#94A3B8" }] },
  { featureType: "administrative.locality", elementType: "labels.text.fill", stylers: [{ color: "#E2E8F0" }, { weight: "bold" }] },
  { featureType: "poi", elementType: "labels.text.fill", stylers: [{ color: "#64748B" }] },
  { featureType: "poi.park", elementType: "geometry", stylers: [{ color: "#112A32" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#24334D" }] },
  { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#1B283E" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#3B82F6" }, { lightness: -30 }] },
  { featureType: "road.highway", elementType: "labels.text.fill", stylers: [{ color: "#CBD5E1" }] },
  { featureType: "transit", elementType: "geometry", stylers: [{ color: "#1F2D42" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#0B1323" }] },
  { featureType: "water", elementType: "labels.text.fill", stylers: [{ color: "#475569" }] },
];

const DEFAULT_CENTER = { lat: 12.9716, lng: 77.5946 };
const EMPTY_ARRAY = [];

// ─────────────────────────────────────────────────────────────
// Bengaluru Metropolitan Area & BTP Jurisdiction Limits
// ─────────────────────────────────────────────────────────────
export const BENGALURU_BOUNDS = {
  minLat: 12.7300,
  maxLat: 13.2500,
  minLng: 77.3700,
  maxLng: 77.8200
};

export const isInBengaluru = (lat, lng) => {
  if (lat == null || lng == null) return false;
  const numLat = parseFloat(lat);
  const numLng = parseFloat(lng);
  if (isNaN(numLat) || isNaN(numLng)) return false;
  return numLat >= BENGALURU_BOUNDS.minLat &&
         numLat <= BENGALURU_BOUNDS.maxLat &&
         numLng >= BENGALURU_BOUNDS.minLng &&
         numLng <= BENGALURU_BOUNDS.maxLng;
};

export const BENGALURU_PERIMETER_COORDS = [
  { lat: 13.2450, lng: 77.7120 }, // KIA / Devanahalli North-East
  { lat: 13.2380, lng: 77.6050 }, // Yelahanka North
  { lat: 13.1650, lng: 77.4650 }, // Hesaraghatta North
  { lat: 13.0600, lng: 77.3800 }, // Nelamangala West
  { lat: 12.9650, lng: 77.3950 }, // Magadi Road West
  { lat: 12.8750, lng: 77.4450 }, // Kengeri / Bidadi South-West
  { lat: 12.7850, lng: 77.5100 }, // Kanakapura Road South
  { lat: 12.7400, lng: 77.5850 }, // Jigani / Bannerghatta South
  { lat: 12.7550, lng: 77.6950 }, // Attibele South-East
  { lat: 12.8350, lng: 77.7750 }, // Sarjapur East
  { lat: 12.9550, lng: 77.8100 }, // Whitefield East
  { lat: 13.0750, lng: 77.7950 }, // Hoskote East
  { lat: 13.1850, lng: 77.7650 }, // Budigere North-East
  { lat: 13.2450, lng: 77.7120 }
];

export default function GoogleMapComponent({
  apiKey,
  center = DEFAULT_CENTER,
  zoom = 11,
  events = EMPTY_ARRAY,
  incident = null,
  barricades = EMPTY_ARRAY,
  routes = EMPTY_ARRAY,
  allocations = EMPTY_ARRAY,
  mode = "density",
  height = "520px",
  style = null,
  onLocationSelect = null
}) {
  const mapRef = useRef(null);
  const tacticalObjectsRef = useRef([]);
  const densityObjectsRef = useRef([]);
  const onLocationSelectRef = useRef(onLocationSelect);
  const [mapInstance, setMapInstance] = useState(null);
  const [trafficLayer, setTrafficLayer] = useState(null);
  const [showTraffic, setShowTraffic] = useState(true);
  const [showHotspots, setShowHotspots] = useState(true);
  const [isLoaded, setIsLoaded] = useState(false);
  const [authError, setAuthError] = useState(false);
  const [outOfBoundsToast, setOutOfBoundsToast] = useState(null);

  // Search State
  const [searchQuery, setSearchQuery] = useState("");
  const [predictions, setPredictions] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showPredictions, setShowPredictions] = useState(false);
  const searchInputRef = useRef(null);

  const HOTSPOTS = [
    { name: "Silk Board", lat: 12.9166, lng: 77.6256, address: "Central Silk Board Junction, Hosur Road, Bengaluru" },
    { name: "Hebbal Flyover", lat: 13.0358, lng: 77.5870, address: "Hebbal Flyover, Bellary Road 1, Bengaluru" },
    { name: "Mekhri Circle", lat: 13.0075, lng: 77.5815, address: "Mekhri Circle, Bellary Road 1, Bengaluru" },
    { name: "Tin Factory", lat: 12.9964, lng: 77.6694, address: "Tin Factory Junction, ORR East 1, Bengaluru" },
    { name: "Majestic", lat: 12.9796, lng: 77.5711, address: "Kempegowda Bus Station, Majestic, Bengaluru" },
    { name: "Electronic City", lat: 12.8452, lng: 77.6602, address: "Electronic City Toll Plaza, Hosur Road, Bengaluru" },
  ];

  const handleHotspotClick = (h) => {
    setSearchQuery(h.name);
    setShowPredictions(false);
    if (mapInstance) {
      mapInstance.panTo({ lat: h.lat, lng: h.lng });
      mapInstance.setZoom(14);
    }
    if (onLocationSelect) {
      onLocationSelect({
        lat: h.lat,
        lng: h.lng,
        googleAddress: h.address
      });
    }
  };

  const executeSearch = async (locationQuery) => {
    if (!locationQuery) return;
    setIsSearching(true);
    setShowPredictions(false);

    // 1. Fast backend spatial dataset search
    try {
      const resp = await fetch(`http://127.0.0.1:8000/api/search-places?q=${encodeURIComponent(locationQuery)}`);
      if (resp.ok) {
        const matches = await resp.json();
        if (matches && matches.length > 0) {
          const match = matches[0];
          const targetLat = parseFloat(match.lat.toFixed(6));
          const targetLng = parseFloat(match.lng.toFixed(6));

          if (mapInstance) {
            mapInstance.panTo({ lat: targetLat, lng: targetLng });
            mapInstance.setZoom(14);
          }
          setSearchQuery(match.name);
          setIsSearching(false);

          if (onLocationSelect) {
            onLocationSelect({
              lat: targetLat,
              lng: targetLng,
              googleAddress: match.address
            });
          }
          return;
        }
      }
    } catch (e) {
      console.warn("Backend places search fallback:", e);
    }

    // 2. Google Maps Geocoder as complementary fallback
    if (window.google && mapInstance) {
      try {
        const geocoder = new window.google.maps.Geocoder();
        const fullQuery = locationQuery;

        geocoder.geocode(
          {
            address: fullQuery,
            componentRestrictions: { country: "in" }
          },
          (results, status) => {
            setIsSearching(false);
            if (status === "OK" && results && results[0]) {
              const loc = results[0].geometry.location;
              const targetLat = parseFloat(loc.lat().toFixed(6));
              const targetLng = parseFloat(loc.lng().toFixed(6));
              const formattedAddr = results[0].formatted_address;

              // Check if geocoded result is outside Bengaluru
              if (!isInBengaluru(targetLat, targetLng)) {
                setOutOfBoundsToast({
                  title: "⛔ Location Outside Bengaluru",
                  message: `"${locationQuery}" (${targetLat}, ${targetLng}) is outside Bengaluru city limits. ASTER operations and BTP dispatch only cater to the Bengaluru Metropolitan Area.`
                });
                setTimeout(() => setOutOfBoundsToast(null), 6500);

                if (onLocationSelect) {
                  onLocationSelect({
                    lat: targetLat,
                    lng: targetLng,
                    inBengaluru: false,
                    error: `"${locationQuery}" is outside Bengaluru city limits. ASTER only caters to the Bengaluru Metropolitan Area.`
                  });
                }
                return;
              }

              mapInstance.panTo({ lat: targetLat, lng: targetLng });
              mapInstance.setZoom(14);
              setSearchQuery(locationQuery);

              if (onLocationSelect) {
                onLocationSelect({
                  lat: targetLat,
                  lng: targetLng,
                  googleAddress: formattedAddr,
                  inBengaluru: true
                });
              }
            }
          }
        );
        return;
      } catch (err) {
        console.error("Geocoder error:", err);
      }
    }

    setIsSearching(false);
  };

  const handleQueryChange = async (val) => {
    setSearchQuery(val);
    if (!val || val.length < 2) {
      setPredictions([]);
      setShowPredictions(false);
      return;
    }

    // Live suggestions from backend dataset
    try {
      const resp = await fetch(`http://127.0.0.1:8000/api/search-places?q=${encodeURIComponent(val)}`);
      if (resp.ok) {
        const matches = await resp.json();
        if (matches && matches.length > 0) {
          setPredictions(matches.map((m) => ({
            place_id: m.name + m.lat,
            description: m.address || m.name,
            main_text: m.name,
            secondary_text: m.label,
            lat: m.lat,
            lng: m.lng
          })));
          setShowPredictions(true);
          return;
        }
      }
    } catch (e) {
      console.warn("Backend suggestions error:", e);
    }

    // Google Places Autocomplete fallback
    try {
      if (window.google && window.google.maps && window.google.maps.places && window.google.maps.places.AutocompleteService) {
        const autoService = new window.google.maps.places.AutocompleteService();
        autoService.getPlacePredictions(
          {
            input: val,
            componentRestrictions: { country: "in" },
            location: new window.google.maps.LatLng(12.9716, 77.5946),
            radius: 30000
          },
          (preds, status) => {
            if (status === window.google.maps.places.PlacesServiceStatus.OK && preds) {
              setPredictions(preds.slice(0, 5).map((p) => ({
                place_id: p.place_id,
                description: p.description,
                main_text: p.structured_formatting?.main_text || p.description,
                secondary_text: p.structured_formatting?.secondary_text
              })));
              setShowPredictions(true);
            } else {
              setPredictions([]);
            }
          }
        );
      }
    } catch (err) {
      console.warn("Places autocomplete error:", err);
    }
  };

  // 1. Dynamic Script Loader
  useEffect(() => {
    if (window.google && window.google.maps) {
      setIsLoaded(true);
      return;
    }

    if (!apiKey) return;

    window.gm_authFailure = () => {
      console.warn("Google Maps authentication failure");
      setAuthError(true);
    };

    const scriptId = "google-maps-script";
    let script = document.getElementById(scriptId);
    if (!script) {
      script = document.createElement("script");
      script.id = scriptId;
      script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places&callback=onGoogleMapsLoaded`;
      script.async = true;
      script.defer = true;

      window.onGoogleMapsLoaded = () => {
        setIsLoaded(true);
      };

      document.head.appendChild(script);
    } else {
      setIsLoaded(true);
    }
  }, [apiKey]);

  // 2. Initialize Map Instance
  useEffect(() => {
    if (!isLoaded || !mapRef.current || mapInstance) return;

    try {
      const map = new window.google.maps.Map(mapRef.current, {
        center: center,
        zoom: zoom,
        styles: DARK_TACTICAL_STYLE,
        mapTypeControl: true,
        mapTypeControlOptions: {
          style: window.google.maps.MapTypeControlStyle.DROPDOWN_MENU,
          position: window.google.maps.ControlPosition.TOP_LEFT
        },
        streetViewControl: false,
        fullscreenControl: true
      });

      const traffic = new window.google.maps.TrafficLayer();
      traffic.setMap(map);

      setMapInstance(map);
      setTrafficLayer(traffic);
    } catch (err) {
      console.error("Map initialization failed", err);
    }
  }, [isLoaded, center?.lat, center?.lng, zoom]);

  // Handle dynamic map resize when parent container stretches
  useEffect(() => {
    if (!mapInstance || !mapRef.current) return;
    const observer = new ResizeObserver(() => {
      if (window.google && window.google.maps && mapInstance) {
        window.google.maps.event.trigger(mapInstance, 'resize');
      }
    });
    observer.observe(mapRef.current);
    return () => observer.disconnect();
  }, [mapInstance]);

  // Keep latest onLocationSelect callback in ref to prevent listener thrashing
  useEffect(() => {
    onLocationSelectRef.current = onLocationSelect;
  }, [onLocationSelect]);

  // Cleanup map overlays on unmount
  useEffect(() => {
    return () => {
      densityObjectsRef.current.forEach((obj) => obj.setMap(null));
      densityObjectsRef.current = [];
      tacticalObjectsRef.current.forEach((obj) => obj.setMap(null));
      tacticalObjectsRef.current = [];
    };
  }, []);

  // 3. Traffic Layer Toggle
  useEffect(() => {
    if (trafficLayer && mapInstance) {
      trafficLayer.setMap(showTraffic ? mapInstance : null);
    }
  }, [showTraffic, trafficLayer, mapInstance]);

  // 3b. Render BTP Operational Limits Boundary Polygon on Map
  useEffect(() => {
    if (!mapInstance || !window.google) return;

    const boundaryPolygon = new window.google.maps.Polygon({
      paths: BENGALURU_PERIMETER_COORDS,
      strokeColor: "#3B82F6",
      strokeOpacity: 0.85,
      strokeWeight: 2,
      fillColor: "#3B82F6",
      fillOpacity: 0.035,
      clickable: false,
      map: mapInstance
    });

    return () => {
      boundaryPolygon.setMap(null);
    };
  }, [mapInstance]);

  // 4. Render Density Mode Overlays
  useEffect(() => {
    if (!mapInstance || mode !== "density" || !window.google) return;

    // Clear previous
    densityObjectsRef.current.forEach(c => c.setMap(null));
    densityObjectsRef.current = [];

    if (!showHotspots) {
      return;
    }

    const newObjects = [];
    const infoWindow = new window.google.maps.InfoWindow();

    // 1. Coordinate-Based Deduplication & Priority Resolution
    // If the same coordinate has:
    // - Red & Yellow -> Red persists (High impact)
    // - Red & Green  -> Red persists (High impact)
    // - Yellow & Green -> Yellow persists (Medium impact > Low impact)
    const coordinateGroups = new Map();
    events.forEach(ev => {
      const coordKey = `${parseFloat(ev.lat).toFixed(4)}_${parseFloat(ev.lng).toFixed(4)}`;
      if (!coordinateGroups.has(coordKey)) {
        coordinateGroups.set(coordKey, []);
      }
      coordinateGroups.get(coordKey).push(ev);
    });

    const winningEvents = [];
    coordinateGroups.forEach((groupEvents) => {
      if (groupEvents.length === 1) {
        winningEvents.push(groupEvents[0]);
        return;
      }

      const hasRed = groupEvents.some(e => e.tier === "High");
      const hasYellow = groupEvents.some(e => e.tier === "Medium");

      // 1. Red (High impact) persists over Yellow and Green
      if (hasRed) {
        winningEvents.push(groupEvents.find(e => e.tier === "High"));
      }
      // 2. Yellow (Medium impact) persists over Green (Low impact)
      else if (hasYellow) {
        winningEvents.push(groupEvents.find(e => e.tier === "Medium"));
      }
      // 3. Otherwise Green (Low impact)
      else {
        winningEvents.push(groupEvents[0]);
      }
    });

    // 2. Strict Drawing Order: Green first (bottom), Yellow second (middle), Red third (top)
    // Ensures whatever is on top is visible without occlusion
    const sortedWinningEvents = winningEvents.sort((a, b) => {
      const orderA = a.tier === "High" ? 3 : a.tier === "Medium" ? 2 : 1;
      const orderB = b.tier === "High" ? 3 : b.tier === "Medium" ? 2 : 1;
      return orderA - orderB; // 1 (Green) -> 2 (Yellow) -> 3 (Red)
    });

    // 3. Render Density Circles and Center Pinpoint Markers in Green -> Yellow -> Red sequence
    sortedWinningEvents.forEach(ev => {
      const isHigh = ev.tier === "High";
      const isMed = ev.tier === "Medium";
      const isLow = ev.tier === "Low" || (!isHigh && !isMed);

      // Dark Red (#B91C1C), Dark Yellow (#D97706), Dark Green (#15803D)
      const color = isHigh ? "#B91C1C" : isMed ? "#D97706" : "#15803D";
      const strokeColor = isHigh ? "#DC2626" : isMed ? "#EAB308" : "#22C55E";
      const pinBorder = isHigh ? "#FECACA" : isMed ? "#FEF08A" : "#BBF7D0";
      const badgeBg = isHigh ? "#7F1D1D" : isMed ? "#78350F" : "#14532D";
      const zIndexVal = isHigh ? 30 : isMed ? 20 : 10;
      const radius = isHigh ? 440 : isMed ? 340 : 280;
      const opacity = isHigh ? 0.60 : isMed ? 0.54 : 0.50;

      // 1. Disruption Impact Area Cordon
      const circle = new window.google.maps.Circle({
        center: { lat: ev.lat, lng: ev.lng },
        radius: radius,
        fillColor: color,
        fillOpacity: opacity,
        strokeColor: strokeColor,
        strokeOpacity: 0.95,
        strokeWeight: isLow ? 2.2 : 1.8,
        zIndex: zIndexVal,
        map: mapInstance
      });
      newObjects.push(circle);

      // 2. Linear Corridor Span (for events with different start & end coordinates)
      const hasLinearSpan = ev.endlat && ev.endlng && (Math.abs(ev.endlat - ev.lat) > 0.0001 || Math.abs(ev.endlng - ev.lng) > 0.0001);
      if (hasLinearSpan) {
        const spanLine = new window.google.maps.Polyline({
          path: [
            { lat: ev.lat, lng: ev.lng },
            { lat: ev.endlat, lng: ev.endlng }
          ],
          geodesic: true,
          strokeColor: strokeColor,
          strokeOpacity: 0.85,
          strokeWeight: 3.5,
          zIndex: zIndexVal,
          map: mapInstance
        });
        newObjects.push(spanLine);

        // Terminus / Queue Tail Pin
        const endMarker = new window.google.maps.Marker({
          position: { lat: ev.endlat, lng: ev.endlng },
          map: mapInstance,
          zIndex: zIndexVal,
          title: `[Tail] ${ev.corridor}`,
          icon: {
            path: window.google.maps.SymbolPath.FORWARD_CLOSED_ARROW,
            scale: 3,
            fillColor: color,
            fillOpacity: 0.9,
            strokeColor: pinBorder,
            strokeWeight: 1.5
          }
        });
        newObjects.push(endMarker);
      }

      // 3. Center Pinpoint Location Marker (every circle gets its exact pinpoint)
      const marker = new window.google.maps.Marker({
        position: { lat: ev.lat, lng: ev.lng },
        map: mapInstance,
        zIndex: zIndexVal,
        title: `[${ev.tier}] ${ev.cause} (${ev.corridor})`,
        icon: {
          path: window.google.maps.SymbolPath.CIRCLE,
          scale: isHigh ? 6 : isMed ? 5.2 : 4.8,
          fillColor: color,
          fillOpacity: 1.0,
          strokeColor: pinBorder,
          strokeWeight: 1.8
        }
      });

      marker.addListener("click", () => {
        infoWindow.setContent(`
          <div style="font-family:'Segoe UI',sans-serif;color:#E2E8F0;background:#0F1729;padding:10px 14px;border-radius:8px;border:1px solid ${color};min-width:190px;">
            <div style="display:flex;align-items:center;gap:6px;margin-bottom:6px;">
              <span style="background:${badgeBg};color:#FFFFFF;padding:2px 8px;border-radius:4px;font-size:0.72rem;font-weight:700;text-transform:uppercase;">
                ${ev.tier} Impact
              </span>
              <strong style="color:${isHigh ? '#F87171' : isMed ? '#FCD34D' : '#86EFAC'};font-size:0.92rem;">
                ${ev.cause}
              </strong>
            </div>
            <div style="font-size:0.8rem;line-height:1.5;">
              <b>Corridor:</b> ${ev.corridor}<br>
              ${hasLinearSpan ? `<b>Corridor Span:</b> ${ev.lat.toFixed(4)}, ${ev.lng.toFixed(4)} ➔ ${ev.endlat.toFixed(4)}, ${ev.endlng.toFixed(4)}<br>` : ''}
              <b>Estimated Clearance:</b> ${ev.duration} mins<br>
              ${ev.requires_closure ? '<span style="color:#EF4444;font-weight:bold;">⚠️ Road Closure Active</span>' : '<span style="color:#86EFAC;">Road Open</span>'}
            </div>
          </div>
        `);
        infoWindow.open(mapInstance, marker);
      });
      newObjects.push(marker);
    });

    densityObjectsRef.current = newObjects;
  }, [mapInstance, mode, events, showHotspots]);

  // 4b. Location Click Listener with Geocoding & Bengaluru Limits Validation
  useEffect(() => {
    if (!mapInstance || !window.google) return;

    const listener = mapInstance.addListener("click", (e) => {
      if (!onLocationSelectRef.current) return;
      const clickedLat = parseFloat(e.latLng.lat().toFixed(6));
      const clickedLng = parseFloat(e.latLng.lng().toFixed(6));

      // 1. Bengaluru City Limits Validation Check
      if (!isInBengaluru(clickedLat, clickedLng)) {
        const outOfBoundsWin = new window.google.maps.InfoWindow({
          position: { lat: clickedLat, lng: clickedLng },
          content: `
            <div style="font-family:'Segoe UI',sans-serif;color:#FEE2E2;background:#0F172A;padding:12px 14px;border-radius:8px;border:1px solid #EF4444;max-width:270px;box-shadow:0 10px 25px rgba(0,0,0,0.7);">
              <div style="display:flex;align-items:center;gap:6px;font-weight:800;color:#F87171;font-size:0.86rem;margin-bottom:6px;">
                <span>⛔</span> OUT OF BENGALURU LIMITS
              </div>
              <div style="font-size:0.78rem;line-height:1.4;color:#E2E8F0;">
                The selected location (<b>${clickedLat}, ${clickedLng}</b>) is outside Bengaluru city limits. ASTER operations and BTP tactical response only cater to the Bengaluru Metropolitan Area.
              </div>
              <div style="font-size:0.72rem;color:#93C5FD;margin-top:6px;font-weight:600;">
                Please select a point within the BTP jurisdiction perimeter.
              </div>
            </div>
          `
        });
        outOfBoundsWin.open(mapInstance);
        setTimeout(() => outOfBoundsWin.close(), 6500);

        setOutOfBoundsToast({
          title: "⛔ Location Outside Bengaluru Limits",
          message: `Coordinates (${clickedLat}, ${clickedLng}) are outside Bengaluru city limits. ASTER operations cannot cater to incidents outside BTP jurisdiction.`
        });
        setTimeout(() => setOutOfBoundsToast(null), 6000);

        onLocationSelectRef.current({
          lat: clickedLat,
          lng: clickedLng,
          inBengaluru: false,
          error: `Selected location (${clickedLat}, ${clickedLng}) is outside Bengaluru city limits. ASTER only caters to the Bengaluru Metropolitan Area.`
        });
        return;
      }

      // 2. Inside Bengaluru: Attempt reverse geocoding via Google Maps Geocoder
      try {
        if (window.google.maps.Geocoder) {
          const geocoder = new window.google.maps.Geocoder();
          geocoder.geocode({ location: { lat: clickedLat, lng: clickedLng } }, (results, status) => {
            let googleAddress = null;
            if (status === "OK" && results && results[0]) {
              googleAddress = results[0].formatted_address;
            }
            if (onLocationSelectRef.current) {
              onLocationSelectRef.current({
                lat: clickedLat,
                lng: clickedLng,
                googleAddress,
                inBengaluru: true
              });
            }
          });
          return;
        }
      } catch (err) {
        console.warn("Geocoder error:", err);
      }

      if (onLocationSelectRef.current) {
        onLocationSelectRef.current({
          lat: clickedLat,
          lng: clickedLng,
          inBengaluru: true
        });
      }
    });

    return () => {
      if (window.google && window.google.maps && listener) {
        window.google.maps.event.removeListener(listener);
      }
    };
  }, [mapInstance]);

  // 5. Render Tactical Dispatch Mode Overlays
  useEffect(() => {
    if (!mapInstance || mode !== "tactical" || !window.google) return;

    // Clear previous tactical objects
    tacticalObjectsRef.current.forEach((obj) => obj.setMap(null));
    tacticalObjectsRef.current = [];

    if (!incident || !incident.lat || !incident.lng) return;

    mapInstance.panTo({ lat: incident.lat, lng: incident.lng });

    const infoWindow = new window.google.maps.InfoWindow();

    // Epicenter Pin
    const isHigh = incident.tier === "High";
    const isMed = incident.tier === "Medium";
    const incColor = isHigh ? "#B91C1C" : isMed ? "#D97706" : incident.tier ? "#15803D" : "#38BDF8";

    const incMarker = new window.google.maps.Marker({
      position: { lat: incident.lat, lng: incident.lng },
      map: mapInstance,
      title: incident.tier ? `INCIDENT EPICENTER (${incident.tier} IMPACT)` : "STAGED INCIDENT LOCATION",
      icon: {
        path: window.google.maps.SymbolPath.CIRCLE,
        scale: 12,
        fillColor: incColor,
        fillOpacity: 1,
        strokeColor: "#FFFFFF",
        strokeWeight: 3
      }
    });

    incMarker.addListener("click", () => {
      infoWindow.setContent(`
        <div style="font-family:'Segoe UI',sans-serif;color:#E2E8F0;background:#0F1729;padding:8px 12px;border-radius:6px;">
          <strong style="color:${incColor};font-size:0.95rem;">📍 ${incident.tier ? `${incident.tier} Impact Epicenter` : "Pinned Incident Location"}</strong><br>
          <div style="font-size:0.8rem;margin-top:4px;">
            <b>Lat:</b> ${incident.lat.toFixed(6)} | <b>Lng:</b> ${incident.lng.toFixed(6)}<br>
            <i>Click anywhere on the map to relocate pin</i>
          </div>
        </div>
      `);
      infoWindow.open(mapInstance, incMarker);
    });

    tacticalObjectsRef.current.push(incMarker);

    // 500m Cordon Ring (if triage has occurred)
    if (incident.tier) {
      const cordonCircle = new window.google.maps.Circle({
        strokeColor: incColor,
        strokeOpacity: 0.8,
        strokeWeight: 2,
        fillColor: incColor,
        fillOpacity: 0.12,
        map: mapInstance,
        center: { lat: incident.lat, lng: incident.lng },
        radius: 500
      });
      tacticalObjectsRef.current.push(cordonCircle);
    }

    // Barricade Markers
    barricades.forEach(b => {
      const bMarker = new window.google.maps.Marker({
        position: { lat: b.lat, lng: b.lng },
        map: mapInstance,
        title: "Barricade: " + b.name,
        icon: {
          path: "M 0 0 L 10 -18 L -10 -18 Z",
          scale: 1.2,
          fillColor: "#F59E0B",
          fillOpacity: 0.95,
          strokeColor: "#FFFFFF",
          strokeWeight: 1.5
        }
      });
      bMarker.addListener("click", () => {
        infoWindow.setContent(`
          <div style="font-family:'Segoe UI',sans-serif;color:#E2E8F0;background:#0F1729;padding:6px 10px;border-radius:6px;font-size:0.82rem;">
            <strong style="color:#FCD34D;">🚧 Barricade Perimeter</strong><br>
            Junction: <b>${b.name}</b><br>
            Road: ${b.road}<br>
            Purpose: ${b.reason}
          </div>
        `);
        infoWindow.open(mapInstance, bMarker);
      });
      tacticalObjectsRef.current.push(bMarker);
    });

    // Diversion Detour Polylines
    const detourColors = ["#38BDF8", "#C084FC", "#F472B6"];
    routes.forEach((r, idx) => {
      if (r.coords && r.coords.length > 1) {
        const polyline = new window.google.maps.Polyline({
          path: r.coords,
          geodesic: true,
          strokeColor: detourColors[idx % detourColors.length],
          strokeOpacity: 0.9,
          strokeWeight: 5,
          map: mapInstance
        });
        tacticalObjectsRef.current.push(polyline);
      }
    });

    // Officer Allocation Badges
    allocations.forEach(a => {
      const offMarker = new window.google.maps.Marker({
        position: { lat: a.latitude || a.lat || 12.9716, lng: a.longitude || a.lon || 77.5946 },
        map: mapInstance,
        title: `${a.junction}: ${a.allocated_officers} Officers`,
        label: {
          text: String(a.allocated_officers),
          color: "#FFFFFF",
          fontSize: "11px",
          fontWeight: "bold"
        },
        icon: {
          path: window.google.maps.SymbolPath.CIRCLE,
          scale: 14,
          fillColor: "#3B82F6",
          fillOpacity: 0.85,
          strokeColor: "#FFFFFF",
          strokeWeight: 1.5
        }
      });
      tacticalObjectsRef.current.push(offMarker);
    });

  }, [mapInstance, mode, incident?.lat, incident?.lng, incident?.tier, incident?.cause, incident?.corridor, barricades, routes, allocations]);

  return (
    <div style={{
      position: "relative",
      width: "100%",
      height: height || "100%",
      flex: height === "100%" ? 1 : undefined,
      minHeight: height === "100%" ? 0 : undefined,
      display: "flex",
      flexDirection: "column",
      borderRadius: "12px",
      overflow: "hidden",
      border: "1px solid rgba(59,130,246,0.3)",
      ...(style || {})
    }}>
      {/* Tactical Google Maps Search Bar */}
      {mode === "tactical" && (
        <div style={{
          position: "absolute",
          top: "12px",
          left: "12px",
          zIndex: 20,
          width: "360px",
          maxWidth: "calc(100% - 24px)"
        }}>
          <div style={{
            display: "flex",
            alignItems: "center",
            background: "rgba(15, 23, 41, 0.94)",
            backdropFilter: "blur(10px)",
            border: "1px solid rgba(59, 130, 246, 0.5)",
            borderRadius: "8px",
            boxShadow: "0 6px 20px rgba(0, 0, 0, 0.6)",
            overflow: "hidden"
          }}>
            <div style={{ padding: "0 10px", color: "#60A5FA", display: "flex", alignItems: "center" }}>
              🔍
            </div>
            <input
              ref={searchInputRef}
              type="text"
              placeholder="Search Bengaluru landmark, junction, road..."
              value={searchQuery}
              onChange={(e) => handleQueryChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  executeSearch(searchQuery);
                }
              }}
              onFocus={() => {
                if (predictions.length > 0) setShowPredictions(true);
              }}
              style={{
                flex: 1,
                background: "transparent",
                border: "none",
                outline: "none",
                color: "#F8FAFC",
                fontSize: "0.82rem",
                padding: "8px 0"
              }}
            />
            {searchQuery && (
              <button
                onClick={() => {
                  setSearchQuery("");
                  setPredictions([]);
                  setShowPredictions(false);
                }}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "var(--text-muted)",
                  cursor: "pointer",
                  padding: "0 8px",
                  fontSize: "0.85rem"
                }}
                title="Clear search query"
              >
                ✕
              </button>
            )}
            <button
              onClick={() => executeSearch(searchQuery)}
              style={{
                background: "rgba(59, 130, 246, 0.25)",
                border: "none",
                borderLeft: "1px solid rgba(59, 130, 246, 0.3)",
                color: "#60A5FA",
                cursor: "pointer",
                padding: "8px 12px",
                fontSize: "0.78rem",
                fontWeight: "600"
              }}
            >
              {isSearching ? "Searching..." : "Search"}
            </button>
          </div>

          {/* Autocomplete Suggestions Dropdown */}
          {showPredictions && predictions.length > 0 && (
            <div style={{
              marginTop: "4px",
              background: "rgba(15, 23, 41, 0.98)",
              backdropFilter: "blur(12px)",
              border: "1px solid rgba(59, 130, 246, 0.4)",
              borderRadius: "8px",
              boxShadow: "0 10px 30px rgba(0, 0, 0, 0.7)",
              overflow: "hidden"
            }}>
              {predictions.map((p) => (
                <div
                  key={p.place_id}
                  onClick={() => {
                    if (p.lat && p.lng) {
                      if (!isInBengaluru(p.lat, p.lng)) {
                        setOutOfBoundsToast({
                          title: "⛔ Location Outside Bengaluru",
                          message: `"${p.main_text || p.description}" is outside Bengaluru city limits. ASTER operations cannot cater to areas outside BTP jurisdiction.`
                        });
                        setTimeout(() => setOutOfBoundsToast(null), 6500);
                        if (onLocationSelect) {
                          onLocationSelect({
                            lat: p.lat,
                            lng: p.lng,
                            inBengaluru: false,
                            error: `"${p.main_text || p.description}" is outside Bengaluru city limits.`
                          });
                        }
                        return;
                      }

                      if (mapInstance) {
                        mapInstance.panTo({ lat: p.lat, lng: p.lng });
                        mapInstance.setZoom(14);
                      }
                      setSearchQuery(p.main_text || p.description);
                      setShowPredictions(false);
                      if (onLocationSelect) {
                        onLocationSelect({
                          lat: p.lat,
                          lng: p.lng,
                          googleAddress: p.description,
                          inBengaluru: true
                        });
                      }
                    } else {
                      executeSearch(p.description);
                    }
                  }}
                  style={{
                    padding: "8px 12px",
                    cursor: "pointer",
                    borderBottom: "1px solid rgba(255, 255, 255, 0.05)",
                    fontSize: "0.8rem",
                    color: "#E2E8F0",
                    transition: "background 0.15s ease"
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(59, 130, 246, 0.15)")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                >
                  <div style={{ fontWeight: "600", color: "#93C5FD" }}>
                    📍 {p.main_text || p.description}
                  </div>
                  {p.secondary_text && (
                    <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", marginTop: "2px" }}>
                      {p.secondary_text}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Hotspot Quick Chips */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "4px", marginTop: "6px" }}>
            {HOTSPOTS.map((h) => (
              <button
                key={h.name}
                onClick={() => handleHotspotClick(h)}
                style={{
                  background: "rgba(15, 23, 41, 0.85)",
                  backdropFilter: "blur(6px)",
                  border: "1px solid rgba(59, 130, 246, 0.3)",
                  borderRadius: "12px",
                  padding: "2px 8px",
                  fontSize: "0.68rem",
                  color: "#93C5FD",
                  cursor: "pointer",
                  fontWeight: "500"
                }}
                onMouseEnter={(e) => (e.currentTarget.style.borderColor = "#60A5FA")}
                onMouseLeave={(e) => (e.currentTarget.style.borderColor = "rgba(59, 130, 246, 0.3)")}
              >
                {h.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Control Panel */}
      <div style={{
        position: "absolute",
        top: "12px",
        right: "12px",
        background: "rgba(15, 23, 41, 0.92)",
        backdropFilter: "blur(8px)",
        border: "1px solid rgba(59,130,246,0.35)",
        borderRadius: "8px",
        padding: "8px 14px",
        color: "#E2E8F0",
        fontSize: "0.8rem",
        zIndex: 10,
        display: "flex",
        alignItems: "center",
        gap: "14px"
      }}>
        <label style={{ cursor: "pointer", display: "flex", alignItems: "center", gap: "6px", fontWeight: "600" }}>
          <input
            type="checkbox"
            checked={showTraffic}
            onChange={(e) => setShowTraffic(e.target.checked)}
          />
          <span style={{
            background: "rgba(34, 197, 94, 0.2)",
            color: "#86EFAC",
            padding: "2px 6px",
            borderRadius: "4px",
            fontSize: "0.7rem",
            fontWeight: "700",
            border: "1px solid rgba(34, 197, 94, 0.4)"
          }}>LIVE</span> Traffic Congestion
        </label>

        {mode === "density" && (
          <>
            <label style={{ cursor: "pointer", display: "flex", alignItems: "center", gap: "6px", fontWeight: "600" }}>
              <input
                type="checkbox"
                checked={showHotspots}
                onChange={(e) => setShowHotspots(e.target.checked)}
              />
              🔥 Disruption Hotspots
            </label>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", borderLeft: "1px solid rgba(255,255,255,0.12)", paddingLeft: "10px" }}>
              <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", fontWeight: "600" }}>Tiers:</span>
              <span style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: "0.72rem", color: "#FCA5A5", fontWeight: "600" }}>
                <span style={{ width: "9px", height: "9px", borderRadius: "50%", background: "#B91C1C", border: "1px solid #FECACA", display: "inline-block" }}></span> High
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: "0.72rem", color: "#FCD34D", fontWeight: "600" }}>
                <span style={{ width: "9px", height: "9px", borderRadius: "50%", background: "#D97706", border: "1px solid #FEF08A", display: "inline-block" }}></span> Med
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: "0.72rem", color: "#86EFAC", fontWeight: "600" }}>
                <span style={{ width: "9px", height: "9px", borderRadius: "50%", background: "#15803D", border: "1px solid #BBF7D0", display: "inline-block" }}></span> Low
              </span>
            </div>
          </>
        )}

        <div style={{ display: "flex", alignItems: "center", gap: "6px", borderLeft: "1px solid rgba(255,255,255,0.12)", paddingLeft: "10px" }}>
          <span style={{
            background: "rgba(59, 130, 246, 0.2)",
            color: "#93C5FD",
            padding: "2px 6px",
            borderRadius: "4px",
            fontSize: "0.7rem",
            fontWeight: "700",
            border: "1px solid rgba(59, 130, 246, 0.4)"
          }}>BTP BOUNDS</span>
          <span style={{ fontSize: "0.72rem", color: "#CBD5E1" }}>Bengaluru Limits Active</span>
        </div>
      </div>

      {/* Out of Bounds Warning Notification Banner */}
      {outOfBoundsToast && (
        <div style={{
          position: "absolute",
          top: "65px",
          left: "50%",
          transform: "translateX(-50%)",
          background: "linear-gradient(135deg, rgba(153, 27, 27, 0.95), rgba(30, 41, 59, 0.95))",
          border: "2px solid #EF4444",
          boxShadow: "0 12px 36px rgba(0,0,0,0.7)",
          color: "#FEE2E2",
          padding: "12px 20px",
          borderRadius: "10px",
          fontSize: "0.84rem",
          fontWeight: "600",
          zIndex: 50,
          display: "flex",
          alignItems: "center",
          gap: "12px",
          maxWidth: "520px",
          textAlign: "left"
        }}>
          <span style={{ fontSize: "1.4rem" }}>⛔</span>
          <div>
            <div style={{ fontWeight: "800", color: "#FCA5A5", fontSize: "0.9rem" }}>{outOfBoundsToast.title}</div>
            <div style={{ fontSize: "0.78rem", color: "#FECACA", marginTop: "2px", lineHeight: "1.35" }}>
              {outOfBoundsToast.message}
            </div>
          </div>
          <button
            onClick={() => setOutOfBoundsToast(null)}
            style={{
              background: "transparent",
              border: "none",
              color: "#FCA5A5",
              cursor: "pointer",
              padding: "4px",
              marginLeft: "auto",
              fontSize: "1rem"
            }}
          >
            ✕
          </button>
        </div>
      )}

      {authError && (
        <div style={{
          position: "absolute",
          top: 0, left: 0, right: 0, bottom: 0,
          background: "rgba(15, 23, 41, 0.95)",
          color: "#F8FAFC",
          padding: "32px",
          zIndex: 99,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          textAlign: "center"
        }}>
          <h3 style={{ color: "#FCA5A5", fontSize: "1.2rem", marginBottom: "8px" }}>⚠️ Google Maps Key Needs Activation</h3>
          <p style={{ color: "#94A3B8", maxWidth: "480px", fontSize: "0.88rem" }}>
            The API key is recognized. Please ensure <strong>Maps JavaScript API</strong> is enabled in your Google Cloud Console.
          </p>
        </div>
      )}

      <div ref={mapRef} style={{ width: "100%", height: "100%", flex: 1, minHeight: 0, background: "#0F1729" }} />
    </div>
  );
}
