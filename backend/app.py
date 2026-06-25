import json
import logging
from flask import Flask, request, jsonify
from flask_cors import CORS
import networkx as nx

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = Flask(__name__)
CORS(app)  # Enable CORS for frontend requests

# Nodes definitions (North Bangalore landmarks & POIs)
NODES = [
    {"id": "Anand Nagar", "label": "Anand Nagar", "lat": 13.0125, "lng": 77.5880},
    {"id": "RT Nagar", "label": "RT Nagar", "lat": 13.0189, "lng": 77.5954},
    {"id": "Palace Ground", "label": "Palace Ground", "lat": 12.9982, "lng": 77.5800},
    {"id": "Mekhri Circle", "label": "Mekhri Circle", "lat": 13.0084, "lng": 77.5802},
    {"id": "Hebbal", "label": "Hebbal", "lat": 13.0354, "lng": 77.5988},
    {"id": "Nagawara", "label": "Nagawara", "lat": 13.0249, "lng": 77.6189},
    {"id": "Manyata Tech Park", "label": "Manyata Tech Park", "lat": 13.0451, "lng": 77.6266},
    {"id": "Columbia Asia Hospital", "label": "Columbia Asia Hospital", "lat": 13.0390, "lng": 77.5950, "type": "hospital"},
    {"id": "Baptist Hospital", "label": "Baptist Hospital", "lat": 13.0215, "lng": 77.5930, "type": "hospital"},
    {"id": "Indian Oil Petrol Pump", "label": "Indian Oil Petrol Pump", "lat": 13.0055, "lng": 77.5790, "type": "petrol_pump"},
    {"id": "HP Petrol Pump", "label": "HP Petrol Pump", "lat": 13.0280, "lng": 77.6210, "type": "petrol_pump"}
]

