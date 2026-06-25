import React, { useState, useEffect, useRef } from 'react';
import { 
  MapPin, 
  Search, 
  RotateCcw, 
  Activity, 
  Navigation, 
  Clock, 
  AlertTriangle, 
  CheckCircle, 
  ShieldAlert,
  Info,
  Compass,
  ArrowRight,
  TrendingUp,
  LayoutDashboard,
  Route,
  Activity as TrafficIcon,
  Skull,
  Wrench,
  AlertOctagon,
  Bus,
  BarChart3,
  Settings as SettingsIcon,
  HelpCircle,
  Car
} from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './App.css';

const API_BASE = 'http://localhost:5000/api';

const BUS_DETAILS = {
  "500D": { timings: "06:00 AM - 10:30 PM", frequency: "Every 10 mins", startHour: 6, endHour: 22.5 },
  "401K": { timings: "06:30 AM - 09:45 PM", frequency: "Every 15 mins", startHour: 6.5, endHour: 21.75 },
  "276": { timings: "07:00 AM - 09:00 PM", frequency: "Every 20 mins", startHour: 7, endHour: 21 },
  "500A": { timings: "06:00 AM - 10:00 PM", frequency: "Every 12 mins", startHour: 6, endHour: 22 },
  "365": { timings: "05:30 AM - 11:00 PM", frequency: "Every 8 mins", startHour: 5.5, endHour: 23 },
  "502F": { timings: "07:15 AM - 09:30 PM", frequency: "Every 18 mins", startHour: 7.25, endHour: 21.5 }
};

const getBusAvailability = (busNum) => {
  const info = BUS_DETAILS[busNum];
  if (!info) return { active: false, status: "Unknown Availability" };
  
  const now = new Date();
  const currentHour = now.getHours() + now.getMinutes() / 60;
  
  if (currentHour >= info.startHour && currentHour <= info.endHour) {
    return { active: true, status: `Active Now (${info.frequency})` };
  } else {
    return { active: false, status: `Offline (Resumes at ${info.timings.split(' - ')[0]})` };
  }
};

