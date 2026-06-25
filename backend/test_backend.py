import unittest
import json
from app import app, grid

class TestCityMindBackend(unittest.TestCase):
    def setUp(self):
        self.app = app.test_client()
        self.app.testing = True
        # Reset the grid state before each test
        grid.reset()

    def test_graph_endpoint(self):
        response = self.app.get('/api/graph')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.data)
        self.assertIn("nodes", data)
        self.assertIn("edges", data)
        self.assertEqual(len(data["nodes"]), 11)

    def test_routing_anand_nagar_to_manyata(self):
        payload = {
            "source": "Anand Nagar",
            "destination": "Manyata Tech Park"
        }
        response = self.app.post('/api/route', json=payload)
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.data)
        
        self.assertIn("shortest", data)
        self.assertIn("fastest", data)
        self.assertIn("cheapest", data)
        self.assertIn("recommendation", data)
        
        shortest = data["shortest"]
        fastest = data["fastest"]
        cheapest = data["cheapest"]
        
        # Verify shortest path properties
        self.assertIsNotNone(shortest)
        self.assertIn("distance", shortest)
        self.assertIn("time", shortest)
        self.assertIn("path", shortest)
        self.assertIn("geometry", shortest)
        
        # Verify cheapest route properties (transit)
        self.assertIsNotNone(cheapest)
        self.assertIn("fare", cheapest)
        self.assertIn("bus_stops", cheapest)
        self.assertIn("bus_numbers", cheapest)
        self.assertTrue(len(cheapest["bus_stops"]) >= 2)

    def test_road_closure_recalculation(self):
        # 1. Calculate standard route Nagawara -> Manyata Tech Park
        payload = {
            "source": "Nagawara",
            "destination": "Manyata Tech Park"
        }
        r1 = self.app.post('/api/route', json=payload)
        d1 = json.loads(r1.data)
        
        # Check initial fastest path
        initial_fastest_path = d1["fastest"]["path"]
        self.assertEqual(initial_fastest_path, ["Nagawara", "HP Petrol Pump", "Manyata Tech Park"])
        
        # 2. Close the direct HP Petrol Pump <-> Manyata Tech Park link
        toggle_payload = {
            "u": "HP Petrol Pump",
            "v": "Manyata Tech Park",
            "status": "closed"
        }
        self.app.post('/api/toggle-road', json=toggle_payload)
        
        # 3. Recalculate route
        r2 = self.app.post('/api/route', json=payload)
        d2 = json.loads(r2.data)
        
        # Since the direct link is closed, the new path must go via Hebbal
        self.assertNotEqual(initial_fastest_path, d2["fastest"]["path"])
        self.assertIn("Hebbal", d2["fastest"]["path"])

if __name__ == "__main__":
    unittest.main()