# Base edges definition with curved path geometries
INITIAL_EDGES = [
    {
        "u": "Palace Ground",
        "v": "Mekhri Circle",
        "name": "Bellary Road (Palace Segment)",
        "distance": 2.0,
        "base_speed": 40,
        "traffic": "moderate",
        "status": "open",
        "geometry": [[12.9982, 77.5800], [13.0030, 77.5801], [13.0084, 77.5802]]
    },
    {
        "u": "Mekhri Circle",
        "v": "Baptist Hospital",
        "name": "Bellary Road (Mekhri-Baptist)",
        "distance": 2.2,
        "base_speed": 55,
        "traffic": "moderate",
        "status": "open",
        "geometry": [[13.0084, 77.5802], [13.0145, 77.5828], [13.0215, 77.5930]]
    },
    {
        "u": "Baptist Hospital",
        "v": "Hebbal",
        "name": "Bellary Road (Baptist-Hebbal)",
        "distance": 2.0,
        "base_speed": 55,
        "traffic": "heavy",
        "status": "under_construction",
        "geometry": [[13.0215, 77.5930], [13.0300, 77.5960], [13.0354, 77.5988]]
    },
    {
        "u": "Mekhri Circle",
        "v": "RT Nagar",
        "name": "RT Nagar Main Road",
        "distance": 2.5,
        "base_speed": 30,
        "traffic": "moderate",
        "status": "open",
        "geometry": [[13.0084, 77.5802], [13.0120, 77.5835], [13.0140, 77.5880], [13.0189, 77.5954]]
    },
    {
        "u": "RT Nagar",
        "v": "Anand Nagar",
        "name": "Anand Nagar Link Road",
        "distance": 1.8,
        "base_speed": 30,
        "traffic": "low",
        "status": "open",
        "geometry": [[13.0189, 77.5954], [13.0160, 77.5910], [13.0125, 77.5880]]
    },
    {
        "u": "RT Nagar",
        "v": "Hebbal",
        "name": "RT Nagar to Hebbal Road",
        "distance": 3.2,
        "base_speed": 35,
        "traffic": "moderate",
        "status": "closed",
        "geometry": [[13.0189, 77.5954], [13.0240, 77.5970], [13.0300, 77.5980], [13.0354, 77.5988]]
    },
    {
        "u": "Anand Nagar",
        "v": "Hebbal",
        "name": "Anand Nagar Main Road",
        "distance": 2.2,
        "base_speed": 30,
        "traffic": "low",
        "status": "open",
        "geometry": [[13.0125, 77.5880], [13.0200, 77.5900], [13.0280, 77.5940], [13.0354, 77.5988]]
    },
    {
        "u": "Hebbal",
        "v": "Nagawara",
        "name": "Outer Ring Road (Hebbal-Nagawara)",
        "distance": 3.8,
        "base_speed": 45,
        "traffic": "moderate",
        "status": "open",
        "geometry": [[13.0354, 77.5988], [13.0330, 77.6050], [13.0285, 77.6120], [13.0249, 77.6189]]
    },
    {
        "u": "Nagawara",
        "v": "HP Petrol Pump",
        "name": "HP Petrol Pump Nagawara Segment",
        "distance": 0.5,
        "base_speed": 25,
        "traffic": "low",
        "status": "open",
        "geometry": [[13.0249, 77.6189], [13.0280, 77.6210]]
    },
    {
        "u": "HP Petrol Pump",
        "v": "Manyata Tech Park",
        "name": "Manyata Gate Road segment",
        "distance": 1.0,
        "base_speed": 25,
        "traffic": "heavy",
        "status": "open",
        "geometry": [[13.0280, 77.6210], [13.0380, 77.6240], [13.0451, 77.6266]]
    },
    {
        "u": "Hebbal",
        "v": "Manyata Tech Park",
        "name": "Thanisandra Main Road",
        "distance": 4.8,
        "base_speed": 40,
        "traffic": "moderate",
        "status": "under_construction",
        "geometry": [[13.0354, 77.5988], [13.0380, 77.6080], [13.0410, 77.6180], [13.0451, 77.6266]]
    },
    {
        "u": "Palace Ground",
        "v": "RT Nagar",
        "name": "Dinnur Main Road",
        "distance": 3.0,
        "base_speed": 35,
        "traffic": "moderate",
        "status": "closed",
        "geometry": [[12.9982, 77.5800], [13.0050, 77.5880], [13.0120, 77.5920], [13.0189, 77.5954]]
    },
    {
        "u": "Anand Nagar",
        "v": "Mekhri Circle",
        "name": "Ganganagar Road",
        "distance": 2.8,
        "base_speed": 35,
        "traffic": "moderate",
        "status": "closed",
        "geometry": [[13.0125, 77.5880], [13.0100, 77.5830], [13.0084, 77.5802]]
    },
    {
        "u": "Columbia Asia Hospital",
        "v": "Hebbal",
        "name": "Columbia Asia Service Road",
        "distance": 0.8,
        "base_speed": 30,
        "traffic": "low",
        "status": "open",
        "geometry": [[13.0354, 77.5988], [13.0390, 77.5950]]
    },
    {
        "u": "Columbia Asia Hospital",
        "v": "Anand Nagar",
        "name": "Anand Nagar Link Road Segment",
        "distance": 2.5,
        "base_speed": 30,
        "traffic": "low",
        "status": "open",
        "geometry": [[13.0125, 77.5880], [13.0250, 77.5890], [13.0390, 77.5950]]
    },
    {
        "u": "Indian Oil Petrol Pump",
        "v": "Mekhri Circle",
        "name": "Indian Oil Sadashivanagar Gate",
        "distance": 0.6,
        "base_speed": 30,
        "traffic": "moderate",
        "status": "open",
        "geometry": [[13.0084, 77.5802], [13.0055, 77.5790]]
    },
    {
        "u": "Indian Oil Petrol Pump",
        "v": "Palace Ground",
        "name": "Sadashivanagar Main Road Segment",
        "distance": 1.5,
        "base_speed": 35,
        "traffic": "moderate",
        "status": "open",
        "geometry": [[12.9982, 77.5800], [13.0055, 77.5790]]
    }
]

