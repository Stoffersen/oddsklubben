import unittest
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]

class WebsiteAppParity(unittest.TestCase):
    def test_trophy_totals_follow_app(self):
        app=(ROOT/"index.html").read_text(encoding="utf-8")
        web=(ROOT/"pokaler.html").read_text(encoding="utf-8")
        stats=(ROOT/"stats.html").read_text(encoding="utf-8")
        self.assertIn("🙏 Kardinalus · 72",web)
        self.assertIn("<th>Pokaler Total</th><td class=\"best\">72</td>",web)
        self.assertIn("<th>Super Cup</th><td class=\"champ\">13</td>",web)
        self.assertIn("<b>204</b><span>registrerede pokaler",web)
        self.assertIn("<strong>🙏 Kardinalus</strong><span><b>72</b> pokaler i alt",app)
        self.assertIn("204 aktive spillerpokaler",stats)
        self.assertIn("👑 King · 32",web)
        self.assertIn("trophies:32,league:5",app)
        self.assertNotIn("Kardinalus · 71",web)
        self.assertIn("🐰 Kaninus · 41",web)
        self.assertIn("<th>Toto Cup</th><td>1</td><td>1</td><td>1</td><td>3</td><td class=\"champ\">1</td>",web)
        self.assertIn("<strong>🐰 Kaninus</strong><span><b>41</b> pokaler i alt",app)

    def test_manager_fetch_uses_live_saved_data_and_safe_dom(self):
        web=(ROOT/"stats.html").read_text(encoding="utf-8")
        self.assertIn('id="manager-bars"',web)
        self.assertIn("Array.isArray(out.saved)",(ROOT/"stats-site/live-season.js").read_text(encoding="utf-8"))
        self.assertIn("stats-site/live-season.js",web)
        self.assertIn('id="website-alltime-bars"',web)
        self.assertIn('id="website-goal-of-year"',web)

if __name__=="__main__":
    unittest.main()