export default function App() {
  const [nodes, setNodes] = useState([]);
  const [edges, setEdges] = useState([]);
  
  const [source, setSource] = useState('');
  const [destination, setDestination] = useState('');
  const [sourceInput, setSourceInput] = useState('');
  const [destInput, setDestInput] = useState('');
  
  const [sourceSuggestions, setSourceSuggestions] = useState([]);
  const [destSuggestions, setDestSuggestions] = useState([]);
  
  const [routesData, setRoutesData] = useState(null);
  const [selectedRouteType, setSelectedRouteType] = useState('shortest'); // 'shortest', 'fastest', 'cheapest'
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [simSearchQuery, setSimSearchQuery] = useState('');
  
  // Mock/actual search history list
  const [searchHistory, setSearchHistory] = useState([]);

  const mapRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const layersRef = useRef({
    roads: [],
    routes: [],
    nodes: []
  });

  // Load initial graph data (No pre-routes)
  useEffect(() => {
    fetchGraphData();
  }, []);

  // Leaflet Map Initialization
  useEffect(() => {
    if (!mapRef.current || mapInstanceRef.current) return;
    
    // Initialize map centered around North Bangalore
    const map = L.map(mapRef.current, {
      center: [13.0200, 77.6000],
      zoom: 13,
      zoomControl: false,
      attributionControl: false
    });
    
    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      maxZoom: 19
    }).addTo(map);
    
    mapInstanceRef.current = map;
    
    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  // Map Click Listener to select locations anywhere in Bangalore
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    
    const onMapClick = (e) => {
      const { lat, lng } = e.latlng;
      
      // 1. Check if user clicked close to an existing node in graph to snap to it
      let closestNode = null;
      let minDistance = Infinity;
      
      nodes.forEach(node => {
        if (node.lat === undefined || node.lng === undefined) return;
        const d = Math.sqrt(Math.pow(node.lat - lat, 2) + Math.pow(node.lng - lng, 2));
        if (d < minDistance) {
          minDistance = d;
          closestNode = node;
        }
      });
      
      let selectedNode = null;
      // If clicking very close to a node (approx 200m / 0.002 degrees), snap to it
      if (closestNode && minDistance < 0.002) {
        selectedNode = closestNode;
      } else {
        // Otherwise, create a custom location pin anywhere in Bangalore!
        const customId = `custom_${Date.now()}`;
        selectedNode = {
          id: customId,
          label: `Location (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
          lat: lat,
          lng: lng
        };
        // Add custom node to state so map rendering and route API can resolve it
        setNodes(prev => [...prev.filter(n => !n.id.startsWith('custom_') || n.id === source), selectedNode]);
      }
      
      if (!selectedNode) return;
      
      if (!source) {
        setSource(selectedNode.id);
        setSourceInput(selectedNode.label);
      } else if (!destination && source !== selectedNode.id) {
        setDestination(selectedNode.id);
        setDestInput(selectedNode.label);
        
        const sourceNode = source.startsWith('custom_') ? nodes.find(n => n.id === source) : source;
        calculateRoutes(sourceNode || source, selectedNode);
        
        setSearchHistory(prev => {
          const next = prev.filter(h => !(h.source === source && h.destination === selectedNode.id));
          return [{ source, destination: selectedNode.id }, ...next].slice(0, 5);
        });
      } else {
        setSource(selectedNode.id);
        setSourceInput(selectedNode.label);
        setDestination('');
        setDestInput('');
        setRoutesData(null);
      }
    };
    
    map.on('click', onMapClick);
    
    return () => {
      map.off('click', onMapClick);
    };
  }, [nodes, source, destination]);

  // Sync state data (markers, edges, active routes) with Leaflet
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    
    // Clear existing leaflet layers
    layersRef.current.roads.forEach(l => map.removeLayer(l));
    layersRef.current.routes.forEach(l => map.removeLayer(l));
    layersRef.current.nodes.forEach(l => map.removeLayer(l));
    layersRef.current.roads = [];
    layersRef.current.routes = [];
    layersRef.current.nodes = [];
    
    // 1. Draw road segments
    if (routesData) {
      edges.forEach(edge => {
        if (!edge.geometry) return;
        
        let color = 'rgba(255, 255, 255, 0.2)';
        let weight = 4;
        let dashArray = null;
        
        if (edge.status === 'closed') {
          color = '#ef4444';
          dashArray = '6, 6';
        } else if (edge.status === 'under_construction') {
          color = '#f97316';
          dashArray = '6, 6';
        } else {
          if (edge.traffic === 'heavy') color = '#dc2626';
          else if (edge.traffic === 'moderate') color = '#d97706';
          else color = 'rgba(255, 255, 255, 0.25)';
        }
        
        const onClick = () => handleMapRoadClick(edge.u, edge.v, edge.status);
        
        // Large transparent outer road for hover/click ease
        const outerPoly = L.polyline(edge.geometry, {
          color: 'transparent',
          weight: 16
        }).addTo(map);
        outerPoly.on('click', onClick);
        
        // Visible road line
        const poly = L.polyline(edge.geometry, {
          color: color,
          weight: weight,
          dashArray: dashArray,
          opacity: edge.status === 'closed' ? 0.6 : 0.8,
          className: `road-link-line ${edge.status}`
        }).addTo(map);
        poly.on('click', onClick);
        poly.bindTooltip(`${edge.name} (${edge.traffic} traffic)`, { sticky: true, className: 'map-tooltip' });
        
        layersRef.current.roads.push(outerPoly, poly);
        
        // Add mid-point markers for closures or construction
        if (edge.status !== 'open') {
          const midIdx = Math.floor(edge.geometry.length / 2);
          const midCoord = edge.geometry[midIdx];
          
          const html = edge.status === 'closed'
            ? `<div class="map-mid-indicator closed" title="Road Closed: click to toggle">✕</div>`
            : `<div class="map-mid-indicator construction" title="Construction: click to toggle">▲</div>`;
            
          const midMarker = L.marker(midCoord, {
            icon: L.divIcon({
              html: html,
              className: 'map-mid-marker',
              iconSize: [22, 22],
              iconAnchor: [11, 11]
            })
          }).addTo(map);
          
          midMarker.on('click', onClick);
          layersRef.current.roads.push(midMarker);
        }
      });
    }
    
    // 2. Draw active routing lines
    if (routesData) {
      ['shortest', 'fastest', 'cheapest'].forEach(type => {
        const route = routesData[type];
        if (!route || !route.geometry) return;
        
        const isActive = selectedRouteType === type;
        let color = '#3b82f6';
        if (type === 'fastest') color = '#10b981';
        if (type === 'cheapest') color = '#8b5cf6';
        
        const outerPoly = L.polyline(route.geometry, {
          color: color,
          weight: isActive ? 12 : 8,
          opacity: isActive ? 0.35 : 0.05
        }).addTo(map);
        
        const poly = L.polyline(route.geometry, {
          color: color,
          weight: isActive ? 6 : 3.5,
          opacity: isActive ? 0.95 : 0.25,
          className: `route-polyline ${type} ${isActive ? 'active' : ''}`
        }).addTo(map);
        
        const setRoute = () => setSelectedRouteType(type);
        poly.on('click', setRoute);
        outerPoly.on('click', setRoute);
        
        layersRef.current.routes.push(outerPoly, poly);
      });
    }
    
    // 3. Draw nodes (landmarks)
    nodes.forEach(node => {
      if (node.lat === undefined || node.lng === undefined) return;
      
      const isSource = node.id === source;
      const isDest = node.id === destination;
      const currentRoute = routesData ? routesData[selectedRouteType] : null;
      const isInRoute = currentRoute && currentRoute.path && currentRoute.path.includes(node.id);
      
      if (!isSource && !isDest && !isInRoute) {
        return;
      }
      
      let html = '';
      if (isSource) {
        html = `
          <div class="custom-pin-node source">
            <div class="pin-bubble">START PIN</div>
            <div class="pin-marker source"></div>
            <div class="pin-shadow"></div>
          </div>
        `;
      } else if (isDest) {
        html = `
          <div class="custom-pin-node dest">
            <div class="pin-bubble dest">END PIN</div>
            <div class="pin-marker dest"></div>
            <div class="pin-shadow"></div>
          </div>
        `;
      } else if (node.type === 'hospital') {
        html = `
          <div class="custom-circle-node hospital">
            <div class="node-dot hospital" style="background: #fee2e2; border-color: #ef4444; color: #ef4444; font-size: 8px; font-weight: bold; line-height: 10px; text-align: center; box-shadow: 0 0 8px rgba(239, 68, 68, 0.4)">✚</div>
            <div class="node-label hospital-label">${node.label}</div>
          </div>
        `;
      } else if (node.type === 'petrol_pump') {
        html = `
          <div class="custom-circle-node petrol-pump">
            <div class="node-dot petrol-pump" style="background: #fef9c3; border-color: #eab308; color: #eab308; font-size: 8px; font-weight: bold; line-height: 10px; text-align: center; box-shadow: 0 0 8px rgba(234, 179, 8, 0.4)">⛽</div>
            <div class="node-label petrol-label">${node.label}</div>
          </div>
        `;
      } else {
        const dotColor = isInRoute 
          ? (selectedRouteType === 'shortest' ? '#3b82f6' : selectedRouteType === 'fastest' ? '#10b981' : '#8b5cf6')
          : 'rgba(255, 255, 255, 0.4)';
          
        html = `
          <div class="custom-circle-node">
            <div class="node-dot" style="background: ${dotColor}; box-shadow: 0 0 8px ${dotColor}"></div>
            <div class="node-label">${node.label}</div>
          </div>
        `;
      }
      
      const marker = L.marker([node.lat, node.lng], {
        icon: L.divIcon({
          html: html,
          className: `map-marker-container ${isSource ? 'source' : isDest ? 'dest' : 'standard'}`,
          iconSize: isSource || isDest ? [100, 60] : [80, 20],
          iconAnchor: isSource || isDest ? [50, 48] : [40, 10]
        })
      }).addTo(map);
      
      marker.on('click', () => {
        if (!source) {
          setSource(node.id);
          setSourceInput(node.label);
        } else if (!destination && source !== node.id) {
          setDestination(node.id);
          setDestInput(node.label);
          calculateRoutes(source, node.id);
          setSearchHistory(prev => {
            const next = prev.filter(h => !(h.source === source && h.destination === node.id));
            return [{ source, destination: node.id }, ...next].slice(0, 5);
          });
        } else {
          setSource(node.id);
          setSourceInput(node.label);
          setDestination('');
          setDestInput('');
          setRoutesData(null);
        }
      });
      
      layersRef.current.nodes.push(marker);
    });
    
  }, [nodes, edges, routesData, selectedRouteType, source, destination]);

  const fetchGraphData = async () => {
    try {
      const res = await fetch(`${API_BASE}/graph`);
      const data = await res.json();
      if (data.nodes) setNodes(data.nodes);
      if (data.edges) setEdges(data.edges);
    } catch (err) {
      console.error("Error loading graph:", err);
      setError('Could not connect to route simulator backend.');
    }
  };

  const calculateRoutes = async (src, dest) => {
    setLoading(true);
    setError('');
    
    const srcPayload = typeof src === 'string' && src.startsWith('custom_') ? nodes.find(n => n.id === src) : src;
    const destPayload = typeof dest === 'string' && dest.startsWith('custom_') ? nodes.find(n => n.id === dest) : dest;
    
    try {
      const res = await fetch(`${API_BASE}/route`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: srcPayload, destination: destPayload })
      });
      const data = await res.json();
      if (res.ok) {
        setRoutesData(data);
      } else {
        setError(data.error || 'Failed to calculate routes.');
      }
    } catch (err) {
      console.error("Error calculating routes:", err);
      setError('Error communicating with routing engine.');
    } finally {
      setLoading(false);
    }
  };

  const handleSourceChange = (e) => {
    const val = e.target.value;
    setSourceInput(val);
    if (val.trim().length > 0) {
      const matches = nodes.filter(n => 
        n.label.toLowerCase().includes(val.toLowerCase())
      );
      setSourceSuggestions(matches);
    } else {
      setSourceSuggestions([]);
    }
  };

  const handleDestChange = (e) => {
    const val = e.target.value;
    setDestInput(val);
    if (val.trim().length > 0) {
      const matches = nodes.filter(n => 
        n.label.toLowerCase().includes(val.toLowerCase()) && n.id !== source
      );
      setDestSuggestions(matches);
    } else {
      setDestSuggestions([]);
    }
  };

  const selectSource = (node) => {
    setSource(node.id);
    setSourceInput(node.label);
    setSourceSuggestions([]);
  };

  const selectDest = (node) => {
    setDestination(node.id);
    setDestInput(node.label);
    setDestSuggestions([]);
  };

  const handlePOISuggestion = (poiId) => {
    const node = nodes.find(n => n.id === poiId);
    if (node) {
      setDestination(node.id);
      setDestInput(node.label);
      if (source) {
        calculateRoutes(source, node.id);
        setSearchHistory(prev => {
          const next = prev.filter(h => !(h.source === source && h.destination === node.id));
          return [{ source, destination: node.id }, ...next].slice(0, 5);
        });
      }
    }
  };

  const handleHistoryClick = (histSource, histDest) => {
    setSource(histSource);
    setSourceInput(histSource);
    setDestination(histDest);
    setDestInput(histDest);
    calculateRoutes(histSource, histDest);
  };

  const handleSearch = (e) => {
    if (e) e.preventDefault();
    if (!source || !destination) {
      setError('Please enter and select valid locations.');
      return;
    }
    if (source === destination) {
      setError('Source and Destination cannot be the same.');
      return;
    }
    calculateRoutes(source, destination);
    setSearchHistory(prev => {
      const next = prev.filter(h => !(h.source === source && h.destination === destination));
      return [{ source, destination }, ...next].slice(0, 5);
    });
  };

  const handleSetRoadStatus = async (u, v, status) => {
    try {
      const res = await fetch(`${API_BASE}/toggle-road`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ u, v, status })
      });
      if (res.ok) {
        await fetchGraphData();
        if (source && destination) {
          await calculateRoutes(source, destination);
        }
      }
    } catch (err) {
      console.error("Error setting road status:", err);
    }
  };

  const handleSetRoadTraffic = async (u, v, traffic) => {
    try {
      const res = await fetch(`${API_BASE}/toggle-traffic`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ u, v, traffic })
      });
      if (res.ok) {
        await fetchGraphData();
        if (source && destination) {
          await calculateRoutes(source, destination);
        }
      }
    } catch (err) {
      console.error("Error setting road traffic:", err);
    }
  };

  // Map clicks cycle statuses: open -> closed -> under_construction -> open
  const handleMapRoadClick = async (u, v, currentStatus) => {
    let nextStatus = 'open';
    if (currentStatus === 'open') nextStatus = 'closed';
    else if (currentStatus === 'closed') nextStatus = 'under_construction';
    await handleSetRoadStatus(u, v, nextStatus);
  };

  const handleReset = async () => {
    try {
      const res = await fetch(`${API_BASE}/reset`, { method: 'POST' });
      if (res.ok) {
        await fetchGraphData();
        if (source && destination) {
          await calculateRoutes(source, destination);
        } else {
          setRoutesData(null);
        }
      }
    } catch (err) {
      console.error("Error resetting system:", err);
    }
  };

  // Incident counters for sidebar badges
  const closedCount = edges.filter(e => e.status === 'closed').length;
  const constructionCount = edges.filter(e => e.status === 'under_construction').length;
  const incidentsCount = closedCount + constructionCount;

  // Extract current selection data
  const currentRoute = routesData ? routesData[selectedRouteType] : null;

  return (
    <div className="app-container">
      
      {/* 1. LEFT SIDEBAR */}
      <aside className="sidebar">
        <div>
          {/* Logo Section */}
          <div className="logo-section-container" style={{ display: 'flex', flexDirection: 'column', gap: '2px', marginBottom: '20px', paddingLeft: '8px' }}>
            <div className="logo-section" style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0, padding: 0 }}>
              <div className="logo-icon-wrapper" style={{ color: 'var(--theme-green)' }}>
                <Navigation size={28} strokeWidth={2.5} />
              </div>
              <span className="logo-text" style={{ fontSize: '1.6rem', fontWeight: '800', letterSpacing: '-0.5px', color: '#0f172a' }}>RouteIQ</span>
            </div>
            <span className="logo-subtext" style={{ fontSize: '0.62rem', fontWeight: '700', color: '#64748b', letterSpacing: '0.5px', textTransform: 'uppercase', marginTop: '1px' }}>
              SMARTER ROUTES. BETTER JOURNEYS.
            </span>
          </div>

          {/* Integrated Search Console */}
          <div className="search-console-wrapper">
            <form onSubmit={handleSearch}>
              {/* From Input */}
              <div className="search-input-group">
                <label className="input-label">From</label>
                <div className="search-input-wrapper">
                  <MapPin size={14} className="input-icon source-icon" />
                  <input 
                    type="text" 
                    placeholder="Enter start location..." 
                    className="text-input" 
                    value={sourceInput}
                    onChange={handleSourceChange}
                    onFocus={() => {
                      if (sourceInput.trim().length === 0) {
                        setSourceSuggestions(nodes);
                      }
                    }}
                  />
                  {sourceInput && (
                    <button type="button" className="input-clear-btn" onClick={() => {
                      setSource('');
                      setSourceInput('');
                      setSourceSuggestions([]);
                      setNodes(prev => prev.filter(n => !n.id.startsWith('custom_')));
                      setRoutesData(null);
                    }}>✕</button>
                  )}
                </div>
                {sourceSuggestions.length > 0 && (
                  <div className="suggestions-dropdown">
                    {sourceSuggestions.map(n => (
                      <div 
                        key={n.id} 
                        className="suggestion-item"
                        onClick={() => selectSource(n)}
                      >
                        <MapPin size={12} style={{ marginRight: '6px', color: '#64748b' }} />
                        <span>{n.label}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* To Input */}
              <div className="search-input-group">
                <label className="input-label">To</label>
                <div className="search-input-wrapper">
                  <MapPin size={14} className="input-icon dest-icon" />
                  <input 
                    type="text" 
                    placeholder="Enter destination..." 
                    className="text-input" 
                    value={destInput}
                    onChange={handleDestChange}
                    onFocus={() => {
                      if (destInput.trim().length === 0) {
                        setDestSuggestions(nodes.filter(n => n.id !== source));
                      }
                    }}
                  />
                  {destInput && (
                    <button type="button" className="input-clear-btn" onClick={() => {
                      setDestination('');
                      setDestInput('');
                      setDestSuggestions([]);
                      setNodes(prev => prev.filter(n => !n.id.startsWith('custom_') || n.id === source));
                      setRoutesData(null);
                    }}>✕</button>
                  )}
                </div>
                {destSuggestions.length > 0 && (
                  <div className="suggestions-dropdown">
                    {destSuggestions.map(n => (
                      <div 
                        key={n.id} 
                        className="suggestion-item"
                        onClick={() => selectDest(n)}
                      >
                        <MapPin size={12} style={{ marginRight: '6px', color: '#64748b' }} />
                        <span>{n.label}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button type="submit" className="btn-search" disabled={loading} style={{ marginTop: '12px' }}>
                <Search size={14} />
                {loading ? 'Searching...' : 'Search Route'}
              </button>
            </form>

            {/* Quick Category Suggestions */}
            <div className="poi-suggestions-section">
              <span className="section-title">Hospitals on Way</span>
              <div className="suggestion-chips-grid">
                {nodes.filter(n => n.type === 'hospital').map(node => (
                  <button 
                    key={node.id} 
                    type="button" 
                    className="suggestion-chip hospital-chip"
                    onClick={() => handlePOISuggestion(node.id)}
                  >
                    ✚ {node.label.replace(' Hospital', '')}
                  </button>
                ))}
              </div>

              <span className="section-title" style={{ marginTop: '14px' }}>Petrol Pumps nearby</span>
              <div className="suggestion-chips-grid">
                {nodes.filter(n => n.type === 'petrol_pump').map(node => (
                  <button 
                    key={node.id} 
                    type="button" 
                    className="suggestion-chip pump-chip"
                    onClick={() => handlePOISuggestion(node.id)}
                  >
                    ⛽ {node.label.replace(' Petrol Pump', '')}
                  </button>
                ))}
              </div>
            </div>

            {/* Travel History */}
            <div className="travel-history-section">
              <span className="section-title">Travel History</span>
              <div className="history-list">
                {searchHistory.map((item, idx) => (
                  <div 
                    key={idx} 
                    className="history-item"
                    onClick={() => handleHistoryClick(item.source, item.destination)}
                  >
                    <Clock size={12} className="history-icon" />
                    <div className="history-info">
                      <span className="history-path">{item.source} → {item.destination}</span>
                    </div>
                  </div>
                ))}
                {searchHistory.length === 0 && (
                  <div className="history-empty">No recent searches</div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Sidebar Footer City Illustration */}
        <div className="sidebar-footer">
          <svg viewBox="0 0 200 80" className="city-illustration">
            <rect x="15" y="30" width="20" height="40" fill="#e2e8f0" rx="1" />
            <rect x="40" y="15" width="25" height="55" fill="#cbd5e1" rx="2" />
            <rect x="70" y="25" width="30" height="45" fill="#e2e8f0" rx="2" />
            <rect x="105" y="10" width="22" height="60" fill="#cbd5e1" rx="2" />
            <rect x="132" y="35" width="25" height="35" fill="#e2e8f0" rx="1" />
            <rect x="162" y="20" width="20" height="50" fill="#cbd5e1" rx="2" />
            <line x1="52.5" y1="5" x2="52.5" y2="15" stroke="#cbd5e1" strokeWidth="1.5" />
            <line x1="116" y1="2" x2="116" y2="10" stroke="#cbd5e1" strokeWidth="1.5" />
            <line x1="0" y1="70" x2="200" y2="70" stroke="#94a3b8" strokeWidth="1.5" />
            <circle cx="30" cy="65" r="8" fill="#10b981" opacity="0.3" />
            <circle cx="85" cy="66" r="6" fill="#10b981" opacity="0.25" />
            <circle cx="150" cy="64" r="9" fill="#10b981" opacity="0.35" />
            <line x1="30" y1="65" x2="30" y2="70" stroke="#94a3b8" strokeWidth="1" />
            <line x1="85" y1="66" x2="85" y2="70" stroke="#94a3b8" strokeWidth="1" />
            <line x1="150" y1="64" x2="150" y2="70" stroke="#94a3b8" strokeWidth="1" />
          </svg>
        </div>
      </aside>

      {/* 2. MAIN APP BODY */}
      <main className="app-body">
        
        {/* Center Panel (Interactive Map & Explanation Banner) */}
        <section className="center-panel">
          
          {/* Map Container */}
          <div className="map-container">
            {/* Floating Legend Panel (Top-Left) */}
            <div className="map-floating-legend">
              <div 
                className={`legend-route-item ${selectedRouteType === 'shortest' ? 'active' : ''}`}
                onClick={() => setSelectedRouteType('shortest')}
              >
                <div className="legend-route-dot shortest"></div>
                <div className="legend-route-info">
                  <span className="legend-route-name">Shortest Route</span>
                  <span className="legend-route-stats">
                    {routesData?.shortest ? `${routesData.shortest.distance} km • ${routesData.shortest.time} min` : '—'}
                  </span>
                </div>
              </div>

              <div 
                className={`legend-route-item ${selectedRouteType === 'fastest' ? 'active' : ''}`}
                onClick={() => setSelectedRouteType('fastest')}
              >
                <div className="legend-route-dot fastest"></div>
                <div className="legend-route-info">
                  <span className="legend-route-name">Fastest Route</span>
                  <span className="legend-route-stats">
                    {routesData?.fastest ? `${routesData.fastest.distance} km • ${routesData.fastest.time} min` : '—'}
                  </span>
                </div>
              </div>

              <div 
                className={`legend-route-item ${selectedRouteType === 'cheapest' ? 'active' : ''}`}
                onClick={() => setSelectedRouteType('cheapest')}
              >
                <div className="legend-route-dot cheapest"></div>
                <div className="legend-route-info">
                  <span className="legend-route-name">Cheapest Route</span>
                  <span className="legend-route-stats">
                    {routesData?.cheapest ? `Transit • ${routesData.cheapest.time} min` : '—'}
                  </span>
                </div>
              </div>

              <div className="legend-separator"></div>

              <div className="legend-status-item">
                <span style={{ color: 'var(--color-closed)', fontWeight: 'bold', fontSize: '12px' }}>✕</span>
                <span>Road Closed</span>
              </div>

              <div className="legend-status-item">
                <span style={{ color: 'var(--color-construction)', fontWeight: 'bold', fontSize: '12px' }}>▲</span>
                <span>Under Construction</span>
              </div>
            </div>

            {/* Floating Controls (Top-Right) */}
            <div className="map-floating-controls">
              <div className="map-control-btn" title="Align Compass" onClick={() => mapInstanceRef.current?.setView([13.0200, 77.6000], 13, { animate: true })}><Compass size={18} /></div>
              <div className="map-control-btn" style={{ fontWeight: 'bold', fontSize: '18px' }} title="Zoom In" onClick={() => mapInstanceRef.current?.zoomIn()}>+</div>
              <div className="map-control-btn" style={{ fontWeight: 'bold', fontSize: '18px' }} title="Zoom Out" onClick={() => mapInstanceRef.current?.zoomOut()}>-</div>
              <div className="map-control-btn" title="Center Location" onClick={() => {
                if (routesData && routesData[selectedRouteType] && routesData[selectedRouteType].geometry && routesData[selectedRouteType].geometry.length > 0) {
                  mapInstanceRef.current?.fitBounds(routesData[selectedRouteType].geometry);
                } else {
                  mapInstanceRef.current?.setView([13.0200, 77.6000], 13, { animate: true });
                }
              }}><Navigation size={16} /></div>
            </div>

            {/* Leaflet Map Div */}
            <div ref={mapRef} className="leaflet-map-container" style={{ width: '100%', height: '100%', outline: 'none' }}></div>
          </div>

          {/* Banner under map: "Why This Route?" (Matches mockup layout) */}
          {routesData && (
            <div className="why-route-card">
              <div className="why-route-icon">
                <Info size={18} />
              </div>
              <div className="why-route-content">
                <h4 className="why-route-title">Why this route?</h4>
                <div className="why-route-desc">
                  {routesData.shortest && routesData.fastest && routesData.shortest.time > routesData.fastest.time ? (
                    <div style={{ marginBottom: '4px' }}>
                      • The fastest route saves you {Math.round(routesData.shortest.time - routesData.fastest.time)} mins compared to shortest route.
                    </div>
                  ) : (
                    <div style={{ marginBottom: '4px' }}>
                      • The shortest route offers the best path as traffic levels are currently low.
                    </div>
                  )}
                  {routesData.cheapest && routesData.fastest && (
                    <div>
                      • The cheapest route saves ₹{Math.round(routesData.fastest.distance * 12 - routesData.cheapest.fare)} compared to fastest route.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Right Panel: Route Comparison, Bus Stops, Road Simulator */}
        <section className="right-panel">
          
          {/* A. ROUTE COMPARISON TABLE CARD */}
          <div className="card">
            <h3 className="card-title">
              <Activity size={16} className="text-secondary" />
              Route Comparison
            </h3>
            
            <div className="comparison-table-wrapper">
              <table className="comparison-table">
                <thead>
                  <tr>
                    <th>Metric</th>
                    <th className="col-shortest" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '3px' }}>
                      <MapPin size={12} />
                      Shortest
                    </th>
                    <th className="col-fastest">
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '3px' }}>
                        <Car size={12} />
                        Fastest
                      </div>
                    </th>
                    <th className="col-cheapest" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '3px' }}>
                      <Bus size={12} />
                      Cheapest
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Distance</td>
                    <td className="col-shortest">{routesData?.shortest ? `${routesData.shortest.distance} km` : '—'}</td>
                    <td className="col-fastest">{routesData?.fastest ? `${routesData.fastest.distance} km` : '—'}</td>
                    <td className="col-cheapest">{routesData?.cheapest ? `${Math.round(routesData.shortest?.distance * 1.15 * 10) / 10} km` : '—'}</td>
                  </tr>
                  <tr>
                    <td>Time</td>
                    <td>{routesData?.shortest ? `${routesData.shortest.time} min` : '—'}</td>
                    <td className="traffic-light">{routesData?.fastest ? `${routesData.fastest.time} min` : '—'}</td>
                    <td>{routesData?.cheapest ? `${routesData.cheapest.time} min` : '—'}</td>
                  </tr>
                  <tr>
                    <td>Est. Cost</td>
                    <td>₹{routesData?.shortest ? Math.round(routesData.shortest.distance * 3) : '—'}</td>
                    <td>₹{routesData?.fastest ? Math.round(routesData.fastest.distance * 5) : '—'}</td>
                    <td className="col-cheapest">₹{routesData?.cheapest?.fare || '—'}</td>
                  </tr>
                  <tr>
                    <td>Traffic</td>
                    <td>
                      <span className={
                        routesData?.shortest?.traffic === 'heavy' ? 'traffic-heavy' :
                        routesData?.shortest?.traffic === 'moderate' ? 'traffic-moderate' : 'traffic-light'
                      }>
                        {routesData?.shortest ? routesData.shortest.traffic.charAt(0).toUpperCase() + routesData.shortest.traffic.slice(1) : '—'}
                      </span>
                    </td>
                    <td>
                      <span className={
                        routesData?.fastest?.traffic === 'heavy' ? 'traffic-heavy' :
                        routesData?.fastest?.traffic === 'moderate' ? 'traffic-moderate' : 'traffic-light'
                      }>
                        {routesData?.fastest ? routesData.fastest.traffic.charAt(0).toUpperCase() + routesData.fastest.traffic.slice(1) : '—'}
                      </span>
                    </td>
                    <td className="traffic-light">Light</td>
                  </tr>
                  <tr>
                    <td>Toll</td>
                    <td>{routesData?.shortest ? 'Yes' : '—'}</td>
                    <td>{routesData?.fastest ? 'Yes' : '—'}</td>
                    <td>No</td>
                  </tr>
                  <tr>
                    <td>No. of Turns</td>
                    <td>{routesData?.shortest ? Math.max(1, routesData.shortest.path.length - 2) : '—'}</td>
                    <td>{routesData?.fastest ? Math.max(1, routesData.fastest.path.length - 2) : '—'}</td>
                    <td>{routesData?.cheapest ? Math.max(1, routesData.cheapest.bus_stops.length - 2) : '—'}</td>
                  </tr>
                  <tr>
                    <td style={{ borderBottom: 'none' }}>Roads</td>
                    <td style={{ borderBottom: 'none', fontSize: '0.72rem' }}>
                      {routesData?.shortest ? `Via ${routesData.shortest.roads_used[0]?.replace(' Segment', '').replace(' Road', '').replace(' Link', '') || 'Lodi Rd'}` : '—'}
                    </td>
                    <td style={{ borderBottom: 'none', fontSize: '0.72rem' }}>
                      {routesData?.fastest ? `Via ${routesData.fastest.roads_used[0]?.replace(' Segment', '').replace(' Road', '').replace(' Link', '') || 'Ring Rd'}` : '—'}
                    </td>
                    <td style={{ borderBottom: 'none', fontSize: '0.72rem' }}>
                      Via INA
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            
            <button className="btn-full-comparison" onClick={handleReset}>
              Reset Simulation State
            </button>
          </div>

          {/* B. CHEAPEST ROUTE - BUS DETAILS CARD */}
          <div className="card">
            <h3 className="card-title">
              <Bus size={16} className="text-secondary" />
              Cheapest Route - Bus Details
            </h3>
            
            {routesData?.cheapest && routesData.cheapest.bus_numbers && routesData.cheapest.bus_numbers.length > 0 && (
              <div className="bus-routes-info-section" style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '16px', background: '#f5f3ff', border: '1px solid #ddd6fe', padding: '12px', borderRadius: '10px' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 'bold', color: '#7c3aed', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Operational Buses</span>
                {routesData.cheapest.bus_numbers.map(busNum => {
                  const details = BUS_DETAILS[busNum] || { timings: "06:00 AM - 10:00 PM", frequency: "Every 15 mins" };
                  const availability = getBusAvailability(busNum);
                  return (
                    <div key={busNum} style={{ display: 'flex', flexDirection: 'column', gap: '4px', background: '#ffffff', padding: '10px', borderRadius: '8px', border: '1px solid #e9d5ff' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ background: 'var(--color-cheapest)', color: '#ffffff', fontSize: '0.75rem', fontWeight: 'bold', padding: '3px 8px', borderRadius: '4px' }}>
                          Bus {busNum}
                        </span>
                        <span style={{ 
                          fontSize: '0.7rem', 
                          fontWeight: 'bold', 
                          color: availability.active ? '#16a34a' : '#dc2626',
                          background: availability.active ? '#dcfce7' : '#fee2e2',
                          padding: '2px 6px',
                          borderRadius: '4px'
                        }}>
                          {availability.active ? 'Available' : 'Unavailable'}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.75rem', color: '#4b5563', marginTop: '2px' }}>
                        <div><strong>Timings:</strong> {details.timings}</div>
                        <div><strong>Availability:</strong> {availability.status}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            
            <div className="transit-timeline-container">
              {/* Vertical timeline of stops */}
              <div className="bus-timeline-wrapper">
                <div className="bus-stops-timeline">
                  {routesData?.cheapest ? (
                    routesData.cheapest.bus_stops.map((stop, idx) => (
                      <div 
                        key={idx} 
                        className={`timeline-stop ${idx === 0 ? 'start' : ''}`}
                      >
                        {stop}
                        {idx === 0 && <span className="timeline-stop-badge">Start</span>}
                      </div>
                    ))
                  ) : (
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      No public transit stops found.
                    </div>
                  )}
                </div>
                
                {routesData?.cheapest && (
                  <div className="bus-stops-summary">
                    <Bus size={14} />
                    <span>Total Stops: {routesData.cheapest.total_stops}</span>
                  </div>
                )}
              </div>

              {/* Shuttle Bus SVG Illustration */}
              <div className="bus-illustration-wrapper">
                <svg viewBox="0 0 160 120" className="bus-illustration">
                  <rect x="10" y="40" width="130" height="48" rx="8" fill="#dbeafe" stroke="#93c5fd" strokeWidth="1.5" />
                  <rect x="18" y="32" width="112" height="12" rx="4" fill="#ffffff" stroke="#93c5fd" strokeWidth="1.5" />
                  
                  {/* Windows */}
                  <rect x="20" y="48" width="20" height="16" rx="2" fill="#1e293b" />
                  <rect x="46" y="48" width="20" height="16" rx="2" fill="#1e293b" />
                  <rect x="72" y="48" width="20" height="16" rx="2" fill="#1e293b" />
                  <rect x="98" y="48" width="20" height="16" rx="2" fill="#1e293b" />
                  
                  {/* Front windshield */}
                  <path d="M 122 48 L 132 48 L 130 64 L 122 64 Z" fill="#1e293b" />
                  
                  {/* Wheels */}
                  <circle cx="38" cy="88" r="12" fill="#0f172a" />
                  <circle cx="38" cy="88" r="5" fill="#e2e8f0" />
                  <circle cx="108" cy="88" r="12" fill="#0f172a" />
                  <circle cx="108" cy="88" r="5" fill="#e2e8f0" />
                  
                  {/* Lights */}
                  <circle cx="134" cy="74" r="4" fill="#fef08a" />
                  <line x1="10" y1="78" x2="140" y2="78" stroke="#60a5fa" strokeWidth="2.5" />
                </svg>
              </div>
            </div>
          </div>

          {/* C. ROAD SIMULATOR CARD */}
          <div className="card">
            <h3 className="card-title">
              <ShieldAlert size={16} className="text-secondary" />
              Road Closed Simulator
            </h3>

            {/* Summary indicators */}
            <div className="sim-summary-badges" style={{ display: 'flex', gap: '8px', marginBottom: '12px', flexWrap: 'wrap' }}>
              <span className="badge-pill closed" style={{ background: '#fee2e2', color: '#dc2626', fontSize: '0.72rem', fontWeight: 'bold', padding: '3px 8px', borderRadius: '12px' }}>
                {edges.filter(e => e.status === 'closed').length} Closed
              </span>
              <span className="badge-pill construction" style={{ background: '#ffedd5', color: '#ea580c', fontSize: '0.72rem', fontWeight: 'bold', padding: '3px 8px', borderRadius: '12px' }}>
                {edges.filter(e => e.status === 'under_construction').length} Construction
              </span>
              <span className="badge-pill heavy" style={{ background: '#fef2f2', color: '#b91c1c', fontSize: '0.72rem', fontWeight: 'bold', padding: '3px 8px', borderRadius: '12px', border: '1px solid #fee2e2' }}>
                {edges.filter(e => e.traffic === 'heavy').length} Heavy Traffic
              </span>
            </div>

            {/* Search Box */}
            <div className="sim-search-wrapper" style={{ position: 'relative', marginBottom: '14px' }}>
              <input 
                type="text" 
                placeholder="Filter simulator roads by name..." 
                className="text-input" 
                style={{ padding: '8px 12px 8px 30px', fontSize: '0.8rem' }}
                value={simSearchQuery}
                onChange={(e) => setSimSearchQuery(e.target.value)}
              />
              <Search size={12} style={{ position: 'absolute', left: '10px', top: '12px', color: '#64748b' }} />
              {simSearchQuery && (
                <button 
                  type="button" 
                  onClick={() => setSimSearchQuery('')} 
                  style={{ position: 'absolute', right: '10px', top: '10px', background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '0.8rem' }}
                >
                  ✕
                </button>
              )}
            </div>
            
            <div className="simulator-controls" style={{ maxHeight: '320px', overflowY: 'auto', paddingRight: '4px' }}>
              {edges
                .filter(e => e.name.toLowerCase().includes(simSearchQuery.toLowerCase()))
                .map((edge, idx) => (
                  <div key={idx} className="sim-road-row" style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '12px', marginBottom: '8px' }}>
                    <div className="sim-road-info" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                        <span className="sim-road-name" style={{ fontSize: '0.82rem', fontWeight: '700' }}>{edge.name}</span>
                        <span className="sim-road-nodes" style={{ fontSize: '0.72rem', color: '#64748b' }}>{edge.u} ↔ {edge.v}</span>
                      </div>
                      <span style={{ 
                        fontSize: '0.68rem', 
                        fontWeight: 'bold', 
                        padding: '2px 6px', 
                        borderRadius: '4px', 
                        background: edge.status === 'closed' ? '#fee2e2' : edge.status === 'under_construction' ? '#ffedd5' : '#f0fdf4',
                        color: edge.status === 'closed' ? '#ef4444' : edge.status === 'under_construction' ? '#f97316' : '#16a34a' 
                      }}>
                        {edge.status === 'closed' ? 'Closed' : edge.status === 'under_construction' ? 'Construction' : 'Open'}
                      </span>
                    </div>
                    
                    <div className="sim-controls-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', borderTop: '1px solid #f1f5f9', paddingTop: '8px' }}>
                      {/* Status controls */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <span style={{ fontSize: '0.65rem', fontWeight: 'bold', color: '#94a3b8', textTransform: 'uppercase' }}>Status</span>
                        <div style={{ display: 'flex', gap: '2px' }}>
                          <button 
                            title="Set Open"
                            className={`sim-btn ${edge.status === 'open' ? 'active' : ''}`}
                            style={{ 
                              flex: 1, padding: '3px 4px', fontSize: '0.68rem', 
                              background: edge.status === 'open' ? '#22c55e' : '#ffffff', 
                              color: edge.status === 'open' ? '#ffffff' : '#475569',
                              borderColor: edge.status === 'open' ? '#22c55e' : '#cbd5e1'
                            }}
                            onClick={() => handleSetRoadStatus(edge.u, edge.v, 'open')}
                          >
                            Open
                          </button>
                          <button 
                            title="Set Closed"
                            className={`sim-btn ${edge.status === 'closed' ? 'active' : ''}`}
                            style={{ 
                              flex: 1, padding: '3px 4px', fontSize: '0.68rem', 
                              background: edge.status === 'closed' ? '#ef4444' : '#ffffff', 
                              color: edge.status === 'closed' ? '#ffffff' : '#475569',
                              borderColor: edge.status === 'closed' ? '#ef4444' : '#cbd5e1'
                            }}
                            onClick={() => handleSetRoadStatus(edge.u, edge.v, 'closed')}
                          >
                            Close
                          </button>
                          <button 
                            title="Set Under Construction"
                            className={`sim-btn ${edge.status === 'under_construction' ? 'active' : ''}`}
                            style={{ 
                              flex: 1, padding: '3px 4px', fontSize: '0.68rem', 
                              background: edge.status === 'under_construction' ? '#f97316' : '#ffffff', 
                              color: edge.status === 'under_construction' ? '#ffffff' : '#475569',
                              borderColor: edge.status === 'under_construction' ? '#f97316' : '#cbd5e1'
                            }}
                            onClick={() => handleSetRoadStatus(edge.u, edge.v, 'under_construction')}
                          >
                            Const
                          </button>
                        </div>
                      </div>

                      {/* Traffic controls */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <span style={{ fontSize: '0.65rem', fontWeight: 'bold', color: '#94a3b8', textTransform: 'uppercase' }}>Traffic</span>
                        <div style={{ display: 'flex', gap: '2px' }}>
                          <button 
                            title="Set Low Traffic"
                            className={`sim-btn ${edge.traffic === 'low' ? 'active' : ''}`}
                            style={{ 
                              flex: 1, padding: '3px 4px', fontSize: '0.68rem', 
                              background: edge.traffic === 'low' ? '#3b82f6' : '#ffffff', 
                              color: edge.traffic === 'low' ? '#ffffff' : '#475569',
                              borderColor: edge.traffic === 'low' ? '#3b82f6' : '#cbd5e1'
                            }}
                            onClick={() => handleSetRoadTraffic(edge.u, edge.v, 'low')}
                          >
                            Low
                          </button>
                          <button 
                            title="Set Moderate Traffic"
                            className={`sim-btn ${edge.traffic === 'moderate' ? 'active' : ''}`}
                            style={{ 
                              flex: 1, padding: '3px 4px', fontSize: '0.68rem', 
                              background: edge.traffic === 'moderate' ? '#eab308' : '#ffffff', 
                              color: edge.traffic === 'moderate' ? '#ffffff' : '#475569',
                              borderColor: edge.traffic === 'moderate' ? '#eab308' : '#cbd5e1'
                            }}
                            onClick={() => handleSetRoadTraffic(edge.u, edge.v, 'moderate')}
                          >
                            Mod
                          </button>
                          <button 
                            title="Set Heavy Traffic"
                            className={`sim-btn ${edge.traffic === 'heavy' ? 'active' : ''}`}
                            style={{ 
                              flex: 1, padding: '3px 4px', fontSize: '0.68rem', 
                              background: edge.traffic === 'heavy' ? '#b91c1c' : '#ffffff', 
                              color: edge.traffic === 'heavy' ? '#ffffff' : '#475569',
                              borderColor: edge.traffic === 'heavy' ? '#b91c1c' : '#cbd5e1'
                            }}
                            onClick={() => handleSetRoadTraffic(edge.u, edge.v, 'heavy')}
                          >
                            Heavy
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              {edges.filter(e => e.name.toLowerCase().includes(simSearchQuery.toLowerCase())).length === 0 && (
                <div style={{ textAlign: 'center', color: '#94a3b8', fontSize: '0.8rem', padding: '16px 0' }}>
                  No matching roads found.
                </div>
              )}
            </div>
          </div>

        </section>

      </main>
    </div>
  );
}