# Bus Routes definition
BUS_ROUTES = {
    "500D": {
        "stops": ["Anand Nagar", "RT Nagar", "Hebbal", "Nagawara", "Manyata Tech Park"],
        "color": "purple"
    },
    "401K": {
        "stops": ["Palace Ground", "Mekhri Circle", "RT Nagar", "Hebbal"],
        "color": "purple"
    },
    "276": {
        "stops": ["Anand Nagar", "RT Nagar", "Mekhri Circle", "Palace Ground"],
        "color": "purple"
    },
    "500A": {
        "stops": ["Hebbal", "Nagawara", "Manyata Tech Park"],
        "color": "purple"
    },
    "365": {
        "stops": ["Palace Ground", "Mekhri Circle", "Hebbal", "Nagawara"],
        "color": "purple"
    },
    "502F": {
        "stops": ["RT Nagar", "Hebbal", "Manyata Tech Park"],
        "color": "purple"
    }
}

# State manager for dynamic modifications
class CityGrid:
    def __init__(self):
        self.edges = [dict(e) for e in INITIAL_EDGES]
        # Keep an active map of status/traffic changes
        self.closed_roads = set()  # set of (u, v) pairs representing closed roads
        self.under_construction = set()  # set of (u, v) pairs

    def get_edge_dict(self, u, v):
        for e in self.edges:
            if (e["u"] == u and e["v"] == v) or (e["u"] == v and e["v"] == u):
                return e
        return None

    def toggle_road_status(self, u, v, status):
        # status can be 'open', 'closed', 'under_construction'
        edge = self.get_edge_dict(u, v)
        if edge:
            edge["status"] = status
            logger.info(f"Toggled status of road {u} <-> {v} to {status}")
            return True
        return False

    def toggle_road_traffic(self, u, v, traffic):
        # traffic can be 'low', 'moderate', 'heavy'
        edge = self.get_edge_dict(u, v)
        if edge:
            edge["traffic"] = traffic
            logger.info(f"Toggled traffic of road {u} <-> {v} to {traffic}")
            return True
        return False

    def reset(self):
        self.edges = [dict(e) for e in INITIAL_EDGES]
        logger.info("Reset graph to initial state")

    def build_road_graph(self):
        """
        Builds a NetworkX MultiDiGraph representing the roads (both directions)
        """
        G = nx.DiGraph()
        traffic_multipliers = {
            "low": 1.0,
            "moderate": 1.4,
            "heavy": 2.2
        }

        for e in self.edges:
            u, v = e["u"], e["v"]
            status = e["status"]
            traffic = e["traffic"]
            dist = e["distance"]
            base_speed = e["base_speed"]

            if status == "closed":
                # Do not add closed edges to the routing graph
                continue

            multiplier = traffic_multipliers.get(traffic, 1.0)
            speed = base_speed / multiplier
            congestion_delay = 0.0

            if status == "under_construction":
                speed *= 0.5  # Halve the speed
                congestion_delay = 5.0  # Add 5 minutes delay

            travel_time = (dist / speed) * 60.0 + congestion_delay

            # Add edges for both directions
            G.add_edge(u, v, distance=dist, travel_time=travel_time, name=e["name"], traffic=traffic, status=status)
            G.add_edge(v, u, distance=dist, travel_time=travel_time, name=e["name"], traffic=traffic, status=status)

        return G

grid = CityGrid()

