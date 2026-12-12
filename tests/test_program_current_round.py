import json
import subprocess
import unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
class ProgramCurrentRoundTests(unittest.TestCase):
    def test_calendar_boundaries(self):
        js=(ROOT/"app/app.js").read_text()
        helpers=js[js.index("function programWeekStart_"):js.index("function programScrollCurrent_")]
        result=subprocess.check_output(["node","-e",helpers+"""
const dates=["2026-12-12T12:00:00Z","2027-01-03T22:59:00Z","2027-01-03T23:00:00Z","2027-03-29T12:00:00Z"];
console.log(JSON.stringify(dates.map(d=>[49,50,53,1,12].map(w=>programWeekStatus_({w,r:"Runde"},programToday_(new Date(d))).kind))));
"""],text=True)
        self.assertEqual(json.loads(result),[["past","current","upcoming","upcoming","upcoming"],["past","past","current","upcoming","upcoming"],["past","past","past","current","upcoming"],["past","past","past","past","past"]])
    def test_navigation_and_status_markup(self):
        page=(ROOT/"index.html").read_text()
        js=(ROOT/"app/app.js").read_text()
        self.assertIn("window.renderSeasonProgram(true)",page)
        self.assertIn('id="programJumpCurrent"',page)
        self.assertIn('aria-current="date"',js)
        self.assertIn("target.scrollIntoView",js)
        self.assertIn("programWeekStatus_",js)
