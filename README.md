# 📍 RouteIQ — Smarter Routes. Better Journeys.

RouteIQ is a high-performance, search-driven route planning and traffic simulation web application designed to navigate North Bangalore. Built on graph theory and interactive mapping, RouteIQ calculates and compares routes dynamically, updates operational schedules, and simulates real-time traffic conditions and road closures.

---

## 🚀 Key Features

*   **Click Anywhere in Bangalore to Route**: Click anywhere on the map to drop a pin. The engine dynamically links your clicked coordinates to the nearest network intersection, calculating paths instantly. Snapping to existing named landmarks is supported if clicked within 200 meters.
*   **Multi-Metric Route Comparison**:
    *   🔵 **Shortest Route**: Calculates the absolute minimum physical distance (in kilometers).
    *   🟢 **Fastest Route**: Computes the optimal commute time by dynamically adjusting for traffic density, speed limits, and road blocks.
    *   🟣 **Cheapest Route (Transit)**: Identifies the cheapest bus routes, lists stops in a vertical timeline, and includes walking segments to and from the nearest bus stops.
*   **Live BMTC Bus Details**: Displays operational bus timings (e.g. `06:00 AM - 10:30 PM`), frequencies, and real-time availability status (Active/Offline) based on your local system clock.
*   **Dynamic Road Closed Simulator**: List all 17 network road segments, search by name, view live incident summaries (Active closures, construction alerts, heavy congestion), and toggle statuses (`Open`, `Close`, `Const`) or traffic levels (`Low`, `Mod`, `Heavy`) to reroute in real time.
*   **Travel Search History**: Logs recent routes dynamically on search. Clicking any history item instantly recalculates the path.
*   **Clean Startup View**: The Leaflet map begins completely clean of all road segments and landmark markers, revealing them only once coordinates are assigned.

---

## 🛠️ Technology Stack

*   **Frontend**: React (Vite, JSX, Hooks), Leaflet.js (Interactive Basemaps & Polylines), Lucide-React (Icons), HSL CSS Theme.
*   **Backend**: Python, Flask, NetworkX (Dijkstra Shortest Path, Multi-Criteria Route Optimizations), Flask-CORS.

---

## ⚙️ Project Structure

```text
RouteIQ/
├── backend/
│   ├── app.py              # Flask server and NetworkX routing core
│   ├── test_backend.py     # Backend test suite
│   └── requirements.txt    # Backend dependencies
└── frontend/
    ├── src/
    │   ├── App.jsx         # React application layout and Leaflet map sync
    │   ├── App.css         # Styling system and components
    │   └── main.jsx        # App mounting point
    ├── index.html          # Document mounting point and title headers
    └── package.json        # Frontend dependencies
```

---

## 🏃 Run the Application Locally

### 1. Start the Flask Backend
```bash
cd backend
python -m venv venv
# On Windows:
venv\Scripts\activate
# On macOS/Linux:
source venv/bin/activate

pip install -r requirements.txt
python app.py
```
*The server will start on `http://127.0.0.1:5000`.*

### 2. Start the React Frontend
```bash
cd frontend
npm install
npm run dev
```
*The dev server will start on `http://localhost:5173/`.*

---

## 🧪 Running Unit Tests

Verify the routing engine logic and dynamic recalculation flows:
```bash
cd backend
python test_backend.py
```