def calculate_shortest_path(G, source, destination):
    """
    Computes shortest path based on physical distance
    """
    try:
        path = nx.shortest_path(G, source, destination, weight="distance")
        dist = nx.shortest_path_length(G, source, destination, weight="distance")
        
        # Calculate travel time along this path in the current graph
        time = 0.0
        roads_used = []
        traffic_levels = []
        
        for i in range(len(path) - 1):
            edge_data = G[path[i]][path[i+1]]
            time += edge_data["travel_time"]
            roads_used.append(edge_data["name"])
            traffic_levels.append(edge_data["traffic"])
            
        # Overall traffic level is determined by the most congested part
        overall_traffic = "low"
        if "heavy" in traffic_levels:
            overall_traffic = "heavy"
        elif "moderate" in traffic_levels:
            overall_traffic = "moderate"

        return {
            "path": path,
            "distance": round(dist, 1),
            "time": round(time, 1),
            "traffic": overall_traffic,
            "congestion_delay": round(time - (dist / 40.0 * 60.0), 1) if (time - (dist / 40.0 * 60.0)) > 0 else 0.0,
            "roads_used": list(dict.fromkeys(roads_used)),
            "reason": "Shortest physical distance available."
        }
    except (nx.NetworkXNoPath, nx.NodeNotFound):
        return None

def calculate_fastest_path(G, source, destination):
    """
    Computes fastest path based on traffic-adjusted travel time
    """
    try:
        path = nx.shortest_path(G, source, destination, weight="travel_time")
        time = nx.shortest_path_length(G, source, destination, weight="travel_time")
        
        dist = 0.0
        roads_used = []
        traffic_levels = []
        
        for i in range(len(path) - 1):
            edge_data = G[path[i]][path[i+1]]
            dist += edge_data["distance"]
            roads_used.append(edge_data["name"])
            traffic_levels.append(edge_data["traffic"])
            
        overall_traffic = "low"
        if "heavy" in traffic_levels:
            overall_traffic = "heavy"
        elif "moderate" in traffic_levels:
            overall_traffic = "moderate"

        return {
            "path": path,
            "distance": round(dist, 1),
            "time": round(time, 1),
            "traffic": overall_traffic,
            "roads_used": list(dict.fromkeys(roads_used)),
            "reason": "Fastest route due to traffic avoidance and higher base speeds."
        }
    except (nx.NetworkXNoPath, nx.NodeNotFound):
        return None

def calculate_cheapest_path(G, source, destination):
    """
    Computes cheapest path using public transport.
    We build a route-expanded transit graph to handle transfers, route names, fares, etc.
    """
    # Create transit transfer graph
    # Nodes in transit graph: (stop, route_name)
    # Plus virtual Source 'S' and Destination 'D'
    T = nx.DiGraph()
    
    # 1. Add transit nodes and edges along the routes
    for r_name, r_info in BUS_ROUTES.items():
        stops = r_info["stops"]
        for i in range(len(stops) - 1):
            u, v = stops[i], stops[i+1]
            
            # Find the path in the road graph to see if it is open
            # If the road graph G has no connection, transit can't run directly.
            # We calculate transit segment travel time based on the fastest route in G.
            try:
                road_dist = nx.shortest_path_length(G, u, v, weight="distance")
                road_time = nx.shortest_path_length(G, u, v, weight="travel_time")
            except (nx.NetworkXNoPath, nx.NodeNotFound):
                # If there's no road path between stops u and v, this transit segment is blocked!
                continue
            
            # Fare formula: ₹10 base + ₹2 per km, rounded
            segment_fare = round(10 + 2 * road_dist)
            segment_time = road_time + 1.5  # Add 1.5 mins stop dwell time
            
            # Add nodes
            node_u = (u, r_name)
            node_v = (v, r_name)
            T.add_edge(node_u, node_v, fare=segment_fare, time=segment_time, stops=[v], buses=[r_name])
            
            # Reverse edge for two-way transit
            node_u_rev = (v, r_name)
            node_v_rev = (u, r_name)
            T.add_edge(node_u_rev, node_v_rev, fare=segment_fare, time=segment_time, stops=[u], buses=[r_name])

    # 2. Add transfer edges between different bus lines at the same stop
    # For every stop, find all routes that pass through it
    all_stops = set()
    for r_info in BUS_ROUTES.values():
        all_stops.update(r_info["stops"])
        
    for stop in all_stops:
        routes_at_stop = [r for r, info in BUS_ROUTES.items() if stop in info["stops"]]
        for r1 in routes_at_stop:
            for r2 in routes_at_stop:
                if r1 != r2:
                    # Transfer edge: cost is ₹5 (extra ticket) and 6 minutes wait time
                    T.add_edge((stop, r1), (stop, r2), fare=5, time=6.0, stops=[], buses=[])

    # 3. Add virtual source and destination
    S = "SOURCE"
    D = "DESTINATION"
    
    # Connect S to all (source, route)
    for r_name, r_info in BUS_ROUTES.items():
        if source in r_info["stops"]:
            T.add_edge(S, (source, r_name), fare=0, time=0.0, stops=[source], buses=[])
            
    # Connect all (destination, route) to D
    for r_name, r_info in BUS_ROUTES.items():
        if destination in r_info["stops"]:
            T.add_edge((destination, r_name), D, fare=0, time=0.0, stops=[], buses=[])

    try:
        # Find shortest path based on fare, with time as secondary weight
        # NetworkX shortest path allows single weight. We can construct a combined weight:
        # weight = fare * 1000 + time
        for u_n, v_n, d_data in T.edges(data=True):
            T[u_n][v_n]["combined_weight"] = d_data["fare"] * 1000 + d_data["time"]

        transit_path = nx.shortest_path(T, S, D, weight="combined_weight")
        
        # Reconstruct path details
        stops_visited = []
        buses_used = []
        total_fare = 0
        total_time = 0.0
        
        for i in range(len(transit_path) - 1):
            u_n, v_n = transit_path[i], transit_path[i+1]
            edge_data = T[u_n][v_n]
            total_fare += edge_data["fare"]
            total_time += edge_data["time"]
            stops_visited.extend(edge_data["stops"])
            buses_used.extend(edge_data["buses"])
            
        # Unique and ordered buses
        unique_buses = []
        for b in buses_used:
            if b not in unique_buses:
                unique_buses.append(b)
                
        # Total stops is number of stops visited minus the source (already included or counted)
        # Ensure starts with source and ends with destination
        # stops_visited will have ['Anand Nagar', 'RT Nagar', 'Hebbal', 'Nagawara', 'Manyata Tech Park']
        # Let's clean it up:
        final_stops = []
        for st in stops_visited:
            if not final_stops or final_stops[-1] != st:
                final_stops.append(st)

        return {
            "path": final_stops,
            "fare": total_fare,
            "time": round(total_time, 1),
            "bus_stops": final_stops,
            "bus_numbers": unique_buses,
            "total_stops": len(final_stops),
            "reason": "Cheapest route using public transport network."
        }
    except (nx.NetworkXNoPath, nx.NodeNotFound):
        # Fallback if no bus connection exists:
        # Let's say fare is calculated based on simple rideshare or direct bus proxy
        return None

def get_best_recommendation(shortest, fastest, cheapest):
    if not shortest or not fastest:
        return {
            "title": "No Route Available",
            "description": "Please check road closures. There is currently no active connection between source and destination."
        }
        
    time_diff = shortest["time"] - fastest["time"]
    fare_diff = 40  # Estimate rideshare/driving cost difference vs public transit
    
    # Recommendation logic:
    # 1. If fastest is same as shortest, recommend Fastest (since it has both features).
    # 2. If fastest saves substantial time (> 5 mins) and cost isn't a barrier, recommend Fastest.
    # 3. If cheapest is available and user wants to save money, explain details.
    
    if cheapest and cheapest["time"] < fastest["time"] + 15 and cheapest["fare"] < 25:
        # Cheapest is very competitive in time and saves a lot of money
        return {
            "title": "Cheapest Route Recommended",
            "description": f"Save money using Public Transport (₹{cheapest['fare']}). Adds {round(cheapest['time'] - fastest['time'])} minutes compared to driving."
        }
    elif time_diff > 4:
        # Fastest saves more than 4 minutes
        return {
            "title": "Fastest Route Recommended",
            "description": f"Saves {round(time_diff)} minutes compared to the shortest route by avoiding heavy congestion segments."
        }
    else:
        return {
            "title": "Shortest Route Recommended",
            "description": f"Shortest physical distance ({shortest['distance']} km). Traffic is low/moderate, so it matches fastest travel time."
        }

@app.route("/api/graph", methods=["GET"])
def get_graph():
    return jsonify({
        "nodes": NODES,
        "edges": grid.edges
    })

def add_custom_node_to_graph(G, node_info, nodes_list, dynamic_edges_ref):
    """
    node_info can be a string (existing node ID) or a dict:
    {"id": "custom_...", "label": "...", "lat": 13.02, "lng": 77.6}
    """
    if isinstance(node_info, str):
        node = next((n for n in nodes_list if n["id"] == node_info), None)
        return node_info, None, node
        
    node_id = node_info.get("id")
    label = node_info.get("label", "Selected Location")
    lat = node_info.get("lat")
    lng = node_info.get("lng")
    
    closest_node = None
    min_dist = float('inf')
    for n in nodes_list:
        if n["id"] == node_id:
            continue
        n_lat = n.get("lat")
        n_lng = n.get("lng")
        if n_lat is None or n_lng is None:
            continue
        d = math.sqrt((n_lat - lat)**2 + (n_lng - lng)**2)
        if d < min_dist:
            min_dist = d
            closest_node = n
            
    if not closest_node:
        return node_id, None, None
        
    dist_km = math.sqrt(((closest_node["lng"] - lng) * 108.0)**2 + ((closest_node["lat"] - lat) * 111.0)**2)
    dist_km = max(dist_km, 0.05)
    
    travel_time = (dist_km / 30.0) * 60.0
    
    u = node_id
    v = closest_node["id"]
    G.add_edge(u, v, distance=dist_km, travel_time=travel_time, name="Local Access Road", traffic="low", status="open")
    G.add_edge(v, u, distance=dist_km, travel_time=travel_time, name="Local Access Road", traffic="low", status="open")
    
    geom = [[lat, lng], [closest_node["lat"], closest_node["lng"]]]
    temp_edge = {
        "u": u,
        "v": v,
        "name": "Local Access Road",
        "distance": dist_km,
        "base_speed": 30,
        "traffic": "low",
        "status": "open",
        "geometry": geom
    }
    dynamic_edges_ref.append(temp_edge)
    
    custom_node = {"id": node_id, "label": label, "lat": lat, "lng": lng}
    return node_id, custom_node, closest_node

def get_path_geometry(G, path, edge_dict_provider, custom_nodes=[]):
    combined_nodes = list(NODES) + custom_nodes
    coords = []
    for i in range(len(path) - 1):
        u, v = path[i], path[i+1]
        edge = edge_dict_provider(u, v)
        if edge and "geometry" in edge:
            geom = list(edge["geometry"])
            u_coord = next((n for n in combined_nodes if n["id"] == u), None)
            v_coord = next((n for n in combined_nodes if n["id"] == v), None)
            if u_coord and v_coord and len(geom) > 1:
                d_first_to_u = (geom[0][0] - u_coord["lat"])**2 + (geom[0][1] - u_coord["lng"])**2
                d_first_to_v = (geom[0][0] - v_coord["lat"])**2 + (geom[0][1] - v_coord["lng"])**2
                if d_first_to_v < d_first_to_u:
                    geom = geom[::-1]
            if len(coords) > 0 and len(geom) > 0:
                coords.extend(geom[1:])
            else:
                coords.extend(geom)
        else:
            u_node = next((n for n in combined_nodes if n["id"] == u), None)
            v_node = next((n for n in combined_nodes if n["id"] == v), None)
            if u_node and v_node:
                if len(coords) == 0:
                    coords.append([u_node["lat"], u_node["lng"]])
                coords.append([v_node["lat"], v_node["lng"]])
    return coords

@app.route("/api/route", methods=["POST"])
def get_route():
    data = request.json or {}
    source = data.get("source")
    destination = data.get("destination")
    
    if not source or not destination:
        return jsonify({"error": "Source and destination are required"}), 400
        
    G = grid.build_road_graph()
    
    import math
    dynamic_edges = []
    source_id, custom_src_node, custom_src_closest = add_custom_node_to_graph(G, source, NODES, dynamic_edges)
    dest_id, custom_dest_node, custom_dest_closest = add_custom_node_to_graph(G, destination, NODES, dynamic_edges)
    
    custom_nodes = []
    if custom_src_node:
        custom_nodes.append(custom_src_node)
    if custom_dest_node:
        custom_nodes.append(custom_dest_node)
        
    def edge_provider(u, v):
        for e in dynamic_edges:
            if (e["u"] == u and e["v"] == v) or (e["u"] == v and e["v"] == u):
                return e
        return grid.get_edge_dict(u, v)
        
    shortest = calculate_shortest_path(G, source_id, dest_id)
    fastest = calculate_fastest_path(G, source_id, dest_id)
    
    # Helper to find closest bus stop (excluding hospitals and petrol pumps)
    def get_closest_bus_stop(lat, lng):
        closest = None
        min_d = float('inf')
        for n in NODES:
            if n.get("type") in ["hospital", "petrol_pump"]:
                continue
            if n.get("lat") is None or n.get("lng") is None:
                continue
            d = math.sqrt((n["lat"] - lat)**2 + (n["lng"] - lng)**2)
            if d < min_d:
                min_d = d
                closest = n
        return closest
        
    # Resolve transit source
    src_lat, src_lng = None, None
    if custom_src_node:
        src_lat, src_lng = custom_src_node["lat"], custom_src_node["lng"]
    else:
        std_node = next((n for n in NODES if n["id"] == source_id), None)
        if std_node:
            src_lat, src_lng = std_node["lat"], std_node["lng"]
            
    closest_src_stop = get_closest_bus_stop(src_lat, src_lng) if src_lat is not None else None
    transit_src_id = closest_src_stop["id"] if closest_src_stop else source_id
    
    # Resolve transit destination
    dest_lat, dest_lng = None, None
    if custom_dest_node:
        dest_lat, dest_lng = custom_dest_node["lat"], custom_dest_node["lng"]
    else:
        std_node = next((n for n in NODES if n["id"] == dest_id), None)
        if std_node:
            dest_lat, dest_lng = std_node["lat"], std_node["lng"]
            
    closest_dest_stop = get_closest_bus_stop(dest_lat, dest_lng) if dest_lat is not None else None
    transit_dest_id = closest_dest_stop["id"] if closest_dest_stop else dest_id
    
    cheapest = calculate_cheapest_path(G, transit_src_id, transit_dest_id)
    
    if cheapest:
        # Prepend walk to start stop
        if closest_src_stop and source_id != closest_src_stop["id"]:
            if custom_src_node:
                dist_km = math.sqrt(((closest_src_stop["lng"] - custom_src_node["lng"]) * 108.0)**2 + ((closest_src_stop["lat"] - custom_src_node["lat"]) * 111.0)**2)
            else:
                std_src = next((n for n in NODES if n["id"] == source_id), None)
                dist_km = math.sqrt(((closest_src_stop["lng"] - std_src["lng"]) * 108.0)**2 + ((closest_src_stop["lat"] - std_src["lat"]) * 111.0)**2) if std_src else 0.0
                
            walk_time = (dist_km / 4.5) * 60.0 # 4.5 km/h walking speed
            cheapest["time"] += round(walk_time, 1)
            
            start_label = custom_src_node["label"] if custom_src_node else source_id
            if start_label not in cheapest["bus_stops"]:
                cheapest["bus_stops"] = [start_label] + cheapest["bus_stops"]
                cheapest["path"] = [source_id] + cheapest["path"]
                
        # Append walk from end stop to destination
        if closest_dest_stop and dest_id != closest_dest_stop["id"]:
            if custom_dest_node:
                dist_km = math.sqrt(((closest_dest_stop["lng"] - custom_dest_node["lng"]) * 108.0)**2 + ((closest_dest_stop["lat"] - custom_dest_node["lat"]) * 111.0)**2)
            else:
                std_dest = next((n for n in NODES if n["id"] == dest_id), None)
                dist_km = math.sqrt(((closest_dest_stop["lng"] - std_dest["lng"]) * 108.0)**2 + ((closest_dest_stop["lat"] - std_dest["lat"]) * 111.0)**2) if std_dest else 0.0
                
            walk_time = (dist_km / 4.5) * 60.0
            cheapest["time"] += round(walk_time, 1)
            
            end_label = custom_dest_node["label"] if custom_dest_node else dest_id
            if end_label not in cheapest["bus_stops"]:
                cheapest["bus_stops"] = cheapest["bus_stops"] + [end_label]
                cheapest["path"] = cheapest["path"] + [dest_id]
                
        cheapest["total_stops"] = len(cheapest["bus_stops"])
        
    if shortest and shortest.get("path"):
        shortest["geometry"] = get_path_geometry(G, shortest["path"], edge_provider, custom_nodes)
    if fastest and fastest.get("path"):
        fastest["geometry"] = get_path_geometry(G, fastest["path"], edge_provider, custom_nodes)
    if cheapest and cheapest.get("path"):
        cheapest["geometry"] = get_path_geometry(G, cheapest["path"], edge_provider, custom_nodes)
        
    recommendation = get_best_recommendation(shortest, fastest, cheapest)
    
    explanation = ""
    if shortest and fastest:
        time_saved = round(shortest["time"] - fastest["time"])
        if time_saved > 2:
            explanation = f"The fastest route saves you {time_saved} mins compared to shortest route."
        elif cheapest:
            explanation = f"The shortest route offers the best path. Choosing the cheapest route saves money but adds {round(cheapest['time'] - shortest['time'])} minutes to your commute."
        else:
            explanation = "The shortest route offers the best path as traffic levels are currently low across the network."
    else:
        explanation = "Routes could not be calculated. Please reopen closed roads to find an alternative."

    return jsonify({
        "shortest": shortest,
        "fastest": fastest,
        "cheapest": cheapest,
        "recommendation": recommendation,
        "explanation": explanation
    })

@app.route("/api/toggle-road", methods=["POST"])
def toggle_road():
    data = request.json or {}
    u = data.get("u")
    v = data.get("v")
    status = data.get("status")  # 'open', 'closed', 'under_construction'
    
    if not u or not v or not status:
        return jsonify({"error": "u, v, and status are required"}), 400
        
    success = grid.toggle_road_status(u, v, status)
    if not success:
        return jsonify({"error": "Road segment not found"}), 404
        
    return jsonify({
        "success": True,
        "edges": grid.edges
    })

@app.route("/api/toggle-traffic", methods=["POST"])
def toggle_traffic():
    data = request.json or {}
    u = data.get("u")
    v = data.get("v")
    traffic = data.get("traffic")  # 'low', 'moderate', 'heavy'
    
    if not u or not v or not traffic:
        return jsonify({"error": "u, v, and traffic are required"}), 400
        
    success = grid.toggle_road_traffic(u, v, traffic)
    if not success:
        return jsonify({"error": "Road segment not found"}), 404
        
    return jsonify({
        "success": True,
        "edges": grid.edges
    })

@app.route("/api/reset", methods=["POST"])
def reset_graph():
    grid.reset()
    return jsonify({
        "success": True,
        "edges": grid.edges
    })

if __name__ == "__main__":
    app.run(debug=True, port=5000)
